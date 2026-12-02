// Runs the search off the page's thread, so the board keeps animating while a computer thinks or a
// game is reviewed. Messages (client.js sends them):
//   {id, job: "move", gameId, game, level, brain}     -> {id, action, value, depth, nodes}
//   {id, job: "review", gameId, history, ms, brain}   -> {id, entry, k} per move, then {id, done: true}
//   {job: "cancel", id}                                stops a review between moves
// It loads the game's ai.js straight from its folder; the networks a game lists are fetched on demand.
import { search, newTable } from "./search.js";
import { reviewMove } from "./review.js";
import { levelById } from "./levels.js";
import { loadNet, netEvaluator } from "./net.js";

const hooks = new Map(), brains = new Map(), tables = new Map(), cancelled = new Set();

function hookFor(gameId) {
  if (!/^[a-z0-9]+$/.test(gameId)) throw new Error("bad game id");
  if (!hooks.has(gameId)) hooks.set(gameId, import(`../games/${gameId}/ai.js`).then(m => m.ai));
  return hooks.get(gameId);
}
async function evaluatorFor(ai, brain) {
  const entry = (ai.nets || []).find(n => n.id === brain);
  if (!entry) return ai.evaluate;
  if (!brains.has(entry.url)) brains.set(entry.url, fetch(entry.url).then(r => r.json()).then(j => netEvaluator(ai, loadNet(j))));
  return brains.get(entry.url);
}
// One table per game and brain, kept between moves: much of the last search is still useful.
function tableFor(key, mb = 32) {
  if (!tables.has(key)) { if (tables.size > 4) tables.clear(); tables.set(key, newTable(mb)); }
  return tables.get(key);
}

const pause = () => new Promise(r => setTimeout(r, 0));   // lets a cancel message in

onmessage = async ({ data: m }) => {
  if (m.job === "cancel") { cancelled.add(m.id); return; }
  try {
    const ai = await hookFor(m.gameId), evaluate = await evaluatorFor(ai, m.brain);
    if (m.job === "move") {
      const level = levelById(m.level), pos = ai.encode(m.game);
      const r = search(ai, pos, { ...level, evaluate, table: tableFor(m.gameId + "/" + m.brain) });
      postMessage({ id: m.id, action: r.move === null ? null : ai.action(r.move, pos), value: r.value, depth: r.depth, nodes: r.nodes });
    } else if (m.job === "review") {
      const table = newTable(32);
      for (let k = 0; k < m.history.steps.length; k++) {
        if (cancelled.has(m.id)) break;
        postMessage({ id: m.id, k, entry: reviewMove(ai, m.history, k, { ms: m.ms, evaluate, table }) });
        await pause();
      }
      cancelled.delete(m.id);
      postMessage({ id: m.id, done: true });
    }
  } catch (e) {
    postMessage({ id: m.id, error: String(e && e.message || e) });
  }
};
