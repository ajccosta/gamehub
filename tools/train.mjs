// Trains a network (src/ai/net.js) on self-play data (tools/selfplay.mjs) to predict how a game ends
// for a player from that player's features. Plain JS, no packages: a small fully connected network,
// Adam, mean squared error against the target.
//
//   node tools/train.mjs --game chainpop --out src/games/chainpop/nets/v1.json
//
//   --data      folder of self-play runs, and its subfolders (default data/<game>): every run whose features match
//   --hidden    hidden layer sizes (default 64,32)
//   --target    what to learn, a mix of the runs' label columns: win, place, search (what a search scored the
//               position), mix (win and place, half each; the default), or weights like search=0.7,win=0.3
//               (runs without a column it needs are skipped)
//   --epochs    passes over the data (default 10)   --batch   rows a step (default 256)
//   --lr        Adam's step size (default 0.001)     --decay   weight decay (default 0.0001)
//   --val       share of games kept aside to check on (default 0.05): whole games, so the check never sees a
//               position from a game it trained on
//   --max-rows  use at most this many rows, picked at random (default 5 000 000)
//   --name      what the lobby calls it (default: the file name)
//   --out       where to write it (required)
//
// Inputs are standardised (mean 0, spread 1) while training, and that step is folded into the first
// layer when saving, so the saved network takes the game's raw features.
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, basename, join } from "node:path";
import { args, loadAi, fmtTime } from "./lib.mjs";

const o = args({ game: "chainpop", data: "", hidden: "64,32", target: "mix", epochs: 10, batch: 256, lr: 0.001, decay: 0.0001,
  val: 0.05, "max-rows": 5e6, name: "", out: "", seed: 1 });
if (!o.out) { console.error("--out is required (e.g. src/games/chainpop/nets/v1.json)"); process.exit(1); }
const ai = await loadAi(o.game), F = ai.FEATURE_NAMES.length, dir = o.data || `data/${o.game}`;
const NAMED = { mix: "win=0.5,place=0.5", win: "win=1", place: "place=1", search: "search=1" };
const target = (NAMED[o.target] || o.target).split(",").map(t => { const [c, w] = t.split("="); return [c, +w]; });

// A seeded random source, so a run can be repeated.
let seed = o.seed >>> 0 || 1;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

// --- data
// Runs in the folder and in its subfolders (one per machine when self-play ran on several).
const dirs = [dir, ...readdirSync(dir).map(f => join(dir, f)).filter(f => statSync(f).isDirectory())];
// A run's columns are the features, then its labels: win and place, and in newer runs search and game.
const runs = dirs.flatMap(d => readdirSync(d).filter(f => f.endsWith(".json")).map(f => ({ d, meta: JSON.parse(readFileSync(join(d, f), "utf8")) })))
  .filter(r => r.meta.features === ai.FEATURES)
  .map(r => { const at = c => r.meta.columns.indexOf(c, F); return { ...r, W: r.meta.columns.length, game: at("game"), label: target.map(([c, w]) => [at(c), w]) }; })
  .filter(r => r.label.every(([k]) => k >= 0));
const files = runs.flatMap(r => r.meta.files.map(x => ({ run: r, path: join(r.d, x) })));
const total = files.reduce((a, f) => a + statSync(f.path).size / 4 / f.run.W, 0);
if (!total) { console.error(`no ${ai.FEATURES} data in ${dir}: run tools/selfplay.mjs first`); process.exit(1); }
const keep = Math.min(1, o["max-rows"] / total);
// Each row's game decides its side of the split: a hash of (file, game), so the held-out games are the
// same whatever --max-rows picks. Older runs have no game column; a file holds whole games (one thread's),
// so there the file is the unit. Too few games for --val still keeps the one game hashed lowest aside.
const gameHash = (file, game) => {
  let h = Math.imul(file + 1, 0x9e3779b1) ^ Math.imul(game + 1, 0x85ebca6b) ^ Math.imul(o.seed, 0xc2b2ae35);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const cap = Math.ceil(Math.min(total, o["max-rows"]) * 1.01 + 1000);
let X = new Float32Array(cap * F), Y = new Float32Array(cap), H = new Float64Array(cap), n = 0;
files.forEach(({ run, path }, fi) => {
  const W = run.W, bytes = readFileSync(path), rows = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + (bytes.length & ~3)));   // a run cut short may end mid-row
  for (let r = 0; r + W <= rows.length; r += W) {
    if (keep < 1 && rand() >= keep) continue;
    if (n === Y.length) break;
    X.set(rows.subarray(r, r + F), n * F);
    let y = 0;
    for (const [k, w] of run.label) y += w * rows[r + k];
    H[n] = gameHash(fi, run.game >= 0 ? rows[r + run.game] : 0);
    Y[n++] = y;
  }
});
const skipped = dirs.length && runs.length < dirs.flatMap(d => readdirSync(d).filter(f => f.endsWith(".json"))).length;
console.log(`${n} rows from ${runs.length} self-play run(s) (${files.length} files), target ${target.map(([c, w]) => `${c}=${w}`).join(",")}` +
  (skipped ? " (runs without those columns or features skipped)" : ""));

// Standardise each feature; constant ones stay as they are.
const mean = new Float32Array(F), std = new Float32Array(F);
for (let i = 0; i < n; i++) for (let j = 0; j < F; j++) mean[j] += X[i * F + j] / n;
for (let i = 0; i < n; i++) for (let j = 0; j < F; j++) std[j] += (X[i * F + j] - mean[j]) ** 2 / n;
for (let j = 0; j < F; j++) std[j] = Math.sqrt(std[j]) > 1e-6 ? Math.sqrt(std[j]) : 1;
for (let i = 0; i < n; i++) for (let j = 0; j < F; j++) X[i * F + j] = (X[i * F + j] - mean[j]) / std[j];

const valRows = [], trainRows = [];
let lo = Infinity;
for (let i = 0; i < n; i++) lo = Math.min(lo, H[i]);
const cut = lo < o.val ? o.val : lo + 1e-12;   // no game under --val: the one hashed lowest
for (let i = 0; i < n; i++) (H[i] < cut ? valRows : trainRows).push(i);
const nVal = valRows.length;
if (!nVal || !trainRows.length) { console.error(`${nVal} held-out rows of ${n}: too few games for --val ${o.val}`); process.exit(1); }

// --- network: relu hidden layers, one tanh output
const sizes = [F, ...String(o.hidden).split(",").filter(Boolean).map(Number), 1];
const layers = sizes.slice(1).map((out, k) => {
  const inN = sizes[k], w = new Float32Array(out * inN), s = Math.sqrt(2 / inN);
  for (let i = 0; i < w.length; i++) w[i] = (rand() * 2 - 1) * s * Math.sqrt(3);
  const z = len => new Float32Array(len);
  return { in: inN, out, act: k === sizes.length - 2 ? "tanh" : "relu", w, b: z(out), gw: z(w.length), gb: z(out),
    mw: z(w.length), vw: z(w.length), mb: z(out), vb: z(out), y: z(out), d: z(out) };
});

function forward(x) {
  let a = x;
  for (const L of layers) {
    for (let o_ = 0; o_ < L.out; o_++) {
      let s = L.b[o_];
      for (let i = 0, k = o_ * L.in; i < L.in; i++, k++) s += L.w[k] * a[i];
      L.y[o_] = L.act === "tanh" ? Math.tanh(s) : s > 0 ? s : 0;
    }
    L.x = a;
    a = L.y;
  }
  return a[0];
}
// Adds this row's gradient of (out - y)^2 into gw/gb.
function backward(err) {
  let up = null;
  for (let k = layers.length - 1; k >= 0; k--) {
    const L = layers[k];
    for (let o_ = 0; o_ < L.out; o_++) {
      const g = k === layers.length - 1 ? 2 * err * (1 - L.y[0] ** 2) : up[o_] * (L.y[o_] > 0 ? 1 : 0);
      L.d[o_] = g;
    }
    const prev = k > 0 ? new Float32Array(L.in) : null;
    for (let o_ = 0; o_ < L.out; o_++) {
      const g = L.d[o_];
      if (!g) continue;
      L.gb[o_] += g;
      for (let i = 0, kk = o_ * L.in; i < L.in; i++, kk++) { L.gw[kk] += g * L.x[i]; if (prev) prev[i] += g * L.w[kk]; }
    }
    up = prev;
  }
}
let step = 0;
function adam(scale) {
  step++;
  const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** step, c2 = 1 - b2 ** step;
  for (const L of layers) for (const [p, g, m, v, decay] of [[L.w, L.gw, L.mw, L.vw, o.decay], [L.b, L.gb, L.mb, L.vb, 0]]) {
    for (let i = 0; i < p.length; i++) {
      const gi = g[i] * scale + decay * p[i];
      m[i] = b1 * m[i] + (1 - b1) * gi;
      v[i] = b2 * v[i] + (1 - b2) * gi * gi;
      p[i] -= o.lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
      g[i] = 0;
    }
  }
}
function evaluate(rows) {
  let loss = 0, right = 0;
  for (const r of rows) {
    const out = forward(X.subarray(r * F, (r + 1) * F)), y = Y[r];
    loss += (out - y) ** 2;
    if (y !== 0 && Math.sign(out) === Math.sign(y)) right++;
  }
  return { loss: loss / rows.length, sign: right / rows.filter(r => Y[r] !== 0).length };
}

// --- train
const base = (() => { let m = 0; for (const r of valRows) m += Y[r] / nVal; let l = 0; for (const r of valRows) l += (Y[r] - m) ** 2 / nVal; return l; })();
console.log(`network ${sizes.join("-")}; guessing the average would score ${base.toFixed(4)} on the held-out rows`);
const t0 = Date.now();
for (let epoch = 1; epoch <= o.epochs; epoch++) {
  for (let i = trainRows.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [trainRows[i], trainRows[j]] = [trainRows[j], trainRows[i]]; }
  let loss = 0;
  for (let s = 0; s < trainRows.length; s += o.batch) {
    const batch = trainRows.slice(s, s + o.batch);
    for (const r of batch) { const out = forward(X.subarray(r * F, (r + 1) * F)); loss += (out - Y[r]) ** 2; backward(out - Y[r]); }
    adam(1 / batch.length);
  }
  const v = evaluate(valRows);
  console.log(`epoch ${epoch}: train ${(loss / trainRows.length).toFixed(4)}, held out ${v.loss.toFixed(4)}, right side ${(100 * v.sign).toFixed(1)}%  (${fmtTime((Date.now() - t0) / 1000)})`);
}

// --- save, with the standardising folded into the first layer: w·((x-mean)/std)+b = (w/std)·x + (b - Σ w·mean/std)
const first = layers[0], w0 = Float32Array.from(first.w), b0 = Float32Array.from(first.b);
for (let o_ = 0; o_ < first.out; o_++) for (let i = 0; i < F; i++) {
  const k = o_ * F + i;
  w0[k] = first.w[k] / std[i];
  b0[o_] -= first.w[k] * mean[i] / std[i];
}
const round = a => Array.from(a, x => Math.abs(Math.fround(x)) < 1.1754943508222875e-38 ? 0 : +x.toPrecision(7));   // net.js: no subnormals
const net = {
  features: ai.FEATURES, name: o.name || basename(o.out, ".json"), target: o.target, rows: n, trained: new Date().toISOString(),
  layers: layers.map((L, k) => ({ in: L.in, out: L.out, act: L.act, w: round(k ? L.w : w0), b: round(k ? L.b : b0) })),
};
mkdirSync(dirname(o.out), { recursive: true });
writeFileSync(o.out, JSON.stringify(net));
console.log(`saved ${o.out}. To offer it in the lobby, add it to ${o.game}'s ai.nets; to test it, tools/arena.mjs --b net=${o.out}@d2`);
