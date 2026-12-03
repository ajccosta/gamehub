// A game's C++ engine compiled to WebAssembly (tools/cpp/<game>.cpp, its exports from tools/cpp/exports.h),
// as the engine interface of engine.js. The game gives its compiled module and how to read a position
// into numbers: `pack(pos)`, as its .cpp's Root reads them; and FEATURES, to check a network is for it.
import { loadNet } from "./net.js";

const ACTS = ["relu", "tanh", "linear"];   // net.js activations, numbered as engine.h's Net

export function wasmEngine(M, { pack, FEATURES }) {
  const out = M._malloc(4 * 8);
  const withPos = (p, f) => {
    const a = pack(p), ptr = M._malloc(4 * a.length);
    M.HEAP32.set(a, ptr >> 2);
    try { return f(ptr); } finally { M._free(ptr); }
  };
  const newTable = (mb = 16) => ({ ptr: M._engine_table(mb), free() { M._engine_free_table(this.ptr); } });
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
      const ptr = M._engine_net(json.layers.length, s, w);
      M._free(s); M._free(w);
      return { ptr, free() { M._engine_free_net(ptr); } };
    },
    search(pos, opts = {}) {
      const { ms = 1000, nodes = -1, maxDepth = 64, temperature = 0, rand = Math.random, net, reduce = true } = opts;
      withTable(opts, t => withPos(pos, p => M._engine_search(p, t.ptr, net ? net.ptr : 0, maxDepth, ms, nodes === Infinity ? -1 : nodes,
        temperature, temperature > 0 ? rand() : 0, +reduce, out)));
      const [move, value, depth, n] = M.HEAPF64.subarray(out >> 3, (out >> 3) + 4);
      return { move: move < 0 ? null : move, value, depth, nodes: n };
    },
    // One subtree of a search spread over several workers (parallel.js): pos searched `depth` deep
    // for `me` in the window (alpha, beta), `ply` moves below the root: {value, move (best found,
    // -1 none), nodes}, or null if `ms` ran out first (`soft` lets it finish anyway). `reduce` as search.js's.
    searchAt(pos, me, depth, opts = {}) {
      const { alpha = -2, beta = 2, ply = 0, soft = false, ms = Infinity, net, reduce = true } = opts;
      const nodes = withTable(opts, t => withPos(pos, p => M._engine_search_at(p, t.ptr, net ? net.ptr : 0, me, depth, alpha, beta, ply, +soft, ms, +reduce, out)));
      return nodes < 0 ? null : { value: M.HEAPF64[out >> 3], move: M.HEAPF64[(out >> 3) + 1], nodes };
    },
    valueAt(pos, me, depth, opts = {}) {
      return withTable(opts, t => withPos(pos, p => M._engine_value_at(p, me, depth, opts.ms ?? Infinity, t.ptr, opts.net ? opts.net.ptr : 0)));
    },
  };
}
