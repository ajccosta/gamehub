// The home screen's automatic player: mostly pops a blob that's about to burst (one next to an
// enemy first, so chains take squares), otherwise grows a random blob of its own.
import { canPlay, links, openersFor } from "./rules.js";

export function demo(g, rand) {
  if (g.winner !== -1) return null;
  const pick = list => list[Math.floor(rand() * list.length)];
  const mine = g.cells.map((_, i) => i).filter(i => canPlay(g, i)), opens = openersFor(g);
  if (!mine.length) return opens.length ? { seat: g.turn, action: { type: pick(opens).type } } : null;
  const ripe = mine.filter(i => g.cells[i].o === g.turn && g.cells[i].n >= g.popAt - 1);
  const raid = ripe.filter(i => links(g, i).some(k => g.cells[k].o >= 0 && g.cells[k].o !== g.turn));
  const cell = raid.length && rand() < 0.8 ? pick(raid) : ripe.length && rand() < 0.6 ? pick(ripe) : pick(mine);
  return { seat: g.turn, action: { type: "pop", cell } };
}
