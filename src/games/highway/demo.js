// The High Way's hover preview: a lobby appears, then the race ends in a random order.
export function demo(g, rand) {
  if (g.done) return null;
  if (g.room === null) return { seat: 0, action: { t: "room", room: 1, a: "demo" } };
  const names = g.players.map(p => p.name).sort(() => rand() - .5);
  return { seat: 0, action: { t: "result", places: names } };
}
