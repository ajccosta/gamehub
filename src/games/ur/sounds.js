// Ur's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { dice, hops, thud, chime, coin, buzz } from "../noises.js";
import { did } from "../changed.js";
import { OFF } from "./rules.js";

const HOP = 170, ROLL = 650;   // ms, the view's
const squares = l => Math.max(1, Math.min(l.to, OFF) - l.from);
const landed = (was, is) => squares(is.last) * HOP;

export const SOUNDS = {
  hit: { make: kit => thud(kit), when: did("move", l => l.hit), after: landed },
  home: { make: kit => chime(kit), when: did("move", l => l.to >= OFF), after: landed },
  rosette: { make: kit => coin(kit, { f: 1200 }), when: did("move", l => l.again), after: landed },
  move: { make: (kit, n) => hops(kit, n, { gap: HOP / 1000, f: 420 }), when: (was, is) => did("move")(was, is) && squares(is.last) },
  pass: { make: kit => buzz(kit), when: did("roll", l => l.pass), after: ROLL },
  roll: { make: kit => dice(kit, { len: .45, n: 3 }), when: did("roll") },
};
