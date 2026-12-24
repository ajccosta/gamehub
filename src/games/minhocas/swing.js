// The swinging aim (the `swing` setting): holding fire swings the sight up and down, letting go fires. Here
// are where the swing is after so long, and the rough idea it gives of where the shot would come down.
// Only views use this: the rules get the direction it ended on, like any other.
import { DIRS, MAX_SPEED, G, flight } from "./sim.js";
import { W, dice } from "./land.js";

export const SWING_MS = 6000;             // there and back
const TOP = DIRS / 4;                     // from straight up to straight down
// The elevation after holding for ms: starts level and goes up first, slowing down towards either end.
export const swingAt = ms => Math.round(TOP * Math.sin(ms / SWING_MS * 2 * Math.PI)) + 0;

const SHOWN = .55, GAP = 16, DOTS = 24;   // how much of the way is dotted, how far apart, and at most how many
const NEAR = 26, SPREAD = .07;            // the area's radius: at the worm's feet, and for each unit further
const OFF = .7;                           // the most its middle is out, in radii: the real spot is always inside

// More or less where a shot (as sim.js takes it) by worm b would go: `dots` along the start of its way and
// the `area` it comes down in, {x, y, r}, or null if that's off the map. How far out the area is depends on
// `seed` alone, so it doesn't jitter as the aim swings. Null if nothing would fly.
export function guess(w, b, shot, seed) {
  const { path, out } = flight(w, b, shot);
  if (!path.length) return null;
  const legs = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i][0], y - path[i][1])), long = legs.reduce((a, n) => a + n, 0) * SHOWN;
  const gap = Math.max(GAP, long / DOTS), dots = [];
  for (let i = 0, gone = 0, next = gap; i < legs.length && next <= long; gone += legs[i++]) for (; next <= long && next <= gone + legs[i]; next += gap) {
    const k = (next - gone) / legs[i], [x, y] = path[i], [X, Y] = path[i + 1];
    dots.push([x + (X - x) * k, y + (Y - y) * k]);
  }
  if (out) return { dots, area: null };
  const [x, y] = path[path.length - 1], r = NEAR + SPREAD * Math.hypot(x - b.x, y - b.y), rand = dice(seed), turn = rand() * 2 * Math.PI, off = r * OFF * (.4 + .6 * rand());
  return { dots, area: { x: x + Math.cos(turn) * off, y: y + Math.sin(turn) * off, r } };
}

// How far off a shot at this power (0..1) can come down on level ground: v² / g.
export const reachOf = power => Math.min(W, MAX_SPEED * power * MAX_SPEED * power / G);
