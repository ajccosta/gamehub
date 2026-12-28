// What each device in the room does, in a game where that can differ (`roles` in games/index.js): one shows the
// game, another is only a controller. The pick is kept on the seat (`role`), so everybody sees the same.
export const rolesAt = (game, i) => (game.roles || []).filter(r => !r.at || r.at(i));
// The role of seat i: the one picked, or else the first that is usual now. null in a game without roles.
export function roleOf(game, seats, i) {
  const can = rolesAt(game, i);
  return can.find(r => r.id === seats[i]?.role) || can.find(r => r.usual?.(seats)) || can[0] || null;
}
// The seats that play, without a device that only shows the game.
export const thatPlay = (game, seats) => seats.filter((s, i) => !roleOf(game, seats, i)?.idle);
