// The sounds of a table with a puck, one entry each, made with the hub's kit (src/sound.js) and heard by
// the view as it moves the puck (../noisy.js). Touch Hockey has them too, with its own sizes and pitch.
import { knock, fanfare } from "../noises.js";
import { atRim, jolt } from "../noisy.js";
import { W, H, PR } from "./rules.js";

// What the sounds need to remember of a frame.
export const snap = s => ({ t: s.t, puck: { ...s.puck }, goals: s.score[0] + s.score[1], live: s.t > s.serveAt });

// full: the change of speed that sounds as hard as it gets; f: the pitch of the puck.
export function hockeySounds({ W, H, PR, full, f }) {
  const hit = wall => (was, is) => was.live && is.goals === was.goals
    && atRim(is.puck, W, H, PR, Math.hypot(is.puck.vx, is.puck.vy) * 20 + PR * .3) === wall && jolt(was.puck, is.puck, full);
  return {
    goal: { make: kit => fanfare(kit, { gap: .07, gain: .1 }), each: s => s.last && s.last.type === "goal" ? [s.last.at] : [] },
    mallet: { make: (kit, v) => knock(kit, v, { f }), frame: hit(false) },
    wall: { make: (kit, v) => knock(kit, v * .7, { f: f * .6 }), frame: hit(true) },
  };
}

export const SOUNDS = hockeySounds({ W, H, PR, full: .6, f: 1100 });
