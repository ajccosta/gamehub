// Azulém's automatic player for the hover preview: one of the few best takes by the computer's own
// move order (lines filled exactly first, the floor last), without searching, so the preview stays
// quick and fills walls.
import { encode, moves, order, ai } from "./ai.js";

export function demo(g, rand) {
  if (g.done) return null;
  const p = encode(g), list = order(p, moves(p));
  return { seat: g.turn, action: ai.action(list[Math.floor(rand() * Math.min(3, list.length))], p) };
}
