// A search engine: what the worker and the review call to search, whichever implementation runs it.
//   newTable(mb) -> table (free() it when done)   loadNet(json) -> net
//   search(pos, {ms, nodes, maxDepth, temperature, rand, reduce, table, net}) -> {move, value, depth, nodes}
//   valueAt(pos, me, depth, {ms, nodes, table, net}) -> value   (compiled engines ignore `nodes` here)
//   searchAt?(pos, me, depth, {alpha, beta, ply, soft, ms, reduce, table, net}) -> {value, move, nodes} or null
//     (out of time): one subtree, so several workers can search a position together (parallel.js).
//     Compiled engines have it; the JavaScript one searches in one worker.
// A game whose hook has engine() (a compiled one: games/index.js) gets that; otherwise, or if it
// fails to load, the JavaScript search below. Both give the same answers; the compiled one faster.
import { search, valueAt, newTable } from "./search.js";
import { loadNet, netEvaluator } from "./net.js";

export function jsEngine(ai) {
  const evaluate = opts => ({ ...opts, evaluate: opts.net });
  return {
    name: "js",
    newTable: mb => ({ ...newTable(mb), free() {} }),
    loadNet: json => netEvaluator(ai, loadNet(json)),
    search: (pos, opts = {}) => search(ai, pos, evaluate(opts)),
    valueAt: (pos, me, depth, opts = {}) => valueAt(ai, pos, me, depth, evaluate(opts)),
  };
}

export async function engineFor(ai) {
  if (ai.engine) {
    try { return await ai.engine(); } catch (e) { console.warn("compiled engine failed to load, using JavaScript:", e); }
  }
  return jsEngine(ai);
}
