// The home screen's automatic player, without searching: hit while one more card is worth it on
// average (with a little daring, so rows grow and some bust), Freeze the strongest rival still in,
// Flip Three onto the rival likeliest to bust, a spare Second Chance to the one furthest behind.
import { targets, turnOf } from "./rules.js";
import { encode, hitValue, bustRisk, worth } from "./ai.js";

export function demo(g, rand) {
  if (g.done) return null;
  const seat = turnOf(g);
  if (seat < 0) return null;
  const p = encode(g);
  if (g.choice) {
    const card = g.choice.card, to = targets(g, card, seat), rivals = to.filter(s => s !== seat);
    const pool = rivals.length ? rivals : to;
    const score = card === "freeze" ? s => worth(p, s) + 3 * rand() : card === "flip3" ? s => bustRisk(p, s) + .05 * rand() : s => 3 * rand() - g.totals[s];
    const best = pool.map(s => [score(s), s]).sort((a, b) => b[0] - a[0])[0][1];
    return { seat, action: { type: "give", to: best } };
  }
  return { seat, action: { type: hitValue(p, seat) + 2 * rand() - 0.5 > 0 ? "hit" : "stay" } };
}
