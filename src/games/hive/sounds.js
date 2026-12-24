// Hive's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { stone, bell, buzz, swoosh } from "../noises.js";
import { did } from "../changed.js";

export const SOUNDS = {
  queen: { make: kit => { stone(kit, { f: 700 }); bell(kit, { at: .08, f: 740, gain: .07 }); }, when: did("place", l => l.bug === "queen"), after: 120 },
  place: { make: kit => stone(kit, { f: 760, gain: .18 }), when: did("place", l => l.bug !== "queen"), after: 120 },
  move: { make: kit => { swoosh(kit, { len: .3, gain: .06 }); stone(kit, { at: .4, f: 640, gain: .18 }); }, when: did("move") },
  passed: { make: kit => buzz(kit, { gain: .05 }), when: (was, is) => is.seq !== was.seq && !!is.last && is.last.passed != null, after: 500 },
};
