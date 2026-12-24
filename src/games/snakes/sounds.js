// Snakes & Ladders' sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { dice, hops, slide, thud } from "../noises.js";
import { did } from "../changed.js";

const HOP = 150, ROLL = 600, SLIDE = 520, DUEL = 900;   // ms, the view's
const rolled = was => was.dice == null ? ROLL : 0;
const landed = (was, is) => rolled(was) + Math.abs(is.last.delta) * HOP;

export const SOUNDS = {
  ladder: { make: kit => slide(kit, { up: true }), when: did("move", l => l.jump === "ladder"), after: landed },
  snake: { make: kit => slide(kit, { up: false }), when: did("move", l => l.jump && l.jump !== "ladder"), after: landed },
  duel: {
    make: (kit, n) => { for (let i = 0; i < n; i++) { dice(kit, { at: i * (DUEL + SLIDE) / 1000 }); thud(kit, { at: (i * (DUEL + SLIDE) + DUEL) / 1000 }); } },
    when: (was, is) => did("move")(was, is) && Math.min(3, (is.last.duels || []).length),
    after: (was, is) => landed(was, is) + (is.last.jump ? SLIDE : 0),
  },
  move: { make: (kit, n) => hops(kit, n, { gap: HOP / 1000, f: 340 }), when: (was, is) => did("move")(was, is) && Math.abs(is.last.delta), after: rolled },
  roll: { make: kit => dice(kit, { len: .45 }), when: (was, is) => did("roll")(was, is) || did("move")(was, is) && rolled(was) > 0 },
};
