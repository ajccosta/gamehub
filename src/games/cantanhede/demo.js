// Cantanhede's automatic player for the hover preview: without searching, it takes the pairs that
// climb most and rolls on while a roll is worth more on average than stopping, with a little
// randomness so games differ (and lean bold, so the preview shows busts as well as claims).
import { encode, order, rollEdge } from "./ai.js";

export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn, p = encode(g);
  if (g.dice) {
    const list = order(p, p.opts.map((_, i) => i + 2)), k = rand() < 0.8 ? 0 : Math.floor(rand() * list.length);
    return { seat, action: { type: "pick", i: list[k] - 2 } };
  }
  return { seat, action: { type: rollEdge(p) > (rand() - 0.6) * 0.04 ? "roll" : "stop" } };
}
