// Lissabonne: an automatic player for the home screen's preview. It lays the tile somewhere legal,
// favouring squares that touch more of the map, and now and then puts a follower on it.
import { spots, claimable, key } from "./rules.js";

const pick = (list, rand) => list[Math.floor(rand() * list.length)];

export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn;
  if (g.phase === "place") {
    if (!g.tile) return null;
    // One entry per (square, turn), repeated once per neighbouring tile so snug squares win more often.
    const near = (x, y) => [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([dx, dy]) => g.board[key(x + dx, y + dy)]).length;
    const options = spots(g, g.tile).flatMap(({ x, y, turns }) => turns.flatMap(r => Array(near(x, y) ** 2).fill({ x, y, r })));
    if (!options.length) return null;
    return { seat, action: { type: "place", ...pick(options, rand) } };
  }
  if (g.phase === "follow") {
    const free = g.players[seat].left ? claimable(g) : [];
    const f = free.length && rand() < 0.6 ? pick(free, rand) : -1;
    return { seat, action: { type: "follow", f } };
  }
  return null;
}
