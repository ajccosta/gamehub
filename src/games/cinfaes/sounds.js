// Cinfães' sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { dice, scribble, click, fanfare, buzz } from "../noises.js";
import { did } from "../changed.js";

export const SOUNDS = {
  great: { make: kit => fanfare(kit, { at: .2, gap: .07, gain: .09 }), when: did("score", l => l.pts >= 40 || l.extra) },
  nothing: { make: kit => buzz(kit, { at: .2, gain: .05 }), when: did("score", l => !l.pts) },
  score: { make: kit => scribble(kit), when: did("score") },
  roll: { make: (kit, n) => dice(kit, { n }), when: (was, is) => did("roll")(was, is) && 3 },
  keep: { make: kit => click(kit), when: did("keep") },
};
