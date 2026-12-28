// A pretend room between a phone's speaker and another's microphone. The levels are assumptions, from what phones
// and rooms are usually said to do, not measurements: real phones decide.
//
//   makePath(place, rate, random) -> { carry(samples) -> what arrives (echoes and all), noise(n) -> the room's own }
import { fft, powerOf2 } from "../../src/nearby/sound/dsp.js";

export function makeRandom(seed) {
  let x = seed >>> 0 || 1;
  const random = () => { x = x + 0x6d2b79f5 | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
  random.bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return random;
}

// away: metres. echo: seconds until the echoes have dropped 60 dB. loud: dB the phone makes at 1 m (full volume
// ~72). hum: dB of the room's noise, falling with pitch. talk: dB of voices. knocks: a second, loud and short.
// drift: how far apart the clocks may be, in millionths. top: dB a phone loses at 18 kHz (speaker and microphone).
const PLAIN = { away: .5, echo: .4, loud: 72, hum: 38, talk: 0, knocks: 0, drift: 60, top: 20 };
export const PLACES = {
  beside:  { name: "10 cm apart, quiet",           away: .1 },
  table:   { name: "Same table, 50 cm, quiet" },
  low:     { name: "Same table, low volume",       loud: 54 },
  talk:    { name: "Same table, people talking",   hum: 42, talk: 62 },
  party:   { name: "Same table, loud room",        hum: 55, talk: 72, knocks: 2 },
  tiles:   { name: "Same table, echoing kitchen",  echo: 1 },
  across:  { name: "Across the room, 3 m, quiet",  away: 3 },
  dull:    { name: "Same table, poor high notes",  top: 38 },
};
const dB = v => 10 ** (v / 20), FULL = 90;   // the microphone's loudest, dB
const HEAD = 512;                            // samples before the direct sound: the phone's filter rings both ways, and mustn't wrap round
const HISS = 30;                             // its own noise, dB

// Filters by drawing the response wanted for each pitch.
function shape(x, rate, gain) {
  const n = powerOf2(x.length), re = new Float64Array(n), im = new Float64Array(n);
  re.set(x); fft(re, im);
  for (let i = 0; i < n; i++) { const g = gain(Math.min(i, n - i) * rate / n); re[i] *= g; im[i] *= g; }
  fft(re, im, true);
  return re.subarray(0, x.length);
}
const toLevel = (x, level) => { let s = 0; for (const v of x) s += v * v; const g = dB(level - FULL) / Math.sqrt(s / x.length || 1); return x.map(v => v * g); };

export function makePath(place, rate, random) {
  const p = { ...PLAIN, ...place }, drift = (random() * 2 - 1) * p.drift / 1e6;
  // The echo of a clap: the direct sound, a few walls, then a fading wash. Its strength beside the direct sound
  // is what a 40 m3 room gives.
  const length = Math.round(rate * Math.min(p.echo, .8)), clap = new Float64Array(powerOf2(length + 4 * HEAD)), wash = 1 / (.057 ** 2 * 40 / p.echo);
  let sum = 0;
  for (let i = Math.round(rate * .002); i < length; i++) { clap[HEAD + i] = random.bell() * 10 ** (-3 * i / rate / p.echo) * (random() < Math.min(1, i / rate / .02) ? 1 : 0); sum += clap[HEAD + i] ** 2; }
  for (let i = 0; i < length; i++) clap[HEAD + i] *= Math.sqrt(wash / sum);
  clap[HEAD] += 1 / p.away;
  // Speaker and microphone: little below 700 Hz, bumps all along, less and less above 12 kHz.
  const bumps = Array.from({ length: 6 }, () => [random() * 2 * Math.PI, 300 + random() * 1500, random() * 2]);
  const phone = f => dB(-20 * Math.log10(1 + (700 / (f + 1)) ** 2) - (f > 12000 ? p.top * ((f - 12000) / 6000) ** 1.5 : 0)
    + bumps.reduce((a, [at, wide, tall]) => a + tall * Math.sin(at + f / wide), 0));
  const heard = shape(clap, rate, phone);
  return {
    carry(samples) {
      const n = powerOf2(samples.length + heard.length), a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
      a.set(samples.map(v => Math.max(-1, Math.min(1, v)))); c.set(heard); fft(a, b); fft(c, d);
      for (let i = 0; i < n; i++) { const x = a[i] * c[i] - b[i] * d[i]; b[i] = a[i] * d[i] + b[i] * c[i]; a[i] = x; }
      fft(a, b, true);
      // The phone's loudness is of a sound with an rms of .3, about what the modem makes; and the other clock ticks a bit differently.
      const g = dB(p.loud - FULL) / .3, out = new Float32Array(samples.length + heard.length);
      for (let i = 0; i < out.length; i++) { const at = i * (1 + drift), j = Math.floor(at), f = at - j; out[i] = g * ((a[j] || 0) * (1 - f) + (a[j + 1] || 0) * f); }
      return out;
    },
    noise(n) {
      const wild = () => Float64Array.from({ length: n }, () => random.bell()), out = toLevel(wild(), HISS);
      const hum = toLevel(shape(wild(), rate, f => 1 / Math.max(60, f)), p.hum + 8);        // +8: most of it is lower than ears care for
      let talk = null;
      if (p.talk) {
        // Voices: a buzz with syllables, strongest around 500 Hz and gone by 8 kHz.
        const pitch = 110 + 90 * random(), say = Array.from({ length: Math.ceil(n / rate * 5) + 2 }, () => random() < .3 ? .1 : random());
        const x = wild().map((v, i) => { const t = i / rate * 5, k = Math.floor(t), e = say[k] * (1 - t + k) + say[k + 1] * (t - k), at = i * pitch / rate % 1; return e * (v * .3 + (at < .1 ? 3 : 0)); });
        talk = toLevel(shape(x, rate, f => f < 100 ? 0 : 1 / (1 + (f / 700) ** 2)), p.talk);
      }
      for (let i = 0; i < n; i++) out[i] += hum[i] + (talk ? talk[i] : 0);
      for (let k = p.knocks * n / rate; random() < k; k--) {
        const at = Math.floor(random() * n);
        for (let i = 0; i < rate * .03 && at + i < n; i++) out[at + i] += dB(80 - FULL) * random.bell() * Math.exp(-i / rate / .006);
      }
      return out.map(v => Math.max(-1, Math.min(1, v)));
    },
  };
}
