// The page's side of the search worker (worker.js): ask for a computer's move, or review a game.
// Moves and reviews get a worker each, so reviewing never holds up a computer that's playing.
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

// The move a computer playing `seat` makes in `game` ({action, value, depth} or an error).
export function think(gameId, game, level, brain) {
  const w = worker("move"), id = ++ids;
  return new Promise((resolve, reject) => {
    w.waiting.set(id, d => { w.waiting.delete(id); if (d.error) reject(new Error(d.error)); else resolve(d); });
    w.postMessage({ id, job: "move", gameId, game, level, brain });
  });
}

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
