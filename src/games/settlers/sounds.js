// Settlers' sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { dice, hammer, wood, card, cards, coin, thud, swoosh, fanfare, buzz } from "../noises.js";
import { more, less, turned, count, sum } from "../changed.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cities = g => count(g.towns, t => t && t.city);
const won = k => (was, is) => is[k] !== was[k] && is[k] >= 0;

export const SOUNDS = {
  title: { make: kit => fanfare(kit, { gap: .07, gain: .08 }), when: (was, is) => won("longest")(was, is) || won("army")(was, is) },
  robber: { make: kit => { thud(kit); buzz(kit, { at: .05, gain: .05 }); }, when: turned(g => g.robber) },
  city: { make: kit => { hammer(kit, { n: 3 }); coin(kit, { at: .4, f: 1100 }); }, when: more(cities) },
  town: { make: kit => hammer(kit, { n: 3 }), when: more(g => count(g.towns)) },
  road: { make: kit => wood(kit, { f: 260 }), when: more(g => count(g.roads, r => r >= 0)) },
  roll: { make: kit => dice(kit), when: (was, is) => !!is.dice && (!was.dice || is.turnNo !== was.turnNo) },
  seven: { make: kit => buzz(kit, { at: .55 }), when: (was, is) => !!is.dice && !was.dice && sum(is.dice) === 7 },
  knight: { make: kit => swoosh(kit), when: more(g => sum(g.players, p => p.knights)) },
  buy: { make: kit => card(kit), when: less(g => typeof g.deck === "number" ? g.deck : (g.deck || []).length) },
  steal: { make: kit => card(kit), when: (was, is) => was.phase === "steal" && is.phase !== "steal" },
  discard: { make: kit => cards(kit, 3), when: less(g => Object.keys(g.discard || {}).length) },
  // Cards change hands with nothing built or bought: a trade.
  trade: { make: kit => coin(kit), when: (was, is) => is.phase === "main" && was.phase === "main" && is.turnNo === was.turnNo && ["towns", "roads", "deck"].every(k => same(is[k], was[k])) && is.players.some((p, i) => !same(p.hand, was.players[i].hand)) },
};
