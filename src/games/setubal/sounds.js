// Setúbal's sounds, one entry each (src/hear.js), made with the hub's kit (src/sound.js).
import { card, cards, shuffle, buzz, coin, click, chime } from "../noises.js";

const DEAL = 240;   // ms between cards, the view's
const news = (was, is) => is.seq !== was.seq ? is.events || [] : [];
const has = test => (was, is) => news(was, is).some(test);
// How long the cards dealt before the first event that fits take.
const upTo = test => (was, is) => { const e = news(was, is), i = e.findIndex(test); return e.slice(0, i + 1).filter(x => x.k === "draw").length * DEAL; };
const bust = e => e.k === "draw" && e.bust, saved = e => e.k === "draw" && e.saved, round = e => e.k === "round", give = e => e.k === "give";

export const SOUNDS = {
  bust: { make: kit => buzz(kit, { len: .35 }), when: has(bust), after: upTo(bust) },
  saved: { make: kit => chime(kit), when: has(saved), after: upTo(saved) },
  draw: { make: (kit, n) => cards(kit, n, { gap: DEAL / 1000 }), when: (was, is) => news(was, is).filter(e => e.k === "draw").length },
  round: { make: kit => coin(kit), when: has(round), after: (was, is) => upTo(round)(was, is) + 200 },
  give: { make: kit => card(kit, { at: .05 }), when: has(give), after: upTo(give) },
  shuffle: { make: kit => shuffle(kit), when: has(e => e.k === "shuffle") },
  stay: { make: kit => click(kit, { f: 440 }), when: has(e => e.k === "stay") },
};
