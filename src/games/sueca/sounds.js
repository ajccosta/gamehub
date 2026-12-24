// Sueca's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { card, cards, shuffle, coin, swoosh } from "../noises.js";
import { did } from "../changed.js";

const TRICK = 1300, HAND = 3200;   // ms a finished trick and hand stay on the table, the view's

export const SOUNDS = {
  play: { make: kit => card(kit, { gain: .2 }), when: did("play") },
  hand: { make: kit => coin(kit), when: did("play", l => l.handOver), after: TRICK * .5 },
  trick: { make: kit => swoosh(kit, { len: .25, gain: .08 }), when: did("play", l => l.trick && !l.handOver), after: TRICK },
  deal: { make: kit => { shuffle(kit); cards(kit, 4, { at: .4 }); }, when: (was, is) => is.handNo !== was.handNo && !is.done, after: HAND },
};
