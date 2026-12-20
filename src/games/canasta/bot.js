// Canasta's computer player, also the home screen's automatic one. It plays a step at a time (draw or
// take, meld, discard) and uses nothing random, so every device works out the same move.
//   Taking: it takes the pile whenever it legally can, except that it won't spend a wild card on a
//   small pile.
//   Melding: naturals onto the team's melds and new natural melds of three; wild cards onto melds of
//   five or more, toward a canasta; a pair with a wild when it holds wilds to spare. It keeps two
//   cards in hand until the team has a canasta, then goes out as soon as it can.
//   Discarding: a black 3 first (it blocks the pile), never a wild card while it has another, never a
//   rank the other team has melded while the pile is open to them, and singles before pairs.
import {
  act, rank, isWild, isNatural, isBlack3, points, top, blocked, meldOf, melded, frozenFor, needs,
  hasCanasta, MAX_WILD, CANASTA,
} from "./rules.js";

const SMALL_PILE = 5;   // the fewest cards worth a wild from the hand
const sum = cs => cs.reduce((s, c) => s + points(c), 0);
const minus = (cards, out) => { const rest = [...cards]; for (const c of out) rest.splice(rest.indexOf(c), 1); return rest; };
const byRank = cards => {
  const m = new Map();
  for (const c of cards) if (isNatural(c)) m.set(rank(c), [...(m.get(rank(c)) || []), c]);
  return m;
};
const wildsOf = cards => cards.filter(isWild).sort((a, b) => points(a) - points(b) || a - b);

// Melds from `cards` worth at least `need` points, for a team's first meld, or null. Natural melds
// first, then pairs with a wild, then wilds on top.
export function initialMelds(cards, need, skip = -1) {
  if (need <= 0) return [];
  const groups = [...byRank(cards)].filter(([r]) => r !== skip).sort((a, b) => sum(b[1]) - sum(a[1]));
  const wilds = wildsOf(cards).reverse();   // jokers first: the fewest cards to reach the minimum
  const melds = groups.filter(([, cs]) => cs.length >= 3).map(([r, cs]) => ({ rank: r, cards: [...cs] }));
  let pts = melds.reduce((s, m) => s + sum(m.cards), 0);
  for (const [r, cs] of groups) if (pts < need && cs.length === 2 && wilds.length) {
    const w = wilds.shift();
    melds.push({ rank: r, cards: [...cs, w] });
    pts += sum(cs) + points(w);
  }
  for (const m of melds) while (pts < need && wilds.length && m.cards.filter(isWild).length < MAX_WILD) {
    const w = wilds.shift();
    m.cards.push(w);
    pts += points(w);
  }
  return pts >= need ? melds : null;
}

// A legal way for p to take the pile, or null. `any`: whatever works, even a wild on a small pile.
export function botTake(g, p, any = false) {
  if (g.phase !== "draw" || blocked(g)) return null;
  const up = top(g), r = rank(up), t = g.team[p], hand = g.hands[p];
  const nats = hand.filter(c => isNatural(c) && rank(c) === r), wilds = wildsOf(hand);
  const frozen = frozenFor(g, t), old = meldOf(g, t, r);
  const ways = [];
  if (old && !frozen) ways.push([]);
  if (nats.length >= 2) ways.push(nats);
  if (!frozen && nats.length === 1 && wilds.length && (any || g.pile.length >= SMALL_PILE || !g.stock.length)) ways.push([nats[0], wilds[0]]);
  for (const w of ways) {
    let melds = [];
    if (!melded(g, t)) {
      melds = initialMelds(minus(hand, w), needs(g, t) - points(up) - sum(w), r);
      if (!melds) continue;
    }
    const a = { t: "take", with: w, melds };
    if (act(g, p, a)) return a;
  }
  return null;
}

// What p melds now, as a meld action's list, or null for nothing.
export function botMelds(g, p) {
  const t = g.team[p], hand = g.hands[p];
  const ok = melds => melds && melds.length && act(g, p, { t: "meld", melds }) ? melds : null;
  if (!melded(g, t)) return ok(initialMelds(hand, needs(g, t)));
  // plan: rank -> cards to add (to the team's meld, or a new one); steps in the order to drop them in
  // when the hand must keep two cards.
  const plan = new Map(), steps = [];
  const add = (r, cs, kind) => { plan.set(r, [...(plan.get(r) || []), ...cs]); steps.push({ r, cs, kind }); };
  const size = r => (meldOf(g, t, r) || { cards: [] }).cards.length + (plan.get(r) || []).length;
  const wildIn = r => [...(meldOf(g, t, r) || { cards: [] }).cards, ...(plan.get(r) || [])].filter(isWild).length;
  for (const [r, cs] of byRank(hand)) if (meldOf(g, t, r) || cs.length >= 3) add(r, cs, "natural");
  const wilds = wildsOf(hand);
  const growing = [...new Set([...g.melds[t].map(m => m.rank), ...plan.keys()])].sort((a, b) => size(b) - size(a));
  for (const r of growing) while (wilds.length && size(r) >= 5 && size(r) < CANASTA && wildIn(r) < MAX_WILD) add(r, [wilds.shift()], "wild");
  if (wilds.length >= 2) for (const [r, cs] of byRank(hand)) if (wilds.length >= 2 && cs.length === 2 && !plan.has(r) && !meldOf(g, t, r)) add(r, [...cs, wilds.shift()], "pair");
  const used = () => [...plan.values()].flat();
  const canasta = () => hasCanasta(g, t) || [...plan.keys()].some(r => size(r) >= CANASTA);
  let left = minus(hand, used());
  if (canasta()) {
    // Going out: leftover wilds onto any meld with room, black 3s as a meld of their own.
    for (const w of left.filter(isWild)) {
      const r = growing.find(r => wildIn(r) < MAX_WILD);
      if (r !== undefined && left.length > 1) { add(r, [w], "wild"); left = minus(hand, used()); }
    }
    const b3 = left.filter(isBlack3);
    if (b3.length >= 3 && left.length - b3.length <= 1) add(3, b3, "out");
  }
  left = minus(hand, used());
  if (left.length < 2 && !canasta()) {
    // Keep two cards: drop wilds first, then the smallest groups.
    const order = [...steps].sort((a, b) => (a.kind === "wild" ? 0 : 1) - (b.kind === "wild" ? 0 : 1) || a.cs.length - b.cs.length);
    for (const s of order) {
      if (minus(hand, used()).length >= 2) break;
      const rest = minus(plan.get(s.r), s.cs);
      if (rest.length) plan.set(s.r, rest); else plan.delete(s.r);
    }
  }
  const melds = [...plan].map(([r, cards]) => ({ rank: r, cards }));
  return ok(melds) || ok(melds.filter(m => meldOf(g, t, m.rank)));
}

// The card p throws away.
export function botDiscard(g, p) {
  const t = g.team[p], o = 1 - t, hand = g.hands[p];
  const allWild = hand.every(isWild);
  const counts = new Map();
  for (const c of hand) counts.set(rank(c), (counts.get(rank(c)) || 0) + 1);
  const worth = c => {
    if (isWild(c)) return allWild ? -points(c) : -1000;
    if (isBlack3(c)) return 60 + 3 * g.pile.length;
    const r = rank(c);
    let w = -40 * (counts.get(r) - 1) - points(c) / 5;
    if (meldOf(g, o, r) && !frozenFor(g, o)) w -= 300;
    if (!frozenFor(g, o)) w -= 2 * g.pile.length;
    if (meldOf(g, t, r)) w -= 100;
    w += 8 * g.pile.filter(x => rank(x) === r).length;
    return w;
  };
  let best = hand[0], bw = -Infinity;
  for (const c of hand) { const w = worth(c); if (w > bw || (w === bw && c < best)) { best = c; bw = w; } }
  return best;
}

// p's next step: one action.
export function botStep(g, p) {
  if (g.phase === "draw") return botTake(g, p) || { t: "draw" };
  if (g.phase !== "play") return null;
  const melds = botMelds(g, p);
  if (melds) return { t: "meld", melds };
  return { t: "discard", card: botDiscard(g, p) };
}
