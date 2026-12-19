// Ticket to Ribatejo's automatic player for the hover preview (and the tests): no search, just
// ticket sense. Keep the best tickets, claim what the tickets want when the cards are there, else
// draw the colours those routes need; with every ticket done, take more or lay long routes.
import { ROUTES, COLORS, turnOf, payOptions, stuck } from "./rules.js";
import { chooseTickets, wanted } from "./ai.js";

// The best colour to pay route r with: the one leaving most locomotives in hand.
const bestPay = (g, s, r) => payOptions(g, s, r).sort((a, b) => (g.players[s].hand[b] - g.players[s].hand[a]))[0];

export function demo(g, rand) {
  if (g.done) return null;
  const s = turnOf(g), p = g.players[s];
  if (p.offer) return { seat: s, action: { t: "keep", ids: chooseTickets(g, s) } };
  const want = wanted(g, s);
  if (!g.drew) {
    // A wanted route we can pay for now.
    for (const r of want) { const c = bestPay(g, s, r); if (c) return { seat: s, action: { t: "claim", r, color: c } }; }
    // Nothing left to join: more tickets while there are carriages for them, else long routes.
    if (!want.length) {
      if (p.trains > 15 && g.tdeck.length && rand() < .7) return { seat: s, action: { t: "tickets" } };
      const long = ROUTES.map((R, r) => r).filter(r => ROUTES[r].len >= Math.min(3, p.trains) && payOptions(g, s, r).length)
        .sort((a, b) => ROUTES[b].len - ROUTES[a].len);
      if (long.length) return { seat: s, action: { t: "claim", r: long[0], color: bestPay(g, s, long[0]) } };
    }
  }
  // Draw: a face-up card a wanted route needs, now and then a locomotive, else the deck.
  const need = new Set(want.slice(0, 3).map(r => ROUTES[r].color).flatMap(c => c === "grey" ? COLORS : [c]));
  const pick = g.faceup.findIndex(c => c && c !== "loco" && need.has(c));
  if (pick >= 0) return { seat: s, action: { t: "draw", i: pick } };
  const loco = g.faceup.indexOf("loco");
  if (loco >= 0 && !g.drew && rand() < .4) return { seat: s, action: { t: "draw", i: loco } };
  if (g.deck.length || g.discard.length) return { seat: s, action: { t: "draw", i: -1 } };
  const any = g.faceup.findIndex(c => c && (c !== "loco" || !g.drew));
  if (any >= 0) return { seat: s, action: { t: "draw", i: any } };
  // No cards anywhere: lay any route we can, or pass.
  if (!g.drew) {
    const r = ROUTES.findIndex((_, r) => payOptions(g, s, r).length);
    if (r >= 0) return { seat: s, action: { t: "claim", r, color: bestPay(g, s, r) } };
    if (stuck(g, s)) return { seat: s, action: { t: "pass" } };
    if (g.tdeck.length) return { seat: s, action: { t: "tickets" } };
  }
  return { seat: s, action: { t: "pass" } };
}
