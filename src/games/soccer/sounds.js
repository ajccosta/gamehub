// The sounds of both soccers, one entry each, made with the hub's kit (src/sound.js). The view plays them
// (../noisy.js): Soccer as the ball moves, Button Soccer along with the replay of a flick.
import { knock, whistle, fanfare, buzz, swoosh } from "../noises.js";
import { atRim, jolt } from "../noisy.js";
import { W, H } from "./pitch.js";
import { BR, KICK_V } from "./rules.js";

const cheer = kit => { whistle(kit); fanfare(kit, { at: .3, gap: .08, gain: .09 }); };

export const snap = s => ({ t: s.t, ball: { ...s.ball }, goals: s.score[0] + s.score[1], live: s.t > s.serveAt });
const hit = wall => (was, is) => was.live && is.goals === was.goals && atRim(is.ball, W, H, BR, 4) === wall && jolt(was.ball, is.ball, KICK_V, .12);

export const SOUNDS = {
  goal: { make: cheer, each: s => s.last && s.last.type === "goal" ? [s.last.at] : [] },
  whistle: { make: kit => whistle(kit, { len: .18 }), each: s => s.t > s.serveAt && !s.done ? [s.serveAt] : [] },
  kick: { make: (kit, v) => knock(kit, v, { f: 190 }), frame: hit(false) },
  board: { make: (kit, v) => knock(kit, v * .8, { f: 280 }), frame: hit(true) },
};

export const BUTTON_SOUNDS = {
  goal: { make: cheer },
  miss: { make: kit => buzz(kit, { gain: .05 }) },
  limit: { make: kit => whistle(kit, { len: .18 }) },
  flick: { make: (kit, v) => { swoosh(kit, { len: .1, gain: .08 }); knock(kit, v, { f: 700 }); } },
  hit: { make: (kit, v) => knock(kit, v, { f: 620 }) },
};
