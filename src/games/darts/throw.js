// From the player's hand to a throw: pure sums on where the pointer went, so they can be tested.
// You pull the dart back and flick it at the mark. What counts is how fast it was going when you let go,
// and whether it was going straight at the mark. How much of the error reaches the board is the game's
// `feel` (rules.js, FEELS). Points are in the screen's pixels, y down; times in ms.
import { PUSH } from "./rules.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LAST = 80;                           // ms before letting go that make the flick
const LEAST = .3;                          // px/ms: slower than this is a change of mind
const IDEAL = { mouse: 1.9, pen: 1.6, touch: 1.5 };   // px/ms
const EASY = .12, HARDER = .19;            // how far off the ideal speed (as a logarithm) costs nothing, and what the rest does to the push
const STRAIGHT = .015, WRIST = 1000;        // radians off the line that cost nothing, and mm a radian after that

// An error with its first bit forgiven.
const beyond = (v, free) => Math.sign(v) * Math.max(0, Math.abs(v) - free);
export const pushOf = (over, k) => Math.round(clamp(1 + beyond(over, EASY) * HARDER * k, ...PUSH) * 1e4) / 1e4;
const sideOf = (angle, k) => Math.round(clamp(beyond(angle, STRAIGHT) * WRIST * k, -300, 300) * 10) / 10 + 0;   // + 0: never -0

// samples [{x, y, t}…] up to letting go, and the mark on the screen → {push, side}, or null for no throw.
export function flick(samples, mark, type, k) {
  const end = samples[samples.length - 1], from = samples.find(s => end.t - s.t <= LAST);
  const ms = Math.max(8, end.t - from.t), vx = (end.x - from.x) / ms, vy = (end.y - from.y) / ms, v = Math.hypot(vx, vy);
  if (samples.length < 2 || v < LEAST || vy > -v * .5) return null;
  // The flick starts where the dart was pulled back furthest. From there, straight up and straight at the
  // mark are both straight: what counts is how far off the nearer of the two it went.
  const low = samples.reduce((a, s) => s.y >= a.y ? s : a), went = Math.atan2(vx, -vy);
  const angle = [went, went - Math.atan2(mark.x - low.x, Math.max(60, low.y - mark.y))].reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a);
  return { push: pushOf(Math.log(v / (IDEAL[type] || IDEAL.mouse)), k), side: sideOf(angle, k) };
}

// Where the mark has wandered to (mm) after holding the dart for `held` ms: the hand steadies in half a
// second or so, and starts to shake if you wait too long.
export function sway(held, k) {
  const size = 7 * (.5 + k / 2) * (.35 + .9 * Math.exp(-held / 350) + clamp((held - 2200) / 2500, 0, 1.4)), s = held / 1000;
  return [size * (Math.sin(s * 2.9 + 1) + .5 * Math.sin(s * 6.1)) / 1.5, size * (Math.sin(s * 3.7) + .5 * Math.sin(s * 5.3 + 2)) / 1.5];
}

// The keyboard's flick: a needle that swings from too soft (-1) to too hard (1) and back while you hold.
export const needle = held => -Math.cos(held / 520 * Math.PI);
export const needlePush = (at, k) => pushOf(at * 1.1, k);

// What was off about a throw, for the line under the room: each -1, 0 or 1.
export const verdict = ({ push, side }) => ({ hard: Math.abs(push - 1) < .006 ? 0 : Math.sign(push - 1), right: Math.abs(side) < 5 ? 0 : Math.sign(side) });
