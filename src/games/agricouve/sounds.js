// Agricouve's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { wood, hammer, rustle, card, bell, buzz, scribble, pop, coin } from "../noises.js";
import { more, sum, count } from "../changed.js";

const farms = f => more(g => sum(g.players, p => count(p.farm, f)));
const all = f => more(g => sum(g.players, f));

export const SOUNDS = {
  round: { make: kit => bell(kit, { f: 660 }), when: more(g => g.round) },
  harvest: { make: kit => { rustle(kit, { len: .35 }); rustle(kit, { at: .3 }); }, when: (was, is) => is.phase === "feed" && was.phase !== "feed" },
  begging: { make: kit => buzz(kit), when: all(p => p.begging) },
  family: { make: kit => pop(kit), when: all(p => p.people) },
  house: { make: kit => hammer(kit, { n: 4 }), when: (was, is) => is.players.some((p, i) => was.players[i] && JSON.stringify(p.house) !== JSON.stringify(was.players[i].house)) },
  room: { make: kit => hammer(kit, { n: 3 }), when: farms(c => c && c.t === "room") },
  plow: { make: kit => rustle(kit, { len: .35, gain: .13 }), when: farms(c => c && c.t === "field") },
  sow: { make: kit => rustle(kit), when: farms(c => c && c.crop) },
  stable: { make: kit => hammer(kit), when: farms(c => c && c.stable) },
  fences: { make: (kit, n) => { for (let i = 0; i < Math.min(n, 5); i++) wood(kit, { at: i * .1, f: 300 }); }, when: all(p => (p.fences || []).length) },
  improvement: { make: kit => { card(kit); coin(kit, { at: .08, f: 1100 }); }, when: (was, is) => is.players.some((p, i) => was.players[i] && JSON.stringify(p.cards) !== JSON.stringify(was.players[i].cards)) },
  place: { make: kit => wood(kit, { f: 380 }), when: (was, is) => count(Object.values(is.spaces), s => s.who >= 0) > count(Object.values(was.spaces), s => s.who >= 0) },
  cook: { make: kit => pop(kit, { f: 260, gain: .1 }), when: (was, is) => is.players.some((p, i) => was.players[i] && p.left === was.players[i].left && p.goods.food > was.players[i].goods.food) },
  fed: { make: kit => scribble(kit), when: (was, is) => count(is.players, p => p.fed) > count(was.players, p => p.fed) },
};
