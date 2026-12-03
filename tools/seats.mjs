// Is the game fair to whoever drops first? Plays standard games (the lobby's defaults, no variants)
// with one player in every seat and reports how often each place in the turn order wins, and
// how often the opening rules (rules.js OPENERS) were used.
//
//   node tools/seats.mjs --players 2 --games 2000 --player heuristic@d3
//
//   --players   seats at the table (default 2)     --games   how many (default 1000)
//   --player    who plays every seat (default heuristic@d2; see makeAgent in lib.mjs)
//   --openers   off: play without swap and skip, as the rules were before (default on)
//   --explore   chance of a random move (default 0.02)   --workers  threads (default: every core)
import { isMainThread, workerData, parentPort } from "node:worker_threads";
import { args, loadAi, makeAgent, pool, fmtTime } from "./lib.mjs";
import { newGame } from "../src/games/chainpop/rules.js";

if (isMainThread) {
  const o = args({ game: "chainpop", players: 2, games: 1000, player: "heuristic@d2", openers: "on", explore: 0.02, workers: 0 });
  const T = Math.min(o.workers, o.games), t0 = Date.now();
  const jobs = Array.from({ length: T }, (_, k) => ({ games: Math.floor(o.games / T) + (k < o.games % T ? 1 : 0) }));
  const wins = new Array(o.players + 1).fill(0), used = {};
  let games = 0;
  await pool(new URL(import.meta.url), jobs, { ...o }, m => {
    games++;
    wins[m.order >= 0 ? m.order : o.players]++;
    for (const u of m.used) used[u] = (used[u] || 0) + 1;
  });
  const z = 1.96, pct = (k, n) => `${(100 * k / n).toFixed(1)}% ± ${(100 * z * Math.sqrt((k / n) * (1 - k / n) / n)).toFixed(1)}`;
  console.log(`${games} games, ${o.players} players, ${o.player}, openers ${o.openers}, ${fmtTime((Date.now() - t0) / 1000)}`);
  for (let k = 0; k < o.players; k++) console.log(`  moved ${k + 1}${["st", "nd", "rd"][k] || "th"}: wins ${pct(wins[k], games)}`);
  if (wins[o.players]) console.log(`  nobody: ${wins[o.players]}`);
  for (const [u, n] of Object.entries(used)) console.log(`  ${u} used in ${pct(n, games)} of games`);
} else {
  const o = workerData, base = await loadAi(o.game), rand = Math.random;
  // Without openers: the same engine, never offered the moves past the squares.
  const ai = o.openers === "off" ? { ...base, moves: p => base.moves(p).filter(m => m < p.N) } : base;
  const agent = await makeAgent(ai, o.player);
  for (let g = 0; g < o.job.games; g++) {
    let pos = ai.encode(newGame(Array.from({ length: o.players }, (_, i) => ({ name: "P" + i, color: "" })), {}));
    const used = [], start = pos.turn;
    for (let ply = 0; ai.turn(pos) >= 0 && ply < 3000; ply++) {
      const legal = ai.moves(pos), move = rand() < o.explore ? legal[Math.floor(rand() * legal.length)] : agent.move(pos, rand);
      if (move >= pos.N) used.push(ai.describe(move, pos));
      pos = ai.play(pos, move);
    }
    // Where the winner sat in the turn order: 0 had the game's first turn.
    const winner = [...Array(pos.P).keys()].find(s => ai.result(pos, s) === 1) ?? -1;
    parentPort.postMessage({ order: winner >= 0 ? (winner - start + pos.P) % pos.P : -1, used });
  }
}
