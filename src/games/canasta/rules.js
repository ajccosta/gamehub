// Canasta's rules (the classic game), as pure functions over plain JSON.
//
// Cards are numbers: two 52-card decks, card = deck * 52 + suit * 13 + rank - 1 (suits ♣ ♦ ♥ ♠, ranks
// A = 1 … K = 13), and the four jokers 104–107. Players sit round the table in g.order, the teams
// alternating; with two players each is a team of one. Seats past the people's are computers, which
// the host plays through tick, a step at a time. Everything random comes from the seed in the state.
import { botStep, botTake } from "./bot.js";
import { scope } from "../../i18n.js";

const { t } = scope("canasta");

export const JOKER = 104, DECK = 108;
export const rank = c => c >= JOKER ? 0 : c % 13 + 1;      // 0 for a joker
export const suit = c => c >= JOKER ? -1 : Math.floor(c % 52 / 13);
export const isWild = c => c >= JOKER || rank(c) === 2;
export const isRed3 = c => rank(c) === 3 && (suit(c) === 1 || suit(c) === 2);
export const isBlack3 = c => rank(c) === 3 && !isRed3(c);
export const isNatural = c => !isWild(c) && rank(c) !== 3;
export const points = c => c >= JOKER ? 50 : [0, 20, 20, 5, 5, 5, 5, 5, 10, 10, 10, 10, 10, 10][rank(c)];
export const RANK_NAMES = ["Joker", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
// The order cards sort in, in a hand and on the table: 3s, 4 … K, A, then the wild cards.
export const sortKey = c => c >= JOKER ? 99 : rank(c) === 2 ? 98 : rank(c) === 1 ? 14 : rank(c);

export const NATURAL_BONUS = 500, MIXED_BONUS = 300, OUT_BONUS = 100, CONCEALED_BONUS = 200;
export const MAX_WILD = 3, CANASTA = 7;
const STEP_MS = 900;          // a computer's pause between steps
const NEXT_HAND_MS = 30000;   // the scores stay up this long unless someone deals on

export const TARGETS = [1500, 3000, 5000];
export const SETTINGS = [
  { key: "table", label: "Table", def: 4, options: () => [[4, t("Four, in partnerships")], [2, t("Two, head to head")]],
    summary: (v, n) => v === 2 && n <= 2 ? t("head to head") : t("partnerships") },
  { key: "target", label: "Game to", def: 5000, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("to {v}", { v: String(v) }) },
  { key: "pair", label: "Two people", def: 0, options: () => [[0, t("Against each other")], [1, t("As partners")]],
    summary: (v, n, st) => n === 2 && st.table !== 2 && v ? t("people as partners") : "", hidden: st => st.table === 2 },
];

// The smallest initial meld for a team with this score.
export const minimum = score => score < 0 ? 15 : score < 1500 ? 50 : score < 3000 ? 90 : 120;

const clone = g => JSON.parse(JSON.stringify(g));
// mulberry32 over the state's seed: the next number in 0..1, and the seed moved on.
function random(g) {
  let t = (g.seed = (g.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const teamOf = (g, p) => g.team[p];
export const mates = (g, t) => g.order.filter(p => g.team[p] === t);
export const meldOf = (g, t, r) => g.melds[t].find(m => m.rank === r);
export const isCanasta = m => m.cards.length >= CANASTA;
export const isNaturalCanasta = m => isCanasta(m) && !m.cards.some(isWild);
export const hasCanasta = (g, t) => g.melds[t].some(isCanasta);
export const melded = (g, t) => g.melds[t].length > 0;
export const top = g => g.pile[g.pile.length - 1];
// Frozen for this team: a wild card in the pile freezes it for everyone, and it stays frozen for a
// team until its first meld. Frozen, it's taken only with a natural pair of the top card's rank.
export const frozenFor = (g, t) => g.frozen || !melded(g, t);
// The top card can't be taken at all: a black 3 or a wild card.
export const blocked = g => !g.pile.length || isBlack3(top(g)) || isWild(top(g));
export const needs = (g, t) => minimum(g.scores[t]);

export function newGame(players, settings, now) {
  const people = players.slice(0, 4).map(p => ({ name: p.name, color: p.color }));
  const n = people.length > 2 || settings.table !== 2 ? 4 : 2;
  const all = [...people];
  for (let i = all.length; i < n; i++) all.push({ name: `Computer ${i - people.length + 1}`, color: ["#8a8f98", "#a7887a", "#7f9a8a"][i - people.length], computer: true });
  // Round the table the teams alternate. Two people who want to be partners sit across.
  const order = n === 4 && people.length === 2 && settings.pair ? [0, 2, 1, 3] : all.map((_, i) => i);
  const team = [];
  order.forEach((p, k) => { team[p] = k % 2; });
  const g = {
    players: all, n, order, team,
    target: TARGETS.includes(settings.target) ? settings.target : 5000,
    seed: (now * 2654435761) | 0,
    scores: [0, 0], hands: [], deal: 0, dealer: n - 1,
    history: [], at: now, done: false, winners: [],
  };
  deal(g);
  return g;
}

// A fresh hand: shuffle, deal 11 each (15 head to head), lay down red 3s, turn the upcard.
function deal(g) {
  const deck = Array.from({ length: DECK }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(random(g) * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  g.stock = deck;
  g.hands = g.players.map(() => []);
  g.melds = [[], []];
  g.red3 = [[], []];
  g.pile = [];
  g.frozen = false;
  g.meldedBy = g.players.map(() => false);   // for going out concealed
  g.deal++;
  g.dealer = g.order[(g.order.indexOf(g.dealer) + 1) % g.n];
  const each = g.n === 2 ? 15 : 11;
  for (let k = 0; k < each; k++) for (const p of g.order) g.hands[p].push(g.stock.pop());
  for (const p of g.order) { replaceRed3s(g, p); sortHand(g, p); }
  // The upcard: a red 3 or a wild card is covered by another, and a wild one freezes the pile.
  for (;;) {
    const c = g.stock.pop();
    g.pile.push(c);
    if (isWild(c)) g.frozen = true;
    if (!isWild(c) && !isRed3(c)) break;
  }
  g.turn = g.order[(g.order.indexOf(g.dealer) + 1) % g.n];
  g.phase = "draw";
  g.last = { t: "deal", p: g.dealer };
  g.drew = [];
  g.hand = null;
}

const sortHand = (g, p) => g.hands[p].sort((a, b) => sortKey(a) - sortKey(b) || suit(a) - suit(b) || a - b);

// Red 3s go face up in front of the team and are replaced from the stock. False if the stock ran out.
function replaceRed3s(g, p) {
  for (;;) {
    const i = g.hands[p].findIndex(isRed3);
    if (i < 0) return true;
    g.red3[g.team[p]].push(g.hands[p].splice(i, 1)[0]);
    if (!g.stock.length) return false;
    g.hands[p].push(g.stock.pop());
  }
}

// Takes `cards` (a list) out of player p's hand, or returns false if they aren't all there.
function takeFrom(hand, cards) {
  if (new Set(cards).size !== cards.length) return false;
  for (const c of cards) { const i = hand.indexOf(c); if (i < 0) return false; hand.splice(i, 1); }
  return true;
}

// Whether `cards` make a legal meld of rank r (on their own, or added to `old`). Black 3s meld only
// when going out, three or four of them with no wild card; `out` says whether this is that turn.
export function validMeld(r, cards, old = [], out = false) {
  const all = [...old, ...cards];
  if (r === 3) return out && !old.length && all.length >= 3 && all.every(isBlack3);
  if (r < 1 || r === 2 || r > 13) return false;
  const wild = all.filter(isWild).length;
  return all.every(c => isWild(c) || rank(c) === r) && all.length >= 3 && all.length - wild >= 2 && wild <= MAX_WILD;
}

// Lays player p's melds ([{rank, cards}], each new or added to the team's meld of that rank) onto
// g, from cards already out of the hand. `extra` is points to count toward the initial meld (the
// pile's top card with what goes down with it), `extraMeld` the rank they go to and `extraSize` how many
// cards that meld will have. Returns an error string, or "" when it went down.
function layMelds(g, p, melds, after, extra = 0, extraMeld = null, extraSize = 0) {
  const t = g.team[p], first = !melded(g, t);
  const ranks = new Set();
  let pts = extra;
  const willHaveCanasta = () => hasCanasta(g, t) || extraSize >= CANASTA || melds.some(m => ((meldOf(g, t, m.rank) || { cards: [] }).cards.length + m.cards.length) >= CANASTA);
  const out = after === 0 || (after === 1 && willHaveCanasta());
  for (const m of melds) {
    if (!m || !Array.isArray(m.cards) || !m.cards.length || ranks.has(m.rank)) return "bad meld";
    ranks.add(m.rank);
    const old = meldOf(g, t, m.rank);
    if (first && old) return "bad meld";
    if (!validMeld(m.rank, m.cards, old ? old.cards : [], out)) return "bad meld";
    pts += m.cards.reduce((s, c) => s + points(c), 0);
  }
  if (extraMeld && ranks.has(extraMeld)) return "bad meld";
  if (first && pts < needs(g, t)) return "short";
  // A player may not be left with no card, or one card to throw, unless the team can go out.
  if (after < 2 && !willHaveCanasta()) return "no canasta";
  for (const m of melds) {
    const old = meldOf(g, t, m.rank);
    if (old) old.cards.push(...m.cards);
    else g.melds[t].push({ rank: m.rank, cards: [...m.cards] });
  }
  g.melds[t].sort((a, b) => sortKey(a.cards.find(c => !isWild(c)) ?? 0) - sortKey(b.cards.find(c => !isWild(c)) ?? 0));
  if (melds.length) g.meldedBy[p] = true;
  return "";
}

// Turn order and the end of a turn.
function nextTurn(g) {
  g.turn = g.order[(g.order.indexOf(g.turn) + 1) % g.n];
  g.phase = "draw";
  g.drew = [];
  // With the stock gone, a player who can't take the pile ends the hand.
  if (!g.stock.length && !canTake(g, g.turn)) endHand(g, -1);
}

// Whether player p could take the pile now (the computer's search finds a way, initial meld and all).
export const canTake = (g, p) => !!botTake(g, p, true);

// The hand is over: score it, then the next hand or the end of the game. `out` is who went out (-1
// for nobody: the stock ran out).
function endHand(g, out) {
  const concealed = out >= 0 && g.concealed;
  const lines = [0, 1].map(t => {
    const melds = g.melds[t], made = melds.length > 0;
    const natural = melds.filter(isNaturalCanasta).length, mixed = melds.filter(m => isCanasta(m) && !isNaturalCanasta(m)).length;
    const r3 = g.red3[t].length, r3pts = (r3 === 4 ? 800 : r3 * 100) * (made ? 1 : -1);
    const cards = melds.reduce((s, m) => s + m.cards.reduce((a, c) => a + points(c), 0), 0);
    const hand = mates(g, t).reduce((s, p) => s + g.hands[p].reduce((a, c) => a + points(c), 0), 0);
    const going = out >= 0 && g.team[out] === t ? (concealed ? CONCEALED_BONUS : OUT_BONUS) : 0;
    const total = cards - hand + natural * NATURAL_BONUS + mixed * MIXED_BONUS + r3pts + going;
    return { cards, hand, natural, mixed, red3: r3pts, out: going, total };
  });
  lines.forEach((l, t) => { g.scores[t] += l.total; });
  g.hand = { out, concealed, lines, scores: [...g.scores] };
  g.history.push(lines.map(l => l.total));
  g.phase = "scored";
  g.turn = -1;
  const best = Math.max(...g.scores);
  if (best >= g.target) {
    g.done = true;
    g.winners = g.scores[0] === g.scores[1] ? [0, 1] : [g.scores.indexOf(best)];
  }
}

// Actions:
//   {t: "draw"}                                 take two from the stock (with none left: end the hand)
//   {t: "take", with: [card], melds: [{rank, cards}]}
//     take the pile: its top card goes down with `with` from the hand (a natural pair; one natural and
//     a wild when the pile isn't frozen; nothing to add it to the team's meld of that rank), and the
//     rest of the pile into the hand. `melds` are more from the hand, for the initial meld.
//   {t: "meld", melds: [{rank, cards}]}         lay melds down or add to the team's
//   {t: "discard", card}                        ends the turn
//   {t: "next"}                                 anyone: deal the next hand once the scores are seen
export function act(g0, p, a, now = 0) {
  if (!a || g0.done) return null;
  if (a.t === "next") {
    if (g0.phase !== "scored" || g0.players[p] == null) return null;
    const g = clone(g0);
    deal(g);
    g.at = now;
    return g;
  }
  if (p !== g0.turn) return null;
  const g = clone(g0), t = g.team[p], hand = g.hands[p];
  g.at = now;
  if (a.t === "draw") {
    if (g.phase !== "draw") return null;
    if (!g.stock.length) { endHand(g, -1); return g; }
    const before = hand.length;
    g.drew = [];
    for (let k = 0; k < 2 && g.stock.length; k++) {
      const c = g.stock.pop();
      hand.push(c);
      if (!replaceRed3s(g, p)) { endHand(g, -1); return g; }
    }
    g.drew = hand.slice(before);
    g.concealed = !g.meldedBy[p];
    sortHand(g, p);
    g.phase = "play";
    g.last = { t: "draw", p };
    return g;
  }
  if (a.t === "take") {
    if (g.phase !== "draw" || blocked(g) || !Array.isArray(a.with)) return null;
    const up = top(g), r = rank(up), melds = Array.isArray(a.melds) ? a.melds : [];
    const used = [...a.with, ...melds.flatMap(m => (m && Array.isArray(m.cards)) ? m.cards : [])];
    if (!takeFrom(hand, used)) return null;
    const naturals = a.with.filter(c => isNatural(c) && rank(c) === r).length;
    const old = meldOf(g, t, r);
    if (old) {
      // Onto the team's meld: when the pile isn't frozen, the top card alone will do.
      if (a.with.length ? frozenFor(g, t) && naturals < 2 : frozenFor(g, t)) return null;
    } else if (frozenFor(g, t) ? naturals < 2 : naturals < 1 || a.with.length < 2) return null;
    if (a.with.length && !validMeld(r, [up, ...a.with], old ? old.cards : [])) return null;
    // A red 3 in the pile goes face up, and isn't replaced.
    const under = g.pile.slice(0, -1), rest = under.filter(c => !isRed3(c)), red = under.filter(isRed3);
    const err = layMelds(g, p, melds, hand.length + rest.length, old ? 0 : points(up) + a.with.reduce((s, c) => s + points(c), 0), r, (old ? old.cards.length : 0) + 1 + a.with.length);
    if (err) return null;
    if (old) old.cards.push(up, ...a.with);
    else { g.melds[t].push({ rank: r, cards: [up, ...a.with] }); g.melds[t].sort((x, y) => sortKey(x.cards.find(isNatural)) - sortKey(y.cards.find(isNatural))); }
    g.meldedBy[p] = true;
    g.concealed = false;
    hand.push(...rest);
    g.red3[t].push(...red);
    g.drew = rest;
    g.pile = [];
    g.frozen = false;
    sortHand(g, p);
    g.phase = "play";
    g.last = { t: "take", p, card: up, n: under.length + 1 };
    if (!hand.length) endHand(g, p);
    return g;
  }
  if (a.t === "meld") {
    if (g.phase !== "play" || !Array.isArray(a.melds) || !a.melds.length) return null;
    const used = a.melds.flatMap(m => (m && Array.isArray(m.cards)) ? m.cards : []);
    // Going out concealed: every meld new and of this turn, the whole hand at once.
    const allNew = a.melds.every(m => m && !meldOf(g, t, m.rank));
    if (!takeFrom(hand, used)) return null;
    const err = layMelds(g, p, a.melds, hand.length);
    if (err) return null;
    if (!allNew) g.concealed = false;
    g.last = { t: "meld", p, n: used.length };
    if (!hand.length) endHand(g, p);
    return g;
  }
  if (a.t === "discard") {
    if (g.phase !== "play") return null;
    const i = hand.indexOf(a.card);
    if (i < 0) return null;
    // Going out by discarding needs a canasta (with the stock gone, the hand just ends).
    if (hand.length === 1 && !hasCanasta(g, t) && g.stock.length) return null;
    hand.splice(i, 1);
    g.pile.push(a.card);
    if (isWild(a.card)) g.frozen = true;
    g.last = { t: "discard", p, card: a.card };
    if (!hand.length) { if (hasCanasta(g, t)) { g.concealed = g.concealed && g.meldedBy[p]; endHand(g, p); } else endHand(g, -1); }
    else nextTurn(g);
    return g;
  }
  return null;
}

// The host's clock: computers play a step at a time, and the scores move on by themselves.
export function tick(g, now) {
  if (g.done) return null;
  if (g.phase === "scored") return now - g.at >= NEXT_HAND_MS ? act(g, g.order[0], { t: "next" }, now) : null;
  if (!g.players[g.turn].computer || now - g.at < STEP_MS) return null;
  const a = botStep(g, g.turn);
  return a ? act(g, g.turn, a, now) : null;
}

// Someone left: a computer plays their seat from here on.
export function removePlayer(g0, p) {
  const g = clone(g0);
  if (g.players[p]) Object.assign(g.players[p], { out: true, computer: true });
  return g;
}

export const turnOf = g => g.done || g.phase === "scored" ? -1 : g.turn;
