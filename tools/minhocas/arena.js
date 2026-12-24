// Minhocas games between computer players with no screen: who wins, and how long they take to think.
//
//   node tools/minhocas/arena.js --a expert --b hard --games 400 --from 1000000
//
// A player is one of the frozen old player's levels (easy, medium, hard: baseline.js), a level of the
// game's own (now:easy … now:max), `expert`, or `expert=weights.json` ({weights, effort}, both optional).
// Every set-up is played once from each seat, so neither side gets the luck of the land. Set-ups go
// through the lobby's options (earthworms, health, time, landscape) in order and depend only on the
// game's number and --from, so two players can be compared on the same ones. --players 3 or 4 puts one
// `a` among several `b`; a draw counts as a share.
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import game from "../../src/games/minhocas/index.js";
import { ai as old } from "./baseline.js";
import { think, EFFORT } from "../../src/games/minhocas/expert.js";
import { WEIGHTS } from "../../src/games/minhocas/weights.js";
import { args, pool, fmtTime } from "../lib.mjs";

const COLORS = ["#c33", "#36c", "#3a3", "#ca3"], WORMS = [3, 2, 4, 1, 3], HEALTH = [100, 100, 50, 150, 100, 200, 100], TIME = [40, 20, 60];

export function player(spec) {
  if (typeof spec === "object") return (g, seat) => think(g, seat, { ...WEIGHTS, ...spec.weights }, { ...EFFORT, ...spec.effort });
  if (spec.startsWith("expert")) return player(spec.includes("=") ? JSON.parse(readFileSync(spec.split("=")[1], "utf8")) : {});
  if (spec.startsWith("now:")) return (g, seat) => game.ai.decide(g, seat, spec.slice(4));
  if (!old.levels.some(l => l.id === spec)) throw new Error("unknown player " + spec);
  return (g, seat) => old.decide(g, seat, spec);
}

// The k-th set-up.
export const setup = (k, only = {}) => ({ worms: WORMS[k % 5], health: HEALTH[k % 7], time: TIME[k % 3], land: k % 4, replays: 0, swing: k % 2, ...only });

// One game: `a` in `seat`, `b` in the others. a's share of the win, and what happened on the way.
export function match(a, b, k, seat, from, { players = 2, only, times } = {}) {
  let g = game.newGame(COLORS.slice(0, players).map((color, i) => ({ name: "P" + i, color })), setup(k, only), from + k * 7919);
  const stats = { weapons: {}, bad: 0 };
  let n = 0;
  for (; !g.done && n < 1500; n++) {
    const mine = g.turn === seat, t = performance.now(), act = (mine ? a : b)(g, g.turn), ms = performance.now() - t;
    if (times) times[mine ? 0 : 1].push(ms);
    if (mine) stats.weapons[act.w || g.phase] = (stats.weapons[act.w || g.phase] || 0) + 1;
    let next = game.act(g, g.turn, act, from + n * 1000);
    if (!next) { stats.bad++; next = game.act(g, g.turn, { t: "end", walk: [] }, from + n * 1000); }
    g = next;
  }
  const hp = s => g.worms[s].reduce((v, w) => v + w.hp, 0) / g.full / g.worms[s].length;
  return { score: g.winner === seat ? 1 : g.winner === null ? (g.done ? 1 / players : 1 / players) : 0, lead: hp(seat) - Math.max(...g.worms.map((_, s) => s === seat ? 0 : hp(s))), rounds: g.round, draw: g.winner === null, ...stats };
}

const quantile = (v, q) => v.length ? v.sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] : 0;
// Mean and 95% interval over set-ups (their games aren't independent of each other).
export function estimate(v) {
  const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return [mean, 1.96 * sd / Math.sqrt(n)];
}

if (!isMainThread && workerData.tool === "arena") {
  const { o, job, only } = workerData, a = player(o.a), b = player(o.b);
  for (let k = job; k < o.games / o.players; k += o.workers) {
    const times = [[], []], r = [];
    for (let seat = 0; seat < o.players; seat++) r.push(match(a, b, k, seat, o.from, { players: o.players, only, times }));
    parentPort.postMessage({ k, r, times });
  }
} else if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const o = args({ a: "expert", b: "hard", games: 200, from: 1000000, players: 2, workers: 0, set: "" });
  const only = Object.fromEntries(String(o.set).split(",").filter(Boolean).map(s => s.split("=")).map(([k, v]) => [k, Number(v)]));
  const sets = [], times = [[], []], weapons = {}, by = {}, t0 = Date.now();
  let bad = 0, draws = 0, rounds = 0, lead = 0, n = 0;
  await pool(fileURLToPath(import.meta.url), [...Array(o.workers).keys()], { tool: "arena", o, only }, ({ k, r, times: t }) => {
    const s = r.reduce((v, x) => v + x.score, 0) / r.length, st = setup(k, only);
    sets.push(s);
    for (const key of ["worms", "land", "health"]) ((by[key] ||= {})[st[key]] ||= []).push(s);
    for (const x of r) { n++; bad += x.bad; draws += x.draw; rounds += x.rounds; lead += x.lead; for (const w in x.weapons) weapons[w] = (weapons[w] || 0) + x.weapons[w]; }
    t.forEach((v, i) => { for (const x of v) times[i].push(x); });
  });
  const [mean, ci] = estimate(sets), pct = v => (v * 100).toFixed(1);
  console.log(`${o.a} against ${o.b}${o.players > 2 ? ` x${o.players - 1}` : ""}: wins ${pct(mean)}% ± ${pct(ci)} of ${n} games from ${o.from} (even is ${pct(1 / o.players)}%), draws ${draws}, health ahead ${(lead / n).toFixed(3)}, ${(rounds / n).toFixed(1)} rounds, refused moves ${bad}, ${fmtTime((Date.now() - t0) / 1000)}`);
  for (const key in by) console.log(`  ${key}: ` + Object.entries(by[key]).map(([v, l]) => `${v}: ${pct(estimate(l)[0])}% ± ${pct(estimate(l)[1])}`).join("   "));
  console.log("  uses", JSON.stringify(weapons));
  ["a", "b"].forEach((s, i) => console.log(`  ${s} thinks: median ${quantile(times[i], .5).toFixed(0)} ms, 95% ${quantile(times[i], .95).toFixed(0)}, 99% ${quantile(times[i], .99).toFixed(0)}, most ${quantile(times[i], 1).toFixed(0)}`));
}
