// The home screen's automatic player: rolls one die or two, whichever leaves it nearer the end on
// average, then moves the counter that ends up nearest the end by the board's distance, with a
// little randomness so games differ.
import { boardOf, choices, landing, deltas, deltaOf, counts, expectedTurns } from "./rules.js";

let cached = null;
export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn, act = action => ({ seat, action });
  const B = boardOf(g), key = JSON.stringify([g.jumps, g.opts]);
  if (!cached || cached.key !== key) cached = { key, E: expectedTurns(B) };
  const mine = g.tokens[seat], offer = choices(B, mine);
  const worth = (t, delta) => -cached.E[landing(B, mine[t], delta).to];
  if (g.dice === null) {
    const after = c => deltas(c).reduce((v, [p, d]) => v + p * Math.max(...offer.map(t => worth(t, d))), 0) + rand() * 0.6;
    const [count] = counts(B).map(c => [c, after(c)]).sort((a, b) => b[1] - a[1])[0];
    return act({ type: "roll", count });
  }
  const delta = deltaOf(g.dice), best = offer.map(t => [worth(t, delta) + rand() * 2, t]).sort((a, b) => b[0] - a[0])[0];
  return best ? act({ type: "move", token: best[1] }) : null;
}
