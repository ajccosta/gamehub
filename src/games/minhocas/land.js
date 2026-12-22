// Minhocas' land: a mask of W × H cells, 1 where there is earth. The state keeps only its seed, theme and
// the craters blasted since (`holes`, flat [x, y, r, …]), and every device builds the same mask from them
// (only + - * / and Math.sqrt). Craters are quick to redo, and the last few masks are kept, so asking for
// the land of a state is cheap.
import { nextSeed } from "../bodies.js";
import { THEMES } from "./themes.js";

export const W = 1400, H = 640, WATER = 600;
const KEPT = 4;

// A stream of numbers in [0, 1) from a seed.
export function dice(seed) {
  let s = seed % 2147483646 + 1;
  for (let i = 0; i < 3; i++) s = nextSeed(s);
  return () => (s = nextSeed(s)) / 2147483647;
}

const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// Bumps `len` apart, -1..1, smoothly joined.
function wave(rand, len) {
  const at = Array.from({ length: Math.ceil(W / len) + 3 }, () => rand() * 2 - 1), off = rand();
  return x => { const p = x / len + off, i = Math.floor(p); return at[i] + (at[i + 1] - at[i]) * smooth(p - i); };
}

// The untouched land of a seed.
function build(seed, theme) {
  const t = THEMES[theme], rand = dice(seed), m = new Uint8Array(W * H);
  const waves = t.waves.map(([len, h]) => [wave(rand, len), h / 2]);
  const gaps = Array.from({ length: t.gaps }, (_, i) => ({ x: W * (i + 1 + (rand() - .5) * .5) / (t.gaps + 1), w: 40 + rand() * 40 }));
  const tops = new Int32Array(W);
  for (let x = 0; x < W; x++) {
    let h = t.base;
    for (const [f, a] of waves) h += f(x) * a;
    // Down to the sea bed at both ends and in the channels.
    let k = smooth((x - 30) / 130) * smooth((W - 30 - x) / 130);
    for (const g of gaps) k *= smooth((Math.abs(x - g.x) - g.w / 2) / 70);
    tops[x] = Math.max(90, Math.round(H - Math.max(70, h) * k));
    for (let y = tops[x]; y < H; y++) m[y * W + x] = 1;
  }
  const blob = (cx, cy, rx, up, down, v) => {
    for (let y = Math.max(0, Math.ceil(cy - up)); y <= Math.min(H - 1, cy + down); y++) for (let x = Math.max(0, Math.ceil(cx - rx)); x <= Math.min(W - 1, cx + rx); x++) {
      const u = (x - cx) / rx, w = y < cy ? (y - cy) / up : (y - cy) / down;
      if (u * u + w * w < 1) m[y * W + x] = v;
    }
  };
  for (let i = 0; i < t.caves; i++) {
    const x = Math.round(150 + rand() * (W - 300));
    blob(x, tops[x] + 40 + rand() * 50, 50 + rand() * 50, 24, 20, 0);
  }
  for (let i = 0; i < t.shelves; i++) {
    const x = Math.round(W * (i + .5 + (rand() - .5) * .5) / t.shelves), y = Math.min(tops[Math.min(W - 1, Math.max(0, x))], 470) - 110 - rand() * 50;
    if (y > 70) blob(x, y, 45 + rand() * 45, 9, 26 + rand() * 16, 1);
  }
  return m;
}

export const solid = (m, x, y) => { x = Math.floor(x); y = Math.floor(y); return x >= 0 && x < W && y >= 0 && y < H && m[y * W + x] === 1; };

// Digs a round crater out of a mask; returns whether there was any earth in it.
export function carve(m, cx, cy, r) {
  let any = false;
  for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) {
    const half = Math.floor(Math.sqrt(r * r - (y - cy) * (y - cy)));
    for (let i = y * W + Math.max(0, cx - half), end = y * W + Math.min(W - 1, cx + half); i <= end; i++) if (m[i]) { m[i] = 0; any = true; }
  }
  return any;
}

// The holes with one more, less those it swallows whole.
export function addHole(holes, x, y, r) {
  const out = [];
  for (let i = 0; i < holes.length; i += 3) {
    const d = r - holes[i + 2], dx = holes[i] - x, dy = holes[i + 1] - y;
    if (d < 0 || dx * dx + dy * dy > d * d) out.push(holes[i], holes[i + 1], holes[i + 2]);
  }
  out.push(x, y, r);
  return out;
}

const kept = new Map();
function keep(key, mask) {
  kept.delete(key);
  kept.set(key, mask);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  return mask;
}
export const landKey = g => `${g.seed0}/${g.theme}/${g.holes}`;
export const baseOf = g => { const key = `${g.seed0}/${g.theme}/`; return keep(key, kept.get(key) || build(g.seed0, g.theme)); };
// The land as it stands in g. Shared: copy it before digging.
export function landOf(g) {
  const key = landKey(g);
  if (kept.has(key)) return keep(key, kept.get(key));
  const m = baseOf(g).slice(), h = g.holes;
  for (let i = 0; i < h.length; i += 3) carve(m, h[i], h[i + 1], h[i + 2]);
  return keep(key, m);
}

// Tells the cache the land of g, worked out already.
export const remember = (g, m) => { keep(landKey(g), m); };

// Whether a worm fits standing at (x, y), its feet on earth.
export const stands = (m, x, y) => !solid(m, x, y) && solid(m, x, y + 1) && !solid(m, x, y - 9) && !solid(m, x, y - 14);

// n places to stand, well apart, clear of the water and not on a steep slope, in no order.
export function places(m, n, rand) {
  const all = [];
  for (let x = 70; x < W - 70; x += 6) for (let y = 40; y < WATER - 25; y++) {
    if (!stands(m, x, y) || solid(m, x, y - 26)) continue;
    let flat = true;
    for (const d of [-7, 7]) if (solid(m, x + d, y - 8) || !solid(m, x + d, y + 9)) flat = false;
    if (flat) all.push([x, y]);
  }
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  for (let gap = Math.floor(W / n); ; gap = Math.floor(gap * .85)) {
    const out = [];
    for (const [x, y] of all) if (out.length < n && out.every(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) >= gap * gap)) out.push([x, y]);
    if (out.length === n) return out;
    if (gap < 2) return Array.from({ length: n }, (_, i) => all[i % all.length] || [W / 2, 60]);   // no room at all
  }
}
