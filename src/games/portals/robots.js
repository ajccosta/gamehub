// What the small robots that solve Portals' chambers can do, one step at a time. A chamber's `way`
// is a list of these for each player.

// A step looks at the robot's body and the game, does things through `press`, and says when it is over.
// `n` counts the DT steps it has run for.
const heading = b => (b.flip ? -b.input : b.input);
const steer = (b, m, press) => { if (heading(b) !== m) press({ do: "move", m }); };

export const wait = ticks => ({ n }) => n >= ticks;
export const fire = (slot, x, y) => ({ n, press }) => { if (!n) press({ do: "portal", slot, x, y }); return n >= 25; };
const tap = what => ({ n, press }) => { if (!n) press({ do: what }); return n >= 8; };
export const jump = tap("jump"), grab = tap("grab");
/** Walk to x and stop there. */
export const go = (x, near = 2) => ({ b, press }) => {
  const close = Math.abs(b.x - x) <= near;
  steer(b, close ? 0 : Math.sign(x - b.x), press);
  return close && b.grounded;
};
/** Keep heading one way until something is true. */
export const head = (m, until) => ({ b, g, press }) => { if (until(b, g)) return true; steer(b, m, press); return false; };
/** Drift towards x until something is true. */
export const drift = (x, until) => ({ b, g, press }) => {
  if (until(b, g)) return true;
  steer(b, Math.abs(b.x - x) <= 2 ? 0 : Math.sign(x - b.x), press);
  return false;
};
/** Let go of the keys and come to a stop. */
export const rest = ({ b, n, press }) => { steer(b, 0, press); return n >= 15; };
export const until = fn => ({ b, g }) => fn(b, g);
/** Until something is true of another player. */
export const seat = (s, fn) => until((b, g) => fn(g.bodies[s]));
/** Until another player has both portals open. */
export const linked = s => until((b, g) => g.portals[s].every(Boolean));
export const on = id => until((b, g) => g.on.includes(id));
export const past = x => b => b.x > x;
export const landed = b => b.grounded;
