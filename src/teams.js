// Teams of any size, picked in the lobby (a game's `teams`, see games/index.js) or dealt out. Games
// whose teams are always dealt in seat order (Rabisco, Desenrasca) have games/rabisco/teams.js.

// Each player's team, 0..n-1: the one they picked ({team}), else the smallest so far, in seat order.
export function dealTeams(players, n) {
  const size = Array(n).fill(0), picked = p => Number.isInteger(p.team) && p.team >= 0 && p.team < n;
  for (const p of players) if (picked(p)) size[p.team]++;
  return players.map(p => { const k = picked(p) ? p.team : size.indexOf(Math.min(...size)); if (!picked(p)) size[k]++; return k; });
}
export const emptyTeam = (teams, n) => Array.from({ length: n }, (_, k) => k).some(k => !teams.includes(k));

// Who of `members` (seats in order) comes after `seat`, round and round.
export const nextOf = (members, seat) => members.find(i => i > seat) ?? members[0];
