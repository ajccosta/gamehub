// Teams that take turns at the drawing, for Rabisco's team mode and Desenrasca: `n` teams, dealt out in
// seat order. A game keeps {players: [{out?}], turn}, and in `last` who drew last for each team.
export const teamOf = (seat, n) => seat % n;
export const mates = (g, team, n) => g.players.map((_, i) => i).filter(i => !g.players[i].out && teamOf(i, n) === team);
// Who draws in the turn after g.turn, and its round: each team in turn, a round being as many turns each
// as the biggest team has players (so in a smaller one somebody draws twice).
export function nextUp(g, n) {
  const turn = g.turn + 1, team = turn % n, last = g.last ? g.last[team] : -1, side = mates(g, team, n);
  return { drawer: side.find(i => i > last) ?? side[0], round: Math.floor(turn / (n * Math.ceil(g.players.length / n))) + 1 };
}
export function drew(g, n, seat) { g.last = Object.assign(Array(n).fill(-1), g.last, { [teamOf(seat, n)]: seat }); }
