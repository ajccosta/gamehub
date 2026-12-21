// Runs the search off the page's thread, so the board keeps animating while a computer thinks or a
// game is reviewed. Messages (client.js sends them):
//   {id, job: "move", gameId, game, level, brain, seat}
//                                                     -> {id, action, value, depth, nodes} (seat: for
//                                                        games that decide for themselves, ai.decide)
//   {id, job: "review", gameId, history, ms, brain}   -> {id, entry, k} per move, then {id, done: true}
//   {id, job: "top", gameId, game, ms, n, brain}      -> {id, result: [{action, name, value}]}: the best
//                                                        few moves where the game stands (review.js topMoves)
//   {id, job: "at", gameId, brain, pos, me, depth, alpha, beta, ply, soft, ms}
//                                                     -> {id, result}: one subtree of a search spread
//                                                        over several workers (parallel.js)
//   {id, job: "parallel", gameId}                     -> {id, result}: whether "at" works there
//   {job: "cancel", id}                                stops a review between moves
// It loads the game's ai.js straight from its folder; the networks a game lists are fetched on demand.
// The search itself is the game's engine (engine.js): compiled to WebAssembly where the game has one.
import { reviewMove, topMoves } from "./review.js";
import { searchLevel } from "./levels.js";
import { engineFor } from "./engine.js";

const hooks = new Map(), brains = new Map(), tables = new Map(), cancelled = new Set();

function hookFor(gameId) {
  if (!/^[a-z0-9]+$/.test(gameId)) throw new Error("bad game id");
  if (!hooks.has(gameId)) hooks.set(gameId, import(`../games/${gameId}/ai.js`).then(async m => ({ ai: m.ai, engine: await engineFor(m.ai) })));
  return hooks.get(gameId);
}
// The network a brain names, loaded into the engine; undefined for the hand-written heuristic.
async function netFor(ai, engine, brain) {
  const entry = (ai.nets || []).find(n => n.id === brain);
  if (!entry) return undefined;
  if (!brains.has(entry.url)) brains.set(entry.url, fetch(entry.url).then(r => r.json()).then(j => engine.loadNet(j)));
  return brains.get(entry.url);
}
// One table per game and brain, kept between moves: much of the last search is still useful.
function tableFor(engine, key, mb = 32) {
  if (!tables.has(key)) {
    if (tables.size > 4) { for (const t of tables.values()) t.free(); tables.clear(); }
    tables.set(key, engine.newTable(mb));
  }
  return tables.get(key);
}

const pause = () => new Promise(r => setTimeout(r, 0));   // lets a cancel message in

onmessage = async ({ data: m }) => {
  if (m.job === "cancel") { cancelled.add(m.id); return; }
  try {
    const { ai, engine } = await hookFor(m.gameId), net = await netFor(ai, engine, m.brain);
    if (m.job === "parallel") postMessage({ id: m.id, result: !!engine.searchAt });
    else if (m.job === "at") {
      const { pos, me, depth, alpha, beta, ply, soft, ms } = m;
      postMessage({ id: m.id, result: engine.searchAt(pos, me, depth, { alpha, beta, ply, soft, ms, net, table: tableFor(engine, m.gameId + "/" + m.brain, 16) }) });
    } else if (m.job === "move" && ai.decide) {
      postMessage({ id: m.id, action: ai.decide(m.game, m.seat, m.level) });
    } else if (m.job === "move") {
      const level = searchLevel(ai, m.level), pos = ai.encode(m.game);
      const r = engine.search(pos, { ...level, net, table: tableFor(engine, m.gameId + "/" + m.brain) });
      postMessage({ id: m.id, action: r.move === null ? null : ai.action(r.move, pos), value: r.value, depth: r.depth, nodes: r.nodes });
    } else if (m.job === "top") {
      const pos = ai.encode(m.game), top = topMoves(ai, pos, { ms: m.ms, n: m.n, engine, net, table: tableFor(engine, m.gameId + "/" + m.brain) });
      postMessage({ id: m.id, result: top.map(t => ({ action: ai.action(t.move, pos), name: ai.describe ? ai.describe(t.move, pos) : String(t.move), value: t.value })) });
    } else if (m.job === "review") {
      const table = engine.newTable(32);
      try {
        for (let k = 0; k < m.history.steps.length; k++) {
          if (cancelled.has(m.id)) break;
          postMessage({ id: m.id, k, entry: reviewMove(ai, m.history, k, { ms: m.ms, engine, net, table }) });
          await pause();
        }
      } finally { table.free(); }
      cancelled.delete(m.id);
      postMessage({ id: m.id, done: true });
    }
  } catch (e) {
    postMessage({ id: m.id, error: String(e && e.message || e) });
  }
};
