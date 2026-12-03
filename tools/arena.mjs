// Plays two computer players against each other and says which is stronger, and how sure that is.
//
//   node tools/arena.mjs --a heuristic@d3 --b net=src/games/chainpop/nets/v1.json@d3 --games 1000
//
//   --a, --b    the players (see makeAgent in lib.mjs)
//   --players   seats a game (default 2); the seats alternate a, b, a, … and swap every game
//   --games     how many (default 400)          --workers  threads (default: every core)
//   --game      which game (default chainpop)   --opening  first moves played at random (default 2), so games differ
// Games use the game's training set-ups (ai.training), like self-play.
import { isMainThread, workerData, parentPort } from "node:worker_threads";
import { args, loadAi, makeAgent, playGame, pool, fmtTime } from "./lib.mjs";

if (isMainThread) {
  const o = args({ game: "chainpop", a: "heuristic@d2", b: "random", players: 2, games: 400, opening: 2, workers: 0 });
  const T = Math.min(o.workers, o.games);
  const jobs = Array.from({ length: T }, (_, k) => ({ k, first: k, step: T }));
  const tally = { a: 0, b: 0, draw: 0, games: 0 }, t0 = Date.now();
  console.log(`arena: A = ${o.a} vs B = ${o.b}, ${o.players} seats, ${o.games} games of ${o.game}`);
  await pool(new URL(import.meta.url), jobs, o, m => {
    tally[m.won]++; tally.games++;
    if (tally.games % 50 === 0) process.stdout.write(`\r${tally.games} games…`);
  });
  const { a, b, draw, games } = tally, score = (a + draw / 2) / games;
  const se = Math.sqrt(score * (1 - score) / games);
  const elo = score > 0 && score < 1 ? -400 * Math.log10(1 / score - 1) : score ? Infinity : -Infinity;
  console.log(`\rA won ${a}, B won ${b}, ${draw} with no winner, in ${fmtTime((Date.now() - t0) / 1000)}`);
  console.log(`A scores ${(100 * score).toFixed(1)}% ± ${(196 * se).toFixed(1)} (95%)` + (o.players == 2 ? `, about ${Math.round(elo)} Elo ${elo >= 0 ? "above" : "below"} B` : ""));
  if (Math.abs(score - 0.5) < 1.96 * se) console.log("Not a clear difference yet: play more games.");
} else {
  const o = workerData, ai = await loadAi(o.game), A = await makeAgent(ai, o.a), B = await makeAgent(ai, o.b);
  for (let g = o.job.first; g < o.games; g += o.job.step) {
    // Seats alternate, and game by game who starts on which seat swaps.
    const side = seat => (seat + g) % 2 === 0 ? "a" : "b";
    const r = playGame(ai, seat => side(seat) === "a" ? A : B, Math.random, { players: o.players, opening: o.opening });
    parentPort.postMessage({ won: r.winner < 0 ? "draw" : side(r.winner) });
  }
}
