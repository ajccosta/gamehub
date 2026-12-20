// Mini Golf's automatic player for the hover preview: whoever is on turn putts as the computer would;
// on the computer's own turn, it plays.
import { turnOf, suggest } from "./rules.js";

export function demo(g) {
  if (g.done) return null;
  const seat = turnOf(g);
  if (seat < 0) return { seat: 0, action: { t: "cpu" } };
  const f = suggest(g, g.at + g.dur);
  return { seat, action: { t: "putt", vx: f.vx, vy: f.vy } };
}
