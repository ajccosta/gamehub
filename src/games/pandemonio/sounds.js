// Pandemónio's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { boom, buzz, chime, hammer, pop, wood, card, fanfare } from "../noises.js";
import { more, less, sum, count } from "../changed.js";

const cured = g => count(g.cured), cubes = g => sum(g.cubes);

export const SOUNDS = {
  outbreak: { make: kit => boom(kit, { len: .7 }), when: more(g => g.outbreaks) },
  epidemic: { make: kit => { buzz(kit, { f: 180, len: .3 }); buzz(kit, { at: .32, f: 180, len: .3 }); }, when: more(g => g.rate) },
  cure: { make: kit => fanfare(kit, { gap: .08 }), when: more(cured) },
  station: { make: kit => hammer(kit, { n: 3 }), when: more(g => (g.stations || []).length) },
  infect: { make: (kit, n) => { for (let i = 0; i < Math.min(n, 4); i++) pop(kit, { at: i * .12, f: 220, gain: .12 }); }, when: more(cubes) },
  treat: { make: kit => chime(kit, { gain: .07 }), when: less(cubes) },
  travel: { make: kit => wood(kit, { f: 400 }), when: (was, is) => is.at.some((c, i) => c !== was.at[i]) },
  cards: { make: kit => card(kit), when: (was, is) => is.hands.some((h, i) => h.length !== was.hands[i].length) },
};
