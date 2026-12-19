// Cocó Wars' engine in WebAssembly: tools/cpp/chainpop.cpp, built into engine.wasm.js by
// tools/cpp/build.sh. The same search as ai/search.js, giving the same answers at the same depth
// (test/chainpop-cpp.test.mjs), only several times faster, so a computer player looks further ahead in
// the same time. ai.js stays the reference the C++ is checked against, and the fallback.
import { FEATURES } from "./ai.js";
import { wasmEngine } from "../../ai/wasm.js";

// A position as the C++ reads it (readPos there): settings, then the squares, then the players.
export function pack(p, depth = 0) {
  const a = [p.size, p.popAt, p.P, p.turn, p.winner, p.drops, p.moves, p.ring, p.shrinkAt,
    +p.wrap, +p.bombs, +p.gold, +p.fort, +p.shrink, +p.swapped, p.pie, depth];
  for (let i = 0; i < p.N; i++) a.push(p.o[i], p.n[i], p.t[i]);
  for (let k = 0; k < p.P; k++) a.push(p.moved[k], p.out[k], p.first[k], p.firstAt[k], p.turns[k], p.skipped[k]);
  return a;
}

let loading = null;
export const load = () => loading ||= import("./engine.wasm.js").then(m => m.default()).then(M => wasmEngine(M, { pack, FEATURES }));
