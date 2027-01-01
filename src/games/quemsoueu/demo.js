// The hover preview: the heads with their characters, then a winner.
import { active } from "./rules.js";

export function demo(g, rand) {
  if (g.done) return null;
  const seats = active(g), seat = seats[Math.floor(rand() * seats.length)];
  return { seat, action: { t: "won", seats: [seat] } };
}
