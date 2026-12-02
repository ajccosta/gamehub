// What the AI tools share: command-line flags, players described as text, and a pool of worker
// threads so a tool uses every core. They run on Node (20+) with no packages.
import { Worker } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { search, newTable } from "../src/ai/search.js";
import { loadNet, netEvaluator } from "../src/ai/net.js";

// --key value and --flag (true) into an object, with defaults.
export function args(defaults) {
  const out = { ...defaults }, a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith("--")) continue;
    const key = a[i].slice(2), next = a[i + 1], value = next === undefined || next.startsWith("--") ? true : (i++, next);
    out[key] = typeof defaults[key] === "number" ? Number(value) : value;
  }
  if (!out.workers) out.workers = availableParallelism();
  return out;
}

export const loadAi = async gameId => {
  if (!/^[a-z0-9]+$/.test(gameId)) throw new Error("bad game id " + gameId);
  return (await import(`../src/games/${gameId}/ai.js`)).ai;
};

// A player, as text: what it scores positions with, then @ and how long it thinks.
//   heuristic@d3          the game's hand-written heuristic, 3 moves deep
//   net=nets/v1.json@50ms a trained network, 50 ms a move
//   heuristic@20000n      20 000 positions a move (the same on any machine)
//   random                any legal move
export function makeAgent(ai, spec) {
  const [what, budget = "d2"] = spec.split("@");
  if (what === "random") return { spec, move: (pos, rand) => { const m = ai.moves(pos); return m[Math.floor(rand() * m.length)]; } };
  let evaluate = ai.evaluate;
  if (what.startsWith("net=")) evaluate = netEvaluator(ai, loadNet(JSON.parse(readFileSync(what.slice(4), "utf8"))));
  else if (what !== "heuristic") throw new Error("unknown player " + spec);
  const opts = { evaluate, table: newTable(16), ms: Infinity };
  const b = /^(?:d(\d+)|(\d+)ms|(\d+)n)$/.exec(budget);
  if (!b) throw new Error("bad budget " + budget);
  if (b[1]) opts.maxDepth = +b[1]; else if (b[2]) opts.ms = +b[2]; else opts.nodes = +b[3];
  return { spec, move: pos => search(ai, pos, opts).move };
}

// Who finished where: the winner first, then the others from the last one knocked out to the first.
// `outAt[seat]` is the ply each player was knocked out at (the winner never is).
export function places(P, winner, outAt) {
  const order = [...Array(P).keys()].sort((a, b) => (b === winner) - (a === winner) || (outAt[b] ?? Infinity) - (outAt[a] ?? Infinity));
  const place = new Array(P);
  order.forEach((seat, k) => place[seat] = k);
  return place;
}

// Plays one game between `agents` (one per seat) from the game's training set-ups. onPly(pos, ply)
// sees each position before its move; `players` fixes the seat count. Returns {winner, places, plies}.
export function playGame(ai, agents, rand, { explore = 0, opening = 0, maxPlies = 3000, players, onPly } = {}) {
  let pos = ai.encode(ai.training.newGame(rand, players));
  const P = pos.P, outAt = {};
  let ply = 0;
  for (; ai.turn(pos) >= 0 && ply < maxPlies; ply++) {
    if (onPly) onPly(pos, ply);
    const seat = ai.turn(pos), legal = ai.moves(pos);
    const move = ply < opening || rand() < explore ? legal[Math.floor(rand() * legal.length)] : agents(seat).move(pos, rand);
    pos = ai.play(pos, move);
    for (let s = 0; s < P; s++) if (outAt[s] === undefined && ai.result(pos, s) === -1) outAt[s] = ply;
  }
  const winner = [...Array(P).keys()].find(s => ai.result(pos, s) === 1) ?? -1;
  return { winner, places: places(P, winner, outAt), plies: ply, P };
}

// Runs `jobs` over `workers` threads of `file` (the tool itself: it checks isMainThread). Each thread
// gets {job, ...shared} as workerData; onMessage gets whatever threads post. Resolves when all end.
export function pool(file, jobs, shared, onMessage) {
  return Promise.all(jobs.map(job => new Promise((resolve, reject) => {
    const w = new Worker(file, { workerData: { ...shared, job } });
    w.on("message", m => onMessage(m, job));
    w.on("error", reject);
    w.on("exit", code => code ? reject(new Error(`worker exited with ${code}`)) : resolve());
  })));
}

export const fmtTime = s => s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
