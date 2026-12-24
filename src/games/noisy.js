// Sounds for the views that draw a moving game themselves, frame by frame. Pucks and balls can touch
// something many times a second, so each sound of a table waits a little before it is heard again.
//
//   const sound = noisy(SOUNDS);
//   sound(ctx, "wall", .4)    // plays SOUNDS.wall.make(kit, .4); silent in previews and reviews
import { play } from "../sound.js";

const GAP_MS = 70;

export function noisy(table, { gap = GAP_MS, out = play, clock = () => performance.now() } = {}) {
  const last = {};
  return (ctx, id, ...args) => {
    if (!ctx || ctx.quiet) return false;
    const now = clock(), wait = table[id].gap ?? gap;
    if (now - (last[id] ?? -Infinity) < wait) return false;
    last[id] = now;
    out(table[id].make, ...args);
    return true;
  };
}

// Hears a simulation that runs in the view, a frame at a time. An entry of the table then has one of:
//   each(s) -> [id, …]   what is happening now, by ids that stay the same from frame to frame and when a
//     late move has the simulation run again ("goal at 1200"): each is heard once. [id, ...args] passes args
//   frame(was, is) -> true, a number or false: something that happened between two frames
// `snap(s)` copies what `frame` needs, as the simulation goes on in place; it must keep the time t.
// Nothing is heard on the first frame, nor after a stop (a hidden tab): what happened then is old.
const STOP_MS = 400, FORGET_MS = 5000;

export function frames(table, snap = s => ({ t: s.t }), opts) {
  const sound = noisy(table, opts), entries = Object.entries(table);
  let was = null, known = new Map();
  return {
    reset() { was = null; known = new Map(); },
    hear(ctx, s) {
      const is = snap(s), quiet = !was || Math.abs(is.t - was.t) > STOP_MS;
      for (const [key, e] of entries) {
        if (e.each) for (const ev of e.each(s)) {
          const [id, ...args] = [ev].flat(), k = key + " " + id;
          if (!known.has(k) && !quiet) sound(ctx, key, ...args);
          known.set(k, is.t);
        }
        const hit = e.frame && !quiet && e.frame(was, is);
        if (hit) sound(ctx, key, ...(hit === true ? [] : [hit]));
      }
      for (const [k, t] of known) if (is.t - t > FORGET_MS) known.delete(k);
      was = is;
    },
  };
}

// Whether something of radius r at p is at the edge of a w × h table, give or take `slack`.
export const atRim = (p, w, h, r, slack) => p.x < r + slack || p.x > w - r - slack || p.y < r + slack || p.y > h - r - slack;

// How hard a moving thing was knocked between two frames: 0 for none worth hearing, up to 1 for a
// change of `full` in its speed. a and b are {vx, vy}.
export function jolt(a, b, full, least = .06) {
  if (!a || !b) return 0;
  const v = Math.hypot(b.vx - a.vx, b.vy - a.vy) / full;
  return v < least ? 0 : Math.min(1, v);
}

// The same for a replay's frames, which hold only places: turns(frames, body, ms) lists the knocks of
// one body as [{at, v}] with v its change of speed; `at` in ms, frames `ms` apart, body(frame) = [x, y].
export function turns(frames, body, ms, full, least = .06) {
  const out = [];
  let was = null, resting = 0;
  for (let i = 1; i < frames.length; i++) {
    const a = body(frames[i - 1]), b = body(frames[i]);
    const v = a && b ? { vx: (b[0] - a[0]) / ms, vy: (b[1] - a[1]) / ms } : null;
    const hit = jolt(was, v, full, least);
    if (hit && i > resting) { out.push({ at: (i - 1) * ms, v: hit }); resting = i + 2; }
    was = v;
  }
  return out;
}

// Plays such a list along with the replay that draws the frames: call it every frame with the ms since
// it began. What a hidden tab missed is dropped.
export const along = list => {
  const left = [...list].sort((a, b) => a.at - b.at);
  return (ms, hit) => {
    while (left.length && left[0].at <= ms) { const k = left.shift(); if (ms - k.at <= STOP_MS) hit(k); }
  };
};
