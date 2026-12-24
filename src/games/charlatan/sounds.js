// Charlatan's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { dice, hammer, wood, coin, click, swoosh } from "../noises.js";
import { more, sum } from "../changed.js";
import { MAP } from "./rules.js";

// The rules call settlements and cities both spots; the map says which.
const isCity = b => MAP.spots[b.id].kind === "city";
const built = (kind, test = () => true) => more(g => g.t.built.filter(b => b.kind === kind && test(b)).length);
const same = f => (was, is) => is.turn === was.turn && f(was, is);

export const SOUNDS = {
  city: { make: kit => { hammer(kit, { n: 3 }); coin(kit, { at: .4, f: 1100 }); }, when: built("spot", isCity) },
  settlement: { make: kit => hammer(kit, { n: 3 }), when: built("spot", b => !isCity(b)) },
  road: { make: kit => wood(kit, { f: 260 }), when: built("road") },
  knight: { make: kit => swoosh(kit, { len: .18 }), when: built("knight") },
  joker: { make: kit => coin(kit, { f: 900 }), when: more(g => sum(g.players, p => sum(p.knightUsed, u => u ? 1 : 0))) },
  roll: { make: kit => dice(kit, { n: 3 }), when: (was, is) => is.t.rolls > (is.turn === was.turn && is.round === was.round ? was.t.rolls : 0) },
  trade: { make: kit => coin(kit), when: more(g => sum(Object.values(g.t.bonus))) },
  keep: { make: kit => click(kit), when: same((was, is) => is.t.rolls === was.t.rolls && JSON.stringify(is.t.kept) !== JSON.stringify(was.t.kept)) },
};
