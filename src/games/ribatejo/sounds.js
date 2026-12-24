// Ribatejo's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { card, cards, wood, whistle, bell } from "../noises.js";
import { more, count } from "../changed.js";

const held = f => (was, is) => is.players.some((p, i) => was.players[i] && f(p, was.players[i]));
const size = v => Array.isArray(v) ? v.length : typeof v === "number" ? v : Object.values(v || {}).reduce((a, b) => a + (+b || 0), 0);

export const SOUNDS = {
  last: { make: kit => bell(kit, { f: 660 }), when: (was, is) => is.final >= 0 && was.final < 0, after: 500 },
  // The carriages go down one by one, and the engine whistles.
  claim: { make: kit => { for (let i = 0; i < 4; i++) wood(kit, { at: i * .09, f: 300 + i * 25 }); whistle(kit, { at: .4, len: .2, gain: .03 }); }, when: more(g => count(g.routes, r => r >= 0)) },
  tickets: { make: kit => cards(kit, 3), when: held((p, was) => size(p.offer) !== size(was.offer) || size(p.tickets) !== size(was.tickets)) },
  draw: { make: kit => card(kit), when: held((p, was) => size(p.hand) > size(was.hand)) },
};
