// Bytes to sound and back: pure functions over samples (-1..1), for the page and for Node alike.
//
//   makeModem(way, rate) -> { encode(bytes) -> samples, seconds(length), listen() -> { push(samples) -> [frame], busy } }
//
// A frame:  sweep | gap | how long (1 byte, checksum) | the bytes (up to 255, checksum)
// The sweep says where the frame starts; the rest is symbols, chords held for a moment. How bits make a chord:
//   tones   the pitches are in fours and one of each four sounds: 2 bits. Only loudness counts, so it takes a lot.
//   phase   every pitch sounds, and its phase turns by one of four steps from the symbol before: 2 bits a pitch.
//           Much faster, but echoes and noise blur phases sooner.
// A symbol is `hold` seconds that are listened to, after a `gap` for the echoes of the one before to die down.
import { makeFinder, makePitches, rise, sweep } from "./dsp.js";
import { gather, protect, protectedBits, recover, spread } from "./code.js";

export const LONGEST = 255;              // bytes in a frame
// lo, hi: Hz. sets: tones take turns between so many sets of pitches, so an echo falls where nobody listens.
// The gaps are what an ordinary room's echoes need: without them two phones must almost touch, as in `near`.
export const WAYS = {
  sure: { name: "Audible, sturdy",               kind: "tones", lo: 1000,  hi: 7000,  hold: .050, gap: .020, sets: 2, mark: .05 },
  bulk: { name: "Audible, more at once",         kind: "phase", lo: 1000,  hi: 7000,  hold: .120, gap: .050, mark: .05 },
  near: { name: "Audible, phones side by side",  kind: "phase", lo: 1000,  hi: 7000,  hold: .032, gap: .010, mark: .04 },
  high: { name: "Barely audible",                kind: "tones", lo: 17400, hi: 19400, hold: .050, gap: .020, sets: 2, mark: .06 },
  highbulk: { name: "Barely audible, more at once", kind: "phase", lo: 17400, hi: 19400, hold: .120, gap: .050, mark: .06 },
};
const TURN = [1, 3, -1, -3];             // eighths of a turn, by the two bits: the first is the side, the second up or down
const FOUND = 6, NEAR = .05;             // a sweep this far above the floor; seconds within which there's only one
const LOUD = .5;                         // the first path this strong counts, though a later echo may be stronger

export function makeModem(way, rate) {
  const w = WAYS[way] || way, hold = Math.round(rate * w.hold), gap = Math.round(rate * w.gap), step = hold + gap;
  const mark = sweep(rate, w.lo, w.hi, w.mark), lead = mark.length + gap, edge = Math.round(gap * .4);
  const low = Math.ceil(w.lo * hold / rate), count = Math.floor(w.hi * hold / rate) - low + 1;
  const KIND = { tones, phase }[w.kind](), room = KIND.room, head = Math.ceil(protectedBits(1, 8) / room);
  const symbols = length => Math.ceil(protectedBits(length, 16) / room);
  const total = length => lead + (KIND.before + head + symbols(length)) * step + edge;

  // --- to sound ---

  // Adds a chord: `on` is [pitch, phase]. It starts a gap early, so an echo of it only adds more of the same.
  function chord(out, n, on) {
    const from = lead + n * step, all = step + edge;
    for (const [p, phase] of on) {
      const turn = 2 * Math.PI * p / hold, c = 2 * Math.cos(turn);
      let a = Math.sin(phase - turn * (gap + 1)), b = Math.sin(phase - turn * (gap + 2));
      for (let i = 0; i < all; i++) { const v = c * a - b; b = a; a = v; out[from + i] += v * rise(i, edge) * rise(all - 1 - i, edge); }
    }
  }
  function encode(bytes) {
    if (!bytes.length || bytes.length > LONGEST) throw new Error("1 to " + LONGEST + " bytes");
    const out = new Float32Array(total(bytes.length));
    const bits = [...spread(protect([bytes.length], 8), head * room), ...spread(protect(bytes, 16), symbols(bytes.length) * room)];
    KIND.chords(bits).forEach((on, n) => chord(out, n, on));
    let top = 0;
    for (const v of out) top = Math.max(top, Math.abs(v));
    for (let i = 0; i < out.length; i++) out[i] *= .95 / top;
    for (let i = 0; i < mark.length; i++) out[i] += .8 * mark[i];
    return out;
  }

  // --- from sound ---

  const pitches = makePitches(hold, low, count);

  function tones() {
    const fours = Math.floor(count / 4 / w.sets), room = 2 * fours;
    const pitch = (n, f, v) => (4 * f + v) * w.sets + n % w.sets;
    const shape = Array.from({ length: fours }, (_, f) => Math.PI * f * f / fours);   // phases that keep the peaks of the sum low
    return {
      room, before: 0, slips: [0],
      chords: bits => Array.from({ length: bits.length / room }, (_, n) => shape.map((phase, f) =>
        [low + pitch(n, f, bits[n * room + 2 * f] << 1 | bits[n * room + 2 * f + 1]), phase])),
      soft(heard, first) {
        const out = new Float64Array(heard.length * room), size = (n, f, v) => { const k = 2 * pitch(first + n, f, v); return Math.hypot(heard[n][k], heard[n][k + 1]); };
        for (let f = 0; f < fours; f++) {
          // How loud this four is and how noisy, to trust each as much as it deserves.
          let loud = 0, noise = 1e-12;
          const four = heard.map((_, n) => { const s = [0, 1, 2, 3].map(v => size(n, f, v)), top = Math.max(...s); loud += top; noise += s.reduce((a, v) => a + v * v, 0) - top * top; return s; });
          loud /= heard.length; noise /= 3 * heard.length;
          four.forEach(([a, b, c, d], n) => {
            out[n * room + 2 * f] = (Math.max(c, d) - Math.max(a, b)) * loud / noise;
            out[n * room + 2 * f + 1] = (Math.max(b, d) - Math.max(a, c)) * loud / noise;
          });
        }
        return level(out);
      },
    };
  }

  function phase() {
    const room = 2 * count;
    return {
      room, before: 1,                   // one symbol to turn from
      // High and narrow, slips a quarter turn apart look the same: the checksum tells which it was.
      slips: w.lo > 4 * (w.hi - w.lo) ? [0, 1, -1] : [0],
      chords(bits) {
        const at = Array.from({ length: count }, (_, k) => Math.PI * k * k / count), chord = () => at.map((phase, k) => [low + k, phase]);
        return [chord(), ...Array.from({ length: bits.length / room }, (_, n) => {
          for (let k = 0; k < count; k++) at[k] += Math.PI / 4 * TURN[(bits[n * room + 2 * k + 1] ? 0 : 2) + (bits[n * room + 2 * k] ? 0 : 1)];
          return chord();
        })];
      },
      // `heard` has the symbol before the first, too.
      soft(heard, first, more) {
        const n = heard.length - 1, re = new Float64Array(n * count), im = new Float64Array(n * count);
        for (let i = 0; i < n; i++) for (let k = 0; k < count; k++) {
          const a = heard[i + 1][2 * k], b = heard[i + 1][2 * k + 1], c = heard[i][2 * k], d = heard[i][2 * k + 1], size = Math.sqrt(Math.hypot(a, b) * Math.hypot(c, d)) || 1;
          re[i * count + k] = (a * c + b * d) / size; im[i * count + k] = (b * c - a * d) / size;
        }
        // Two devices' clocks differ a little, which turns every phase, the high pitches most: find the slip that explains it.
        let best = -Infinity, slip = 0;
        for (let s = -1; s <= 1; s += .04) {
          let sum = 0;
          for (let k = 0; k < count; k++) {
            const turn = 4 * 2 * Math.PI * (low + k) / hold * s, c = Math.cos(turn), d = Math.sin(turn);
            for (let i = 0; i < n; i++) {
              const x = re[i * count + k], y = im[i * count + k], xx = x * x - y * y, yy = 2 * x * y, m = x * x + y * y || 1;
              sum -= ((xx * xx - yy * yy) * c + 2 * xx * yy * d) / (m * Math.sqrt(m));
            }
          }
          if (sum > best) { best = sum; slip = s; }
        }
        slip += more * hold / (4 * (low + count / 2));
        const out = new Float64Array(n * room), noise = new Float64Array(count), loud = new Float64Array(count);
        for (let k = 0; k < count; k++) {
          const turn = 2 * Math.PI * (low + k) / hold * slip, c = Math.cos(turn), d = Math.sin(turn);
          for (let i = 0; i < n; i++) {
            const j = i * count + k, x = re[j] * c + im[j] * d, y = im[j] * c - re[j] * d;
            out[i * room + 2 * k] = x; out[i * room + 2 * k + 1] = y;
            loud[k] += (Math.abs(x) + Math.abs(y)) / 2 / n;
            noise[k] += (Math.abs(x) - Math.abs(y)) ** 2 / 2 / n;
          }
        }
        for (let k = 0; k < count; k++) {
          let sum = 1e-12, of = 0;     // with its neighbours: a few symbols say little about one pitch
          for (let j = Math.max(0, k - 3); j <= Math.min(count - 1, k + 3); j++) { sum += noise[j]; of++; }
          for (let i = 0; i < n; i++) for (const b of [0, 1]) out[i * room + 2 * k + b] *= loud[k] * of / sum;
        }
        return level(out);
      },
    };
  }
  // One wild value mustn't outvote the rest.
  function level(soft) {
    let sum = 0;
    for (const v of soft) sum += Math.abs(v);
    const most = 3 * sum / soft.length || 1;
    return soft.map(v => Math.max(-most, Math.min(most, v)));
  }

  // Keeps listening: push(samples) -> what came in, {bytes, at, end} or {bad: length, at, end} for one that couldn't be
  // mended (`at`, `end`: samples since the start). `busy`: a frame is coming in now.
  function listen() {
    const finder = makeFinder(mark), keep = powerOfRoom(total(LONGEST) + 4 * rate), ring = new Float32Array(keep);
    const get = i => i >= 0 && i < heard && i > heard - keep ? ring[i % keep] : 0;
    let heard = 0, waiting = [], done = 0;
    const symbolAt = (at, n) => at + lead + n * step + gap - Math.round(gap * .15);   // a little early: the clocks may drift
    const take = (at, from, n) => Array.from({ length: n }, (_, i) => { const start = symbolAt(at, from + i); return pitches(j => get(start + j)); });
    function read(heard, first, length, check) {
      for (const more of KIND.slips) {
        const bytes = recover(gather(KIND.soft(heard, first, more), protectedBits(length, check)), length, check);
        if (bytes) return bytes;
      }
      return null;
    }

    function found(match, at, floor) {
      for (let i = 0; i < match.length; i++) {
        if (match[i] < FOUND * floor) continue;
        const place = at + i, last = waiting[waiting.length - 1];
        if (place < done || waiting.some(c => c.length && place > c.at && place < c.end - lead)) continue;   // inside a frame: only its own chords
        if (last && place - last.at < NEAR * rate) { if (match[i] * (place - last.at < 8 ? 1 : LOUD) > last.size) Object.assign(last, { at: place, size: match[i] }); }
        else waiting.push({ at: place, size: match[i], length: 0 });
      }
    }
    return {
      get busy() { return waiting.some(c => c.length); },
      get heard() { return heard; },
      push(samples) {
        const out = [];
        for (const v of samples) ring[heard++ % keep] = v;
        finder.push(samples, found);
        for (const c of [...waiting]) {
          const b = KIND.before;
          if (c.gone) continue;
          if (!c.length) {
            if (heard < symbolAt(c.at, b + head) || heard < c.at + mark.length + NEAR * rate) continue;
            const said = read(take(c.at, 0, b + head), 0, 1, 8);
            if (!said || !said[0]) { c.gone = true; continue; }
            c.length = said[0]; c.end = c.at + total(c.length);
          }
          const n = symbols(c.length);
          if (heard < symbolAt(c.at, b + head + n)) continue;
          const bytes = read(take(c.at, head, b + n), head, c.length, 16);
          out.push(bytes ? { bytes, at: c.at, end: c.end } : { bad: c.length, at: c.at, end: c.end });
          c.gone = true;
          if (bytes) { done = c.end - lead; for (const o of waiting) if (o.at < done) o.gone = true; }
        }
        waiting = waiting.filter(c => !c.gone);
        return out;
      },
    };
  }
  const powerOfRoom = n => 2 ** Math.ceil(Math.log2(n));
  const seconds = length => total(length) / rate;
  return { way: w, rate, encode, listen, seconds, rawRate: room / 2 / (step / rate) };
}
