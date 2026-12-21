// The page's side of the search workers (worker.js): ask for a computer's move, or review a game.
// Reviews get their own worker, so reviewing never holds up a computer that's playing. A computer's
// move is searched by a pool of workers together (parallel.js) where the game's engine allows it
// (a compiled one), else by one worker.
import { gameById } from "../games/index.js";
import { searchLevel } from "./levels.js";
import { parallelSearch } from "./parallel.js";

let ids = 0;
const workers = {};
function worker(kind) {
  if (!workers[kind]) {
    const w = workers[kind] = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    w.waiting = new Map();
    w.onmessage = ({ data }) => { const f = w.waiting.get(data.id); if (f) f(data); };
  }
  return workers[kind];
}
// One job's answer.
function ask(w, msg) {
  const id = ++ids;
  return new Promise((resolve, reject) => {
    w.waiting.set(id, d => { w.waiting.delete(id); if (d.error) reject(new Error(d.error)); else resolve(d); });
    w.postMessage({ id, ...msg });
  });
}

// One worker per core but one (the page's), at most 8: past that a search gains little for the memory.
export const POOL = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
const pool = () => Array.from({ length: POOL }, (_, i) => worker("search" + i));
const parallel = new Map();   // gameId -> promise: can its engine search in shares

// The move a computer playing `seat` makes in `game` ({action, value, depth, nodes} or an error). `level`
// is a level's id, or a level of its own ({ms, maxDepth}) such as the review's.
export async function think(gameId, game, level, brain, seat) {
  if (gameById(gameId).ai.decide) return ask(worker("move"), { job: "move", gameId, game, level, brain, seat });
  if (!parallel.has(gameId)) parallel.set(gameId, POOL > 1 ? ask(pool()[0], { job: "parallel", gameId }).then(d => d.result, () => false) : Promise.resolve(false));
  if (!await parallel.get(gameId)) return ask(worker("move"), { job: "move", gameId, game, level, brain });
  const ai = gameById(gameId).ai, pos = ai.encode(game);
  const searchers = pool().map(w => (at, me, depth, o) => ask(w, { job: "at", gameId, brain, pos: at, me, depth, ...o }).then(d => d.result));
  const r = await parallelSearch(ai, pos, searchLevel(ai, level), searchers);
  return { action: r.move === null ? null : ai.action(r.move, pos), value: r.value, depth: r.depth, nodes: r.nodes };
}

// The best few moves where `game` stands, for the review to explore: [{action, name, value}].
export const topMoves = (gameId, game, { ms = 500, n = 3, brain } = {}) => ask(worker("explore"), { job: "top", gameId, game, ms, n, brain }).then(d => d.result);

// Reviews a game move by move: onEntry(k, entry) as each is done, onDone() at the end. Returns a
// function that stops it.
export function review(gameId, history, { ms = 500, brain } = {}, onEntry, onDone) {
  const w = worker("review"), id = ++ids;
  w.waiting.set(id, d => {
    if (d.error || d.done) { w.waiting.delete(id); onDone(d.error); }
    else onEntry(d.k, d.entry);
  });
  w.postMessage({ id, job: "review", gameId, history, ms, brain });
  return () => { if (w.waiting.has(id)) { w.waiting.delete(id); w.postMessage({ job: "cancel", id }); } };
}
