// The home screen's automatic player: rolls, then takes a capture if it can, else a rosette, else
// bears off, else enters or runs a piece, with a little randomness so games differ.
import { movable, target, opponentAt, ROSETTES, OFF, HOME } from "./rules.js";

export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn, move = action => ({ seat, action });
  if (g.roll === null) return move({ type: "roll" });
  const worth = i => {
    const from = g.pieces[seat][i], to = target(g, seat, i);
    return (opponentAt(g, seat, to) !== -1 ? 8 : 0) + (ROSETTES.includes(to) ? 6 : 0)
      + (to === OFF ? 4 : 0) + (from === HOME ? 2 : 0) + rand() * 5;
  };
  const ranked = movable(g, seat).map(i => [worth(i), i]).sort((a, b) => b[0] - a[0]);
  return ranked.length ? move({ type: "move", piece: ranked[0][1] }) : null;
}
