// The Settlers of Charlatan's engine in WebAssembly: tools/cpp/settlers.cpp, built into engine.wasm.js
// by tools/cpp/build.sh. The same rules, value and search as ai.js and ai/search.js, giving the same
// answers at the same depth (test/settlers-cpp.test.mjs), only many times faster, so a computer player
// looks further ahead in the same time. ai.js stays the reference the C++ is checked against, and the fallback.
import { FEATURES } from "./ai.js";
import { RES, DEV } from "./rules.js";
import { wasmEngine } from "../../ai/wasm.js";

const PHASES = ["setup", "roll", "discard", "robber", "steal", "main", "roads", "done"];
const DEV_KEYS = Object.keys(DEV);

// A position as the C++ reads it (readPos there): the state's numbers, the board, what's built, the
// bank and deck, then the players.
export function pack(p) {
  const P = p.players.length, pending = p.pending || { m: -1, s: -1 };
  const a = [P, p.me, p.turn, PHASES.indexOf(p.phase), p.winner, p.robber, p.target, p.back ? PHASES.indexOf(p.back) : -1,
    p.free || 0, +!!p.devPlayed, p.army, p.longest, p.turnNo, p.setup.i, p.setup.v, pending.m, pending.s, p.deck.length, p.setup.order.length];
  for (const h of p.hexes) a.push(RES.indexOf(h.res), h.num || 0);
  for (const port of p.ports) a.push(port.e, port.res ? RES.indexOf(port.res) : -1);
  for (const t of p.towns) a.push(t ? t.s * 2 + (t.city ? 1 : 0) : -1);
  a.push(...p.roads);
  for (const r of RES) a.push(p.bank[r]);
  for (const k of p.deck) a.push(DEV_KEYS.indexOf(k));
  a.push(...p.setup.order);
  for (let s = 0; s < P; s++) a.push(p.discard[s] || 0, (p.longestLen && p.longestLen[s]) || 0);
  for (const q of p.players) {
    for (const r of RES) a.push(q.hand[r]);
    a.push(q.knights, +!!q.out, q.dev.length);
    for (const c of q.dev) a.push(DEV_KEYS.indexOf(c.k), c.t);
  }
  return a;
}

let loading = null;
export const load = () => loading ||= import("./engine.wasm.js").then(m => m.default()).then(M => wasmEngine(M, { pack, FEATURES }));
