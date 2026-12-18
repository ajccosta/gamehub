// The home screen's automatic player: closes in on the other Queen Bee and keeps pieces off its own,
// with some randomness so games differ. It looks one move ahead: a move that wins is always taken.
import { actions, act, around, queenAt, besieged, parse } from "./rules.js";

const dist = (a, b) => { const [q1, r1] = parse(a), [q2, r2] = parse(b); return (Math.abs(q1 - q2) + Math.abs(r1 - r2) + Math.abs(q1 + r1 - q2 - r2)) / 2; };

export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn, foe = 1 - seat;
  const worth = a => {
    const next = act(g, seat, a);
    if (!next) return -Infinity;
    if (next.done) return next.winner === seat ? 1000 : next.winner === -1 ? -50 : -1000;
    let w = 3 * besieged(next, foe) - 2 * besieged(next, seat) + rand() * 4;
    // Pieces next to the other queen pin her in; a piece leaving that spot gives her air.
    const q = queenAt(g, foe);
    if (q && a.type === "move") w += around(q).includes(a.from) ? -2 : dist(a.from, q) - dist(a.to, q);
    if (a.type === "place") w += a.bug === "queen" ? 2 : 1;
    return w;
  };
  let best = null, bestW = -Infinity;
  for (const a of actions(g, seat)) { const w = worth(a); if (w > bestW) { best = a; bestW = w; } }
  return best && { seat, action: best };
}
