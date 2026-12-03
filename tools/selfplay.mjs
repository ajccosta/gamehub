// Self-play: the computer plays itself, many games at once, and writes down positions with how each
// game ended for each player. tools/train.mjs learns a network from them.
//
//   node tools/selfplay.mjs --game chainpop --games 100000 --player heuristic@d2
//
//   --game      which game's ai.js (default chainpop)
//   --games     how many games (default 1000)
//   --player    who plays every seat (see makeAgent in lib.mjs; default heuristic@d2). A network
//               here (net=…) is how later networks learn from earlier ones.
//   --explore   chance of a random move instead of the player's (default 0.05), so games vary
//   --opening   this many first moves are random (default 2)
//   --sample    chance each position is written down (default 0.25: neighbours are much alike)
//   --workers   threads (default: every core)
//   --out       folder for the data (default data/<game>); each run adds its own files
//
// Each file is rows of 32-bit floats: the game's features for one player in one position, then two
// targets for that player: "win" (1 won, -1 lost, 0 nobody) and "place" (1 first … -1 last). Each
// run also writes <stamp>.json: its files, what the columns are, and how the games were played.
import { isMainThread, workerData, parentPort } from "node:worker_threads";
import { mkdirSync, writeFileSync, openSync, writeSync, closeSync } from "node:fs";
import { args, loadAi, makeAgent, playGame, pool, fmtTime } from "./lib.mjs";

if (isMainThread) {
  const o = args({ game: "chainpop", games: 1000, player: "heuristic@d2", explore: 0.05, opening: 2, sample: 0.25, workers: 0, out: "" });
  const ai = await loadAi(o.game), out = o.out || `data/${o.game}`, stamp = new Date().toISOString().replace(/[:.]/g, "-");
  mkdirSync(out, { recursive: true });
  const T = Math.min(o.workers, o.games);
  const jobs = Array.from({ length: T }, (_, k) => ({
    k, games: Math.floor(o.games / T) + (k < o.games % T ? 1 : 0), file: `${out}/${stamp}-${k}.f32`,
  }));
  let games = 0, rows = 0, plies = 0;
  const t0 = Date.now();
  console.log(`self-play: ${o.games} games of ${o.game}, ${o.player}, ${jobs.length} threads -> ${out}/${stamp}-*.f32`);
  const tick = setInterval(() => {
    const s = (Date.now() - t0) / 1000;
    if (!games) return;
    process.stdout.write(`\r${games} games, ${rows} rows, ${Math.round(plies / Math.max(1, games))} moves a game, ${(games / s).toFixed(1)} games/s, ${fmtTime((o.games - games) / Math.max(1e-9, games / s))} left   `);
  }, 2000);
  await pool(new URL(import.meta.url), jobs, { ...o }, m => { games += m.games; rows += m.rows; plies += m.plies; });
  clearInterval(tick);
  const meta = { game: o.game, features: ai.FEATURES, columns: [...ai.FEATURE_NAMES, "win", "place"], player: o.player,
    explore: o.explore, opening: o.opening, sample: o.sample, games: o.games, rows, created: new Date().toISOString(), files: jobs.map(j => j.file.split("/").pop()) };
  writeFileSync(`${out}/${stamp}.json`, JSON.stringify(meta, null, 1));
  console.log(`\ndone: ${games} games, ${rows} rows in ${fmtTime((Date.now() - t0) / 1000)}`);
} else {
  const o = workerData, ai = await loadAi(o.game), agent = await makeAgent(ai, o.player), rand = Math.random;
  const F = ai.FEATURE_NAMES.length, W = F + 2, fd = openSync(o.job.file, "w");
  let buf = new Float32Array(W * 4096), used = 0, sent = { games: 0, rows: 0, plies: 0 };
  const flush = () => { if (used) writeSync(fd, new Uint8Array(buf.buffer, 0, used * 4 * W)); used = 0; };
  for (let g = 0; g < o.job.games; g++) {
    const seen = [];
    const r = playGame(ai, () => agent, rand, { explore: o.explore, opening: o.opening, onPly(pos) {
      if (rand() >= o.sample) return;
      for (let s = 0; s < pos.P; s++) if (ai.result(pos, s) === null) seen.push([s, ai.features(pos, s)]);
    } });
    for (const [s, x] of seen) {
      if (used === 4096) flush();
      const row = buf.subarray(used * W, (used + 1) * W);
      row.set(x);
      row[F] = r.winner === s ? 1 : r.winner < 0 ? 0 : -1;
      row[F + 1] = r.P > 1 ? 1 - 2 * r.places[s] / (r.P - 1) : 0;
      used++;
    }
    sent.games++; sent.rows += seen.length; sent.plies += r.plies;
    if (sent.games % 20 === 0) { parentPort.postMessage(sent); sent = { games: 0, rows: 0, plies: 0 }; }
  }
  flush();
  closeSync(fd);
  parentPort.postMessage(sent);
}
