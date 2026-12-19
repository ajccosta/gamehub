// The soccer games' automatic players for the hover preview.
import { discOf } from "./rules.js";
import { turnOf, choose } from "./flick.js";

// Soccer: the computer takes every person's player, then the preview only has to keep the ball's clock
// moving.
export function demo(g) {
  if (g.done) return null;
  const human = g.discs.find(d => d.seat >= 0);
  return human ? { seat: human.seat, action: { t: "robot" } } : { seat: 0, action: { t: "sync" } };
}

// Button Soccer: whoever is on turn flicks as the computer would; on the computer's own turn, it plays.
export function flickDemo(g) {
  if (g.done) return null;
  const seat = turnOf(g);
  if (seat < 0) return { seat: 0, action: { t: "cpu" } };
  const f = choose(g);
  return { seat, action: { t: "flick", d: f.d, vx: f.vx, vy: f.vy } };
}
