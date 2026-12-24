// Trains the weights of Minhocas' strongest player (src/games/minhocas/weights.js) by playing: CMA-ES on
// their logarithms, each candidate against the same opponents on the same set-ups, new ones each round.
//
//   node tools/minhocas/tune.js --out run1.json --seed 1 --minutes 60 [--start weights.json] [--against hard,expert]
//
// Writes the state after every round and picks up from --out if it's there, so it can be stopped at any
// time. The answer is the search's centre (`weights` in the file), to be tried with arena.js on set-ups it
// hasn't seen: training uses game numbers from 100 million up.
import { isMainThread, parentPort, workerData, Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { WEIGHTS } from "../../src/games/minhocas/weights.js";
import { match, player } from "./arena.js";
import { args } from "../lib.mjs";

const KEYS = Object.keys(WEIGHTS);
// Winning, and a little for how clearly: it tells close candidates apart in fewer games.
const reward = r => r.score + .25 * r.lead;

if (!isMainThread && workerData.tool === "tune") {
  parentPort.on("message", ({ id, weights, against, k, from }) => {
    const a = player({ weights }), b = player(against), r = [0, 1].map(seat => match(a, b, k, seat, from));
    parentPort.postMessage({ id, v: (reward(r[0]) + reward(r[1])) / 2, s: (r[0].score + r[1].score) / 2 });
  });
} else if (isMainThread) {
  const o = args({ out: "tune.json", seed: 1, minutes: 60, start: "", against: "expert,hard", sets: 112, pop: 14, sigma: .35, workers: 0 });
  const N = KEYS.length, crew = Array.from({ length: o.workers }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { tool: "tune" } }));
  // Hands out jobs, one at a time to whoever is free.
  const play = jobs => new Promise((resolve, reject) => {
    const out = []; let next = 0, done = 0;
    const feed = w => { if (next < jobs.length) w.postMessage({ id: next, ...jobs[next++] }); };
    for (const w of crew) {
      w.removeAllListeners("message"); w.removeAllListeners("error");
      w.on("error", reject);
      w.on("message", m => { out[m.id] = m; if (++done === jobs.length) resolve(out); else feed(w); });
      feed(w);
    }
  });
  let s = o.seed * 7919 % 2147483647;
  const rand = () => (s = s * 48271 % 2147483647) / 2147483647, normal = () => Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
  const start = o.start ? { ...WEIGHTS, ...JSON.parse(readFileSync(o.start, "utf8")).weights } : WEIGHTS;
  const unit = i => Array.from({ length: N }, (_, j) => +(i === j)), toWeights = x => Object.fromEntries(KEYS.map((k, i) => [k, +Math.exp(x[i]).toPrecision(4)]));

  const L = o.pop, mu = L >> 1, raw = Array.from({ length: mu }, (_, i) => Math.log(mu + .5) - Math.log(i + 1)), total = raw.reduce((a, b) => a + b), wt = raw.map(v => v / total);
  const mueff = 1 / wt.reduce((a, b) => a + b * b, 0), cs = (mueff + 2) / (N + mueff + 5), ds = 1 + cs + 2 * Math.max(0, Math.sqrt((mueff - 1) / (N + 1)) - 1), cc = (4 + mueff / N) / (N + 4 + 2 * mueff / N);
  const c1 = 2 / ((N + 1.3) ** 2 + mueff), cmu = Math.min(1 - c1, 2 * (mueff - 2 + 1 / mueff) / ((N + 2) ** 2 + mueff)), chi = Math.sqrt(N) * (1 - 1 / (4 * N) + 1 / (21 * N * N));
  let st = { round: 0, games: 0, mean: KEYS.map(k => Math.log(start[k])), sigma: o.sigma, C: [...Array(N).keys()].map(unit), ps: Array(N).fill(0), pc: Array(N).fill(0), log: [] };
  if (existsSync(o.out)) st = JSON.parse(readFileSync(o.out, "utf8")).state;
  s = (s + st.round * 104729) % 2147483646 + 1;

  // C = A Aᵀ (Cholesky): candidates are mean + sigma A z.
  const cholesky = C => { const A = C.map(r => r.map(() => 0)); for (let i = 0; i < N; i++) for (let j = 0; j <= i; j++) { let v = C[i][j]; for (let k = 0; k < j; k++) v -= A[i][k] * A[j][k]; A[i][j] = i === j ? Math.sqrt(Math.max(v, 1e-10)) : v / A[j][j]; } return A; };
  const against = String(o.against).split(",").map(a => a === "expert" ? { weights: start } : a), t0 = Date.now();
  let last = 0;
  while (Date.now() - t0 + last < o.minutes * 60000) {
    const t = Date.now(), A = cholesky(st.C), from = 100000000 + o.seed * 40000000 + st.round * 50000;
    const zs = Array.from({ length: L }, () => Array.from({ length: N }, normal));
    const ys = zs.map(z => A.map(r => r.reduce((v, a, j) => v + a * z[j], 0))), xs = ys.map(y => y.map((v, i) => st.mean[i] + st.sigma * v));
    const jobs = xs.flatMap(x => Array.from({ length: o.sets }, (_, k) => ({ weights: toWeights(x), against: against[k % against.length], k, from })));
    const got = await play(jobs), score = xs.map((_, i) => got.slice(i * o.sets, (i + 1) * o.sets).reduce((v, r) => v + r.v, 0) / o.sets);
    const order = [...xs.keys()].sort((a, b) => score[b] - score[a]).slice(0, mu);
    const y = KEYS.map((_, i) => order.reduce((v, k, r) => v + wt[r] * ys[k][i], 0)), z = KEYS.map((_, i) => order.reduce((v, k, r) => v + wt[r] * zs[k][i], 0));
    st.mean = st.mean.map((v, i) => v + st.sigma * y[i]);
    st.ps = st.ps.map((v, i) => (1 - cs) * v + Math.sqrt(cs * (2 - cs) * mueff) * z[i]);
    const len = Math.sqrt(st.ps.reduce((v, p) => v + p * p, 0)), h = len / Math.sqrt(1 - (1 - cs) ** (2 * (st.round + 1))) < (1.4 + 2 / (N + 1)) * chi ? 1 : 0;
    st.pc = st.pc.map((v, i) => (1 - cc) * v + h * Math.sqrt(cc * (2 - cc) * mueff) * y[i]);
    st.C = st.C.map((r, i) => r.map((v, j) => (1 - c1 - cmu) * v + c1 * (st.pc[i] * st.pc[j] + (1 - h) * cc * (2 - cc) * v) + cmu * order.reduce((a, k, q) => a + wt[q] * ys[k][i] * ys[k][j], 0)));
    st.sigma *= Math.exp(cs / ds * (len / chi - 1));
    st.round++; st.games += jobs.length * 2;
    const wins = against.map((_, i) => got.filter((_, j) => j % o.sets % against.length === i)).map(l => +(l.reduce((v, r) => v + r.s, 0) / l.length).toFixed(3));
    st.log.push({ round: st.round, mean: +(score.reduce((a, b) => a + b) / L).toFixed(4), best: +Math.max(...score).toFixed(4), wins, sigma: +st.sigma.toFixed(3), s: Math.round((Date.now() - t) / 1000) });
    writeFileSync(o.out + ".tmp", JSON.stringify({ weights: toWeights(st.mean), state: st }));
    renameSync(o.out + ".tmp", o.out);
    console.log(JSON.stringify(st.log.at(-1)), JSON.stringify(toWeights(st.mean)));
    last = Date.now() - t;
  }
  process.exit(0);
}
