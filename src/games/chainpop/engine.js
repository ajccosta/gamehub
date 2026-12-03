// Cocó Wars' engine in WebAssembly: tools/cpp/chainpop.cpp, built into engine.wasm.js by
// tools/cpp/build.sh. The same search as ai/search.js, giving the same answers at the same depth
// (test/chainpop-cpp.test.mjs), only several times faster, so a computer player looks further ahead in
// the same time. ai.js stays the reference the C++ is checked against, and the fallback.
import { FEATURES } from "./ai.js";
import { loadNet } from "../../ai/net.js";

// A position as the C++ reads it (readPos there): settings, then the squares, then the players.
export function pack(p, depth = 0) {
  const a = [p.size, p.popAt, p.P, p.turn, p.winner, p.drops, p.moves, p.ring, p.shrinkAt,
    +p.wrap, +p.bombs, +p.gold, +p.fort, +p.shrink, +p.swapped, depth];
  for (let i = 0; i < p.N; i++) a.push(p.o[i], p.n[i], p.t[i]);
  for (let k = 0; k < p.P; k++) a.push(p.moved[k], p.out[k], p.first[k], p.firstAt[k], p.turns[k], p.skipped[k]);
  return a;
}

const ACTS = ["relu", "tanh", "linear"];   // net.js activations, numbered as chainpop.cpp's Net

let loading = null;
export const load = () => loading ||= import("./engine.wasm.js").then(m => m.default()).then(engine);

// The engine interface of ai/engine.js.
function engine(M) {
  const out = M._malloc(4 * 8);
  const withPos = (p, f) => {
    const a = pack(p), ptr = M._malloc(4 * a.length);
    M.HEAP32.set(a, ptr >> 2);
    try { return f(ptr); } finally { M._free(ptr); }
  };
  const newTable = (mb = 16) => ({ ptr: M._cp_table(mb), free() { M._cp_free_table(this.ptr); } });
  // A table for one call when none is given.
  const withTable = (opts, f) => {
    if (opts.table) return f(opts.table);
    const t = newTable(opts.mb || 16);
    try { return f(t); } finally { t.free(); }
  };
  return {
    name: "wasm",
    newTable,
    loadNet(json) {
      if (json.features !== FEATURES) throw new Error(`network was trained on ${json.features}, the game now gives ${FEATURES}`);
      loadNet(json);   // checks the layers' sizes
      const shape = json.layers.flatMap(l => [l.in, l.out, ACTS.indexOf(l.act)]);
      const params = Float32Array.from(json.layers.flatMap(l => [...l.w, ...l.b]));
      const s = M._malloc(4 * shape.length), w = M._malloc(4 * params.length);
      M.HEAP32.set(shape, s >> 2); M.HEAPF32.set(params, w >> 2);
      const ptr = M._cp_net(json.layers.length, s, w);
      M._free(s); M._free(w);
      return { ptr, free() { M._cp_free_net(ptr); } };
    },
    search(pos, opts = {}) {
      const { ms = 1000, maxDepth = 64, temperature = 0, rand = Math.random, net } = opts;
      withTable(opts, t => withPos(pos, p => M._cp_search(p, t.ptr, net ? net.ptr : 0, maxDepth, ms, temperature, temperature > 0 ? rand() : 0, out)));
      const [move, value, depth, nodes] = M.HEAPF64.subarray(out >> 3, (out >> 3) + 4);
      return { move: move < 0 ? null : move, value, depth, nodes };
    },
    // One root pass at `depth` over `moves` (a share of the position's moves, for one of several
    // workers), looking for moves better than `alpha`: {values: one per move, exact with `all`, else
    // exact only above alpha for the best so far; nodes}, or null if `ms` ran out first (`soft` lets
    // the pass finish anyway).
    searchMoves(pos, moves, depth, opts = {}) {
      const { alpha = -3, all = false, soft = false, ms = Infinity, net } = opts, mv = M._malloc(4 * moves.length), vals = M._malloc(8 * moves.length);
      M.HEAP32.set(moves, mv >> 2);
      try {
        const nodes = withTable(opts, t => withPos(pos, p => M._cp_search_moves(p, t.ptr, net ? net.ptr : 0, mv, moves.length, depth, alpha, +all, +soft, ms, vals)));
        return nodes < 0 ? null : { values: Array.from(M.HEAPF64.subarray(vals >> 3, (vals >> 3) + moves.length)), nodes };
      } finally { M._free(mv); M._free(vals); }
    },
    valueAt(pos, me, depth, opts = {}) {
      return withTable(opts, t => withPos(pos, p => M._cp_value_at(p, me, depth, opts.ms ?? Infinity, t.ptr, opts.net ? opts.net.ptr : 0)));
    },
  };
}
