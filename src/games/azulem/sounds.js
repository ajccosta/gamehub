// Azulem's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { stone, click, thud } from "../noises.js";
import { TO_FLOOR } from "./rules.js";

const took = (was, is) => is.moves !== was.moves && !!is.last;

export const SOUNDS = {
  tiling: { make: kit => { for (let i = 0; i < 5; i++) stone(kit, { at: i * .11, f: 700 + i * 70 }); }, when: (was, is) => took(was, is) && !!is.last.report, after: 350 },
  floor: { make: kit => thud(kit, { gain: .2 }), when: (was, is) => took(was, is) && is.last.line === TO_FLOOR },
  tiles: { make: (kit, n) => { for (let i = 0; i < Math.min(n, 6); i++) stone(kit, { at: i * .06, f: 900 + (i % 2) * 90 }); }, when: (was, is) => took(was, is) && (is.last.n || 1) },
  first: { make: kit => click(kit, { at: .1, f: 1100 }), when: (was, is) => took(was, is) && is.marker !== was.marker && !is.last.report },
};
