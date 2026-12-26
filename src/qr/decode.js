// Reads a QR code out of a picture, for browsers without a reader of their own (iPhones, Firefox):
// readImage({data, width, height}) takes RGBA pixels, as a canvas gives them, and returns the text or null.
// The picture stays where it is; nothing here keeps or sends it.
//
// The steps: light and dark (`threshold`), the three corner squares (`corners`), the small square at the fourth
// corner when there is one (`alignment`), the modules by perspective (`sample`), and their bits (`decode`).
import { MAX_VERSION, MASKS, LEVELS, sizeOf, layoutOf, dataOrder, blocksOf, formatAt, formatBits, EXP, LOG, mul } from "./code.js";

export function readImage({ data, width, height }) {
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[4 * i] * 77 + data[4 * i + 1] * 151 + data[4 * i + 2] * 28) >> 8;
  // Against the light around each spot, near or wide: shadows need near, codes that fill the picture wide.
  for (const part of [4, 10, 1.5]) {
    const text = readDark(threshold(grey, width, height, Math.max(8, Math.round(Math.max(width, height) / part / 2))), width, height);
    if (text !== null) return text;
  }
  return null;
}

// 1 where a pixel is darker than the average within `r` of it.
function threshold(grey, w, h, r) {
  const sums = new Float64Array((w + 1) * (h + 1)), dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
    row += grey[y * w + x];
    sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
  }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r) * (w + 1), y1 = Math.min(h, y + r + 1) * (w + 1), rows = (y1 - y0) / (w + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (sums[y1 + x1] - sums[y1 + x0] - sums[y0 + x1] + sums[y0 + x0]) / (rows * (x1 - x0));
      dark[y * w + x] = grey[y * w + x] < mean - 4 ? 1 : 0;
    }
  }
  return dark;
}

function readDark(dark, w, h) {
  const found = corners(dark, w, h);
  for (const [a, b, c] of triples(found)) {
    const text = readAt(dark, w, h, a, b, c);
    if (text !== null) return text;
  }
  return null;
}

// Runs of dark, light, dark, light, dark as long as 1:1:3:1:1: a line through a corner square. The size of a
// module, or 0.
function likeCorner(runs) {
  const m = (runs[0] + runs[1] + runs[2] + runs[3] + runs[4]) / 7, slack = m * .6;
  return m >= 1 && Math.abs(runs[0] - m) < slack && Math.abs(runs[1] - m) < slack && Math.abs(runs[2] - 3 * m) < 3 * slack
    && Math.abs(runs[3] - m) < slack && Math.abs(runs[4] - m) < slack ? m : 0;
}
// The corner squares: {x, y, m: size of a module, seen: lines that crossed it}.
function corners(dark, w, h) {
  const found = [];
  for (let y = 0; y < h; y++) {
    const runs = [0, 0, 0, 0, 0];
    for (let x = 0, last = 0; x <= w; x++) {
      const v = x < w ? dark[y * w + x] : 0;
      if (v === last && x < w) { runs[4]++; continue; }
      if (last && likeCorner(runs)) {
        const cx = x - runs[4] - runs[3] - runs[2] / 2;
        const down = across(dark, w, h, Math.floor(cx), y, 0, 1, runs[2] * 2);
        const side = down && across(dark, w, h, Math.floor(cx), Math.floor(down.at), 1, 0, runs[2] * 2);
        if (side && Math.max(side.m, down.m) < 1.8 * Math.min(side.m, down.m)) note(found, side.at, down.at, (side.m + down.m) / 2);
      }
      runs.shift(); runs.push(1);
      last = v;
    }
  }
  return found.filter(f => f.seen >= 2).sort((a, b) => b.seen - a.seen).slice(0, 10);
}
function note(found, x, y, m) {
  const f = found.find(f => Math.abs(f.x - x) < 2 * f.m && Math.abs(f.y - y) < 2 * f.m);
  if (!f) { found.push({ x, y, m, seen: 1 }); return; }
  for (const [k, v] of [["x", x], ["y", y], ["m", m]]) f[k] = (f[k] * f.seen + v) / (f.seen + 1);
  f.seen++;
}
// The same check along a column (or row) through (x, y): {at: the middle, m}, or null.
function across(dark, w, h, x, y, dx, dy, most) {
  const at = i => { const X = x + dx * i, Y = y + dy * i; return X >= 0 && Y >= 0 && X < w && Y < h ? dark[Y * w + X] : -1; };
  if (at(0) !== 1) return null;
  const arm = step => {
    const runs = [0, 0, 0];
    let i = step;
    for (let k = 0; k < 3; k++) for (; at(i) === (k === 1 ? 0 : 1); i += step) if (++runs[k] > most) return null;
    return runs;
  };
  const back = arm(-1), on = arm(1);
  if (!back || !on) return null;
  const m = likeCorner([back[2], back[1], back[0] + 1 + on[0], on[1], on[2]]);
  return m ? { at: (dx ? x : y) + (on[0] - back[0] + 1) / 2, m } : null;
}

// Threes that could be one code's corners, the best first, each as [top left, top right, bottom left].
function triples(found) {
  const out = [], dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) for (let k = j + 1; k < found.length; k++) {
    const three = [found[i], found[j], found[k]], ms = three.map(f => f.m);
    if (Math.max(...ms) > 2.6 * Math.min(...ms)) continue;   // a tilted one is much smaller at its far side
    // The top left one is across from the longest side.
    let [a, b, c] = three, longest = dist(b, c);
    for (const [p, q, r] of [[three[1], three[0], three[2]], [three[2], three[0], three[1]]])
      if (dist(q, r) > longest) { [a, b, c] = [p, q, r]; longest = dist(q, r); }
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0) [b, c] = [c, b];
    const ab = dist(a, b), ac = dist(a, c);
    if (Math.min(ab, ac) < 10 * Math.min(...ms)) continue;
    const off = Math.abs(ab - ac) / Math.max(ab, ac) + Math.abs(longest / Math.hypot(ab, ac) - 1) + (Math.max(...ms) / Math.min(...ms) - 1) / 2;
    // Chance look-alikes inside a code are crossed by fewer lines than its real corners.
    const seen = Math.min(...three.map(f => f.seen)) / found[0].seen;
    if (off < 1.6) out.push({ off: off - 3 * Math.min(seen, .5), three: [a, b, c] });
  }
  return out.sort((a, b) => a.off - b.off).slice(0, 8).map(o => o.three);
}

function readAt(dark, w, h, a, b, c) {
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  // The size of a module along each side, measured there: a tilted square's rows are longer than its sides.
  const side = (p, q) => (along(dark, w, h, p, q) + along(dark, w, h, q, p)) / 14;
  const mb = side(a, b) || a.m, mc = side(a, c) || a.m;
  // How far away each corner square is, from how small it looks: the picture of a tilted code needs it to say
  // where the fourth corner is. Flat on, all three are 1.
  const beyond = (p, q, o) => ({ x: p.x + q.x - o.x, y: p.y + q.y - o.y });
  const depth = (p, q, o) => { const area = along(dark, w, h, p, q) * along(dark, w, h, p, o); return area ? area ** (-1 / 3) : 0; };
  const za = depth(a, b, c), zb = depth(b, a, beyond(b, c, a)), zc = depth(c, a, beyond(c, b, a)), zd = zb + zc - za;
  const flat = beyond(b, c, a), leaning = za && zb && zc && zd > .3 * za
    ? { x: (b.x * zb + c.x * zc - a.x * za) / zd, y: (b.y * zb + c.y * zc - a.y * za) / zd } : flat;
  const guess = Math.round(((dist(a, b) / mb + dist(a, c) / mc) / 2 + 7 - 17) / 4);
  for (const version of [guess, guess + 1, guess - 1, guess + 2, guess - 2]) {
    if (version < 1 || version > MAX_VERSION) continue;
    const n = sizeOf(version), ways = [];
    const mapped = (at, d) => perspective([[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [at, at]], [a, b, c, d]);
    for (const d of [leaning, flat]) {
      const map = mapped(n - 3.5, d);
      if (!map) continue;
      const near = version > 1 && alignment(dark, w, h, map, n - 6.5);
      if (near) ways.push([n - 6.5, near]);
      ways.push([n - 3.5, d]);
    }
    for (const [at, d] of ways) {
      const map = mapped(at, d);
      const modules = map && sample(dark, w, h, n, map);
      const text = modules && decode({ size: n, dark: modules });
      if (typeof text === "string") return text;
    }
  }
  return null;
}
// From the middle of corner square `p` towards `q`: how far its dark centre, light ring and dark ring reach,
// both ways (7 modules in all), or 0.
function along(dark, w, h, p, q) {
  const d = Math.hypot(q.x - p.x, q.y - p.y), dx = (q.x - p.x) / d, dy = (q.y - p.y) / d;
  const reach = s => {
    let want = 1, turns = 0;
    for (let i = 0; i < d; i += .5) {
      const x = Math.floor(p.x + dx * i * s), y = Math.floor(p.y + dy * i * s);
      const v = x >= 0 && y >= 0 && x < w && y < h ? dark[y * w + x] : 0;
      if (v !== want) { want = v; if (++turns === 3) return i; }
    }
    return 0;
  };
  const on = reach(1), back = reach(-1);
  return on && back ? on + back : 2 * (on || back);
}
// The alignment square at (at, at) in the code, near where `map` puts it: its middle in the picture, or null.
function alignment(dark, w, h, map, at) {
  const [x, y] = map(at, at), [ux, uy] = map(at + 1, at), [vx, vy] = map(at, at + 1);
  const p = { x, y }, u = { x: ux - x, y: uy - y }, v = { x: vx - x, y: vy - y };
  const m = Math.max(Math.hypot(u.x, u.y), Math.hypot(v.x, v.y)), r = Math.ceil(m * 6), step = Math.max(1, Math.floor(m / 4));
  let best = 21, sx = 0, sy = 0, count = 0, near = Infinity;
  for (let dy = -r; dy <= r; dy += step) for (let dx = -r; dx <= r; dx += step) {
    let same = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const x = Math.floor(p.x + dx + u.x * i + v.x * j), y = Math.floor(p.y + dy + u.y * i + v.y * j);
      if (x >= 0 && y >= 0 && x < w && y < h && dark[y * w + x] === (Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0)) same++;
    }
    if (same < best) continue;
    const far = Math.hypot(dx, dy);
    // The middle of the spots that match best, around the nearest of them.
    if (same > best || !count) { best = same; sx = dx; sy = dy; count = 1; near = far; }
    else if (Math.hypot(dx - sx / count, dy - sy / count) < 1.5 * m) { sx += dx; sy += dy; count++; }
    else if (far < near) { sx = dx; sy = dy; count = 1; near = far; }
  }
  return count ? { x: p.x + sx / count, y: p.y + sy / count } : null;
}

// The perspective that takes four points of the code to where they are in the picture: a function, or null.
function perspective(from, to) {
  const rows = [];
  from.forEach(([x, y], i) => {
    const { x: X, y: Y } = to[i];
    rows.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X], [0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  });
  for (let i = 0; i < 8; i++) {
    let p = i;
    for (let r = i + 1; r < 8; r++) if (Math.abs(rows[r][i]) > Math.abs(rows[p][i])) p = r;
    if (Math.abs(rows[p][i]) < 1e-9) return null;
    [rows[i], rows[p]] = [rows[p], rows[i]];
    for (let r = 0; r < 8; r++) {
      if (r === i) continue;
      const k = rows[r][i] / rows[i][i];
      for (let c = i; c < 9; c++) rows[r][c] -= k * rows[i][c];
    }
  }
  const k = rows.map((row, i) => row[8] / row[i]);
  return (x, y) => { const z = k[6] * x + k[7] * y + 1; return [(k[0] * x + k[1] * y + k[2]) / z, (k[3] * x + k[4] * y + k[5]) / z]; };
}
function sample(dark, w, h, n, map) {
  const out = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [px, py] = map(i + .5, j + .5), x = Math.floor(px), y = Math.floor(py);
    if (!(x >= 0 && y >= 0 && x < w && y < h)) return null;
    out[j * n + i] = dark[y * w + x];
  }
  return out;
}

// The text of a code given its modules ({size, dark}, as encode() makes it), or null when it can't be read.
export function decode({ size, dark }) {
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION) return null;
  const format = readFormat(dark, size);
  if (!format) return null;
  const { fixed } = layoutOf(version), flips = MASKS[format.mask], words = new Uint8Array(dataOrder(version).length >> 3);
  dataOrder(version).forEach((at, i) => {
    if (i >> 3 < words.length && dark[at] ^ (!fixed[at] && flips(Math.floor(at / size), at % size) ? 1 : 0)) words[i >> 3] |= 0x80 >> (i & 7);
  });
  const blocks = blocksOf(version, format.level).map(b => ({ ...b, words: new Uint8Array(b.data + b.ecc) }));
  const longest = Math.max(...blocks.map(b => b.data));
  let at = 0;
  for (let i = 0; i < longest; i++) for (const b of blocks) if (i < b.data) b.words[i] = words[at++];
  for (let i = 0; i < blocks[0].ecc; i++) for (const b of blocks) b.words[b.data + i] = words[at++];
  const data = [];
  for (const b of blocks) {
    if (!correct(b.words, b.ecc)) return null;
    data.push(...b.words.subarray(0, b.data));
  }
  return textOf(data, version);
}
// Which level and mask: the nearest to either copy, up to the 3 wrong bits that can be told apart.
function readFormat(dark, n) {
  let best = null, least = 4;
  for (const copy of formatAt(n)) {
    const bits = copy.reduce((sum, [x, y], i) => sum | dark[y * n + x] << i, 0);
    for (const level of Object.keys(LEVELS)) for (let mask = 0; mask < 8; mask++) {
      let diff = bits ^ formatBits(level, mask), wrong = 0;
      for (; diff; diff &= diff - 1) wrong++;
      if (wrong < least) { least = wrong; best = { level, mask }; }
    }
  }
  return best;
}

// Puts right a block's wrong bytes in place, `ecc` of its bytes being correction. False: too many are wrong.
export function correct(words, ecc) {
  const syndromes = Array.from({ length: ecc }, (_, i) => words.reduce((sum, w) => mul(sum, EXP[i]) ^ w, 0));
  if (syndromes.every(s => !s)) return true;
  // Berlekamp-Massey: the shortest polynomial whose roots say where the errors are.
  let where = [1], before = [1], errors = 0, gap = 1, last = 1;
  for (let i = 0; i < ecc; i++) {
    let off = syndromes[i];
    for (let j = 1; j <= errors; j++) off ^= mul(where[j] || 0, syndromes[i - j]);
    if (!off) { gap++; continue; }
    const k = EXP[LOG[off] + 255 - LOG[last]], next = where.slice();
    before.forEach((b, j) => { next[j + gap] = (next[j + gap] || 0) ^ mul(k, b); });
    for (let j = 0; j < next.length; j++) next[j] ||= 0;
    if (2 * errors <= i) { before = where; errors = i + 1 - errors; last = off; gap = 1; } else gap++;
    where = next;
  }
  if (2 * errors > ecc) return false;
  // Forney: how wrong each of them is.
  const value = (poly, log) => poly.reduce((sum, c, i) => sum ^ (c ? EXP[(LOG[c] + log * i) % 255] : 0), 0);
  const sizes = Array.from({ length: errors }, (_, i) => where.reduce((sum, c, j) => j <= i ? sum ^ mul(c, syndromes[i - j]) : sum, 0));
  const slope = where.map((c, i) => i % 2 ? c : 0);
  let found = 0;
  for (let i = 0; i < words.length; i++) {
    const root = (255 - i) % 255;
    if (value(where, root)) continue;
    const under = value(slope, root);
    if (!under) return false;
    const over = value(sizes, root);
    // The slope is short of one power of the root, which the first syndrome being for power 0 makes up for.
    if (over) words[words.length - 1 - i] ^= EXP[LOG[over] + 255 - LOG[under]];
    found++;
  }
  return found === errors && Array.from({ length: ecc }, (_, i) => words.reduce((sum, w) => mul(sum, EXP[i]) ^ w, 0)).every(s => !s);
}

const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
// The kinds of run a code can hold, by the 4 bits that start one: how long its length is (by version: up to 9,
// up to 26), and how to read it.
const RUNS = {
  1: { bits: [10, 12], read(take, n, out) { for (; n > 0; n -= 3) { const k = Math.min(n, 3); out.push(...ascii(String(take([0, 4, 7, 10][k])).padStart(k, "0"))); } } },
  2: { bits: [9, 11], read(take, n, out) { for (; n > 1; n -= 2) { const v = take(11); out.push(...ascii(ALNUM[Math.floor(v / 45)] + ALNUM[v % 45])); } if (n) out.push(...ascii(ALNUM[take(6)])); } },
  4: { bits: [8, 16], read(take, n, out) { while (n--) out.push(take(8)); } },
};
const ascii = s => [...s].map(c => c.charCodeAt(0));
function textOf(data, version) {
  let at = 0;
  const left = () => data.length * 8 - at, out = [];
  const take = n => { let v = 0; if (n > left()) throw new RangeError("short"); for (; n--; at++) v = v << 1 | data[at >> 3] >> (7 - (at & 7)) & 1; return v; };
  try {
    while (left() >= 4) {
      const kind = take(4);
      if (!kind) break;
      if (kind === 7) { const set = take(8); if (set & 0x80) take(set & 0x40 ? 16 : 8); continue; }   // the character set: read as UTF-8 anyway
      const run = RUNS[kind];
      if (!run) return null;
      run.read(take, take(run.bits[version < 10 ? 0 : 1]), out);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(out));
  } catch { return null; }
}
