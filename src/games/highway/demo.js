// The High Way's hover preview: a lobby appears, then the race ends in a random order.
import { speaker } from "./rules.js";

export function demo(g, rand) {
  if (g.done) return null;
  if (g.room === null) return { seat: speaker(g), action: { t: "room", room: 1, a: "demo" } };
  const names = g.players.map(p => p.name).sort(() => rand() - .5);
  return { seat: speaker(g), action: { t: "result", places: names } };
}
