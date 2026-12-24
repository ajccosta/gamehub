// Cantanhede's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { dice, slide, wood, hammer } from "../noises.js";
import { did } from "../changed.js";

export const SOUNDS = {
  // The dice first, then the climbers fall.
  bust: { make: kit => { dice(kit, { n: 3 }); slide(kit, { at: .7, up: false }); }, when: did("bust") },
  roll: { make: kit => dice(kit, { n: 3 }), when: did("roll") },
  climb: { make: (kit, n) => { for (let i = 0; i < n; i++) wood(kit, { at: i * .12, f: 420 + i * 90 }); }, when: (was, is) => did("pick")(was, is) && Math.min(2, (is.last.sums || [1]).length || 1) },
  camp: { make: kit => hammer(kit, { n: 2 }), when: did("stop") },
};
