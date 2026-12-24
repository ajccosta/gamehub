// Canasta's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { card, cards, shuffle, swoosh, coin } from "../noises.js";

const did = t => (was, is) => !!is.last && is.last.t === t && (is.at !== was.at || JSON.stringify(is.last) !== JSON.stringify(was.last));

export const SOUNDS = {
  scored: { make: kit => coin(kit, { at: .1 }), when: (was, is) => is.phase === "scored" && was.phase !== "scored" },
  deal: { make: kit => { shuffle(kit); cards(kit, 5, { at: .4 }); }, when: (was, is) => is.deal !== was.deal },
  take: { make: kit => { swoosh(kit, { len: .3 }); cards(kit, 3, { at: .1 }); }, when: did("take") },
  meld: { make: (kit, n) => cards(kit, n), when: (was, is) => did("meld")(was, is) && (is.last.n || 3) },
  discard: { make: kit => card(kit, { gain: .2 }), when: did("discard") },
  draw: { make: kit => card(kit, { gain: .11 }), when: did("draw") },
};
