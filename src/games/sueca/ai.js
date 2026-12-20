// Sueca's computer player: the `ai` hook the hub's search plays through (see games/index.js).
//
// The others' hands are hidden, so a position is only what the player on turn can see (encode): their
// own hand, the trick so far, every card played this hand and the trump. The search looks one card
// ahead: each card it may play is scored by `gain` below, a hand-written judgement of what that card
// is worth to the team in points, and the position after it is settled at that value (result). So
// the levels differ only in how much randomness they add, and Hard and Strongest always play the
// same card in the same position: nothing here is random.
//
// What `gain` weighs:
//   - a card that wins the trick for us gains its points, less the chance an opponent still to play
//     beats it (a higher card of the suit unseen, or a void and a trump);
//   - a trick the opponents take loses its points, so with nothing to win we play our cheapest card,
//     and with the partner surely winning we load it with points (carregar);
//   - trumps are worth keeping: spending one costs a little, more for a high one;
//   - leads: a sure winner (an Ace, or a 7 whose Ace is gone) early, else low cards of short suits,
//     the suit the partner led or signalled (a point card thrown away when they couldn't follow)
//     first, and trumps only with plenty of them.
import { legal as legalIn, suitOf, rankOf, pointsOf, teamOf, winning, nameOf, SEATS } from "./rules.js";

export function encode(g) {
  const me = g.done ? -1 : g.turn;
  return {
    me, hand: me >= 0 ? g.hands[me].slice() : [], trick: g.trick, plays: g.plays, trump: g.trump,
    dealer: g.dealer, done: g.done, winner: g.winner, after: null,
  };
}

const legalOf = pos => legalIn({ hands: { [pos.me]: pos.hand }, trick: pos.trick }, pos.me);

// What the player in `pos` knows: the cards still unseen, and which seats showed a void in a suit.
function knowledge(pos) {
  const seen = new Set([...pos.hand, ...pos.plays.map(p => p.card)]);
  const unseen = [];
  for (let c = 0; c < 40; c++) if (!seen.has(c)) unseen.push(c);
  const voids = Array.from({ length: SEATS }, () => [false, false, false, false]);
  for (let i = 0; i < pos.plays.length; i += SEATS) {
    const trick = pos.plays.slice(i, i + SEATS), led = suitOf(trick[0].card);
    for (const p of trick.slice(1)) if (suitOf(p.card) !== led) voids[p.seat][led] = true;
  }
  // The trump card turned up stays in the dealer's hand until played.
  const trumpHeld = !seen.has(pos.trump) ? pos.dealer : -1;
  return { unseen, voids, trumpHeld };
}

// The suit the partner asked for: the last point card they threw away on another suit, else the
// first suit they led this hand.
function partnerSuit(pos) {
  const partner = (pos.me + 2) % SEATS, trump = suitOf(pos.trump);
  let led = -1, signal = -1;
  for (let i = 0; i < pos.plays.length; i++) {
    const p = pos.plays[i], first = pos.plays[i - i % SEATS];
    if (p.seat !== partner) continue;
    if (p === first && led < 0 && suitOf(p.card) !== trump) led = suitOf(p.card);
    if (p !== first && suitOf(p.card) !== suitOf(first.card) && suitOf(p.card) !== trump && pointsOf(p.card) >= 10) signal = suitOf(p.card);
  }
  return signal >= 0 ? signal : led;
}

// The chance (0–1, roughly) that an opponent still to play in this trick takes `card`, now winning it.
function risk(pos, k, card, after) {
  const trump = suitOf(pos.trump), led = pos.trick.length ? suitOf(pos.trick[0].card) : suitOf(card);
  const opps = after.filter(s => teamOf(s) !== teamOf(pos.me));
  if (!opps.length) return 0;
  const higher = k.unseen.some(c => suitOf(c) === suitOf(card) && rankOf(c) > rankOf(card));
  const trumpsOut = k.unseen.some(c => suitOf(c) === trump);
  // How likely an opponent is out of the led suit, from how many of its ten cards are accounted for.
  const ledLeft = k.unseen.filter(c => suitOf(c) === led).length;
  let r = 0;
  for (const o of opps) {
    const isVoid = k.voids[o][led] || ledLeft === 0, mayVoid = isVoid ? 1 : Math.min(1, ((10 - ledLeft) / 10) ** 2 * 1.5);
    const noTrumps = k.voids[o][trump] && k.trumpHeld !== o;
    if (suitOf(card) === trump) {
      if (higher && !noTrumps) r = Math.max(r, led === trump ? .8 : mayVoid * .8);
    } else {
      if (higher && !isVoid) r = Math.max(r, .8);
      if (trumpsOut && !noTrumps) r = Math.max(r, mayVoid * .9);
    }
  }
  return r;
}

// What playing `card` is worth to the player's team, in card points.
export function gain(pos, card, k = knowledge(pos)) {
  const me = pos.me, trump = suitOf(pos.trump), partner = (me + 2) % SEATS;
  const trick = [...pos.trick, { seat: me, card }];
  const after = Array.from({ length: SEATS - trick.length }, (_, i) => (me + 1 + i) % SEATS);
  const points = trick.reduce((t, p) => t + pointsOf(p.card), 0);
  const win = winning(trick, trump);
  let v;
  if (teamOf(win.seat) === teamOf(me)) {
    const r = risk(pos, k, win.card, after);
    v = points * (1 - 2 * r);
    if (!pos.trick.length && r < .3) v += 2;               // a sure lead draws the others' points too
  } else {
    // The opponents have it, unless the partner, still to play, takes it back.
    v = -points * (after.includes(partner) ? .5 : 1);
  }
  if (suitOf(card) === trump) v -= 1.5 + rankOf(card) * .4;
  if (!pos.trick.length) {
    const inSuit = pos.hand.filter(c => suitOf(c) === suitOf(card)).length;
    if (suitOf(card) === trump) v += inSuit >= 4 ? 3 : -1;
    else {
      v += (4 - inSuit) * .3;
      if (suitOf(card) === partnerSuit(pos)) v += 1.5;
      if ([1, 3].some(d => k.voids[(me + d) % SEATS][suitOf(card)])) v -= 2;
    }
  }
  return v - rankOf(card) * .01;   // the lower of two cards that do the same
}

// The card the computer plays in game g for the seat on turn.
export function choose(g) {
  const pos = encode(g), k = knowledge(pos);
  return legalOf(pos).map(c => [gain(pos, c, k), c]).sort((a, b) => b[0] - a[0])[0][1];
}

function hashStr(s) {
  let h = 0x811c9dc5, c = 0;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 16777619); c = Math.imul(c + s.charCodeAt(i), 31) | 0; }
  return [h | 0, c];
}

export const ai = {
  encode,
  moves: pos => pos.after || pos.me < 0 ? [] : legalOf(pos),
  // The value is kept above 0 for the player's team (0.1–0.9): the search nudges values by ply, and
  // one that crossed 0 would flip.
  play: (pos, card) => ({ ...pos, after: { seat: pos.me, card, value: .5 + .4 * Math.tanh(gain(pos, card) / 25) } }),
  turn: pos => pos.after ? -1 : pos.me,
  // One card ahead is as far as this player sees: the position after it is settled at its value.
  result(pos, me) {
    if (pos.after) return teamOf(pos.after.seat) === teamOf(me) ? pos.after.value : -pos.after.value;
    if (pos.done) return teamOf(pos.winner) === teamOf(me) ? 1 : -1;
    return null;
  },
  hash: pos => hashStr(`${pos.me}|${pos.hand}|${pos.plays.map(p => p.card)}|${pos.after ? pos.after.card : ""}`),
  evaluate: () => 0,
  action: card => ({ type: "play", card }),
  moveOf: (a, pos) => a && a.type === "play" && legalOf(pos).includes(a.card) ? a.card : null,
  describe: card => nameOf(card),
};
