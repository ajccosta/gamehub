// Trains a network (src/ai/net.js) on self-play data (tools/selfplay.mjs) to predict how a game ends
// for a player from that player's features. Plain JS, no packages: a small fully connected network,
// Adam, mean squared error against the target.
//
//   node tools/train.mjs --game chainpop --out src/games/chainpop/nets/v1.json
//
//   --data      folder of self-play runs, and its subfolders (default data/<game>): every run whose features match
//   --hidden    hidden layer sizes (default 64,32)
//   --target    win | place | mix (half each; default mix)
//   --epochs    passes over the data (default 10)   --batch   rows a step (default 256)
//   --lr        Adam's step size (default 0.001)     --decay   weight decay (default 0.0001)
//   --val       share kept aside to check on (default 0.05)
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
const ai = await loadAi(o.game), F = ai.FEATURE_NAMES.length, W = F + 2, dir = o.data || `data/${o.game}`;

// A seeded random source, so a run can be repeated.
let seed = o.seed >>> 0 || 1;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

// --- data
// Runs in the folder and in its subfolders (one per machine when self-play ran on several).
const dirs = [dir, ...readdirSync(dir).map(f => join(dir, f)).filter(f => statSync(f).isDirectory())];
const runs = dirs.flatMap(d => readdirSync(d).filter(f => f.endsWith(".json")).map(f => ({ d, meta: JSON.parse(readFileSync(join(d, f), "utf8")) })))
  .filter(r => r.meta.features === ai.FEATURES);
const files = runs.flatMap(r => r.meta.files.map(x => join(r.d, x)));
const total = files.reduce((a, f) => a + statSync(f).size / 4 / W, 0);
if (!total) { console.error(`no ${ai.FEATURES} data in ${dir}: run tools/selfplay.mjs first`); process.exit(1); }
const keep = Math.min(1, o["max-rows"] / total);
let X = new Float32Array(Math.ceil(Math.min(total, o["max-rows"]) * 1.01 + 1000) * F), Y = new Float32Array(X.length / F), n = 0;
for (const f of files) {
  const bytes = readFileSync(f), rows = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + (bytes.length & ~3)));   // a run cut short may end mid-row
  for (let r = 0; r + W <= rows.length; r += W) {
    if (keep < 1 && rand() >= keep) continue;
    if (n === Y.length) break;
    X.set(rows.subarray(r, r + F), n * F);
    const win = rows[r + F], place = rows[r + F + 1];
    Y[n++] = o.target === "win" ? win : o.target === "place" ? place : (win + place) / 2;
  }
}
console.log(`${n} rows from ${runs.length} self-play run(s) (${files.length} files), target ${o.target}`);

// Standardise each feature; constant ones stay as they are.
const mean = new Float32Array(F), std = new Float32Array(F);
for (let i = 0; i < n; i++) for (let j = 0; j < F; j++) mean[j] += X[i * F + j] / n;
for (let i = 0; i < n; i++) for (let j = 0; j < F; j++) std[j] += (X[i * F + j] - mean[j]) ** 2 / n;
for (let j = 0; j < F; j++) std[j] = Math.sqrt(std[j]) > 1e-6 ? Math.sqrt(std[j]) : 1;
for (let i = 0; i < n; i++) for (let j = 0; j < F; j++) X[i * F + j] = (X[i * F + j] - mean[j]) / std[j];

const order = Array.from({ length: n }, (_, i) => i);
for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
const nVal = Math.max(1, Math.floor(n * o.val)), valRows = order.slice(0, nVal), trainRows = order.slice(nVal);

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
const round = a => Array.from(a, x => +x.toPrecision(7));
const net = {
  features: ai.FEATURES, name: o.name || basename(o.out, ".json"), target: o.target, rows: n, trained: new Date().toISOString(),
  layers: layers.map((L, k) => ({ in: L.in, out: L.out, act: L.act, w: round(k ? L.w : w0), b: round(k ? L.b : b0) })),
};
mkdirSync(dirname(o.out), { recursive: true });
writeFileSync(o.out, JSON.stringify(net));
console.log(`saved ${o.out}. To offer it in the lobby, add it to ${o.game}'s ai.nets; to test it, tools/arena.mjs --b net=${o.out}@d2`);
