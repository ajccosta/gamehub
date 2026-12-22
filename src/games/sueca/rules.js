// Sueca's rules, as pure functions over plain JSON.
//
// Four seats play in seat order; seats 0 and 2 are one team, 1 and 3 the other. A card is a number
// suit * 10 + rank, ranks running from the lowest (2) to the highest (A) as RANKS lists them. Each hand
// is dealt from a shuffle of the seed kept in the state, so every device deals the same cards; the
// dealer's last card is the trump, shown to all. A deal that leaves anyone under MIN_POINTS is thrown in
// and the same dealer deals again. Ten tricks, then the next dealer deals at once: the
// hand just played stays in `lastHand` for the view to show.

import { scope } from "../../i18n.js";

const { t } = scope("sueca");

export const SUITS = ["clubs", "diamonds", "hearts", "spades"];
export const RANKS = [
  { id: "2", points: 0 }, { id: "3", points: 0 }, { id: "4", points: 0 }, { id: "5", points: 0 },
  { id: "6", points: 0 }, { id: "Q", points: 2 }, { id: "J", points: 3 }, { id: "K", points: 4 },
  { id: "7", points: 10 }, { id: "A", points: 11 },
];
export const SEATS = 4, HAND = 10, TOTAL = 120;
export const MIN_POINTS = 12;   // a starting hand with fewer has the round dealt again
export const TARGETS = [1, 2, 4, 6];
// What a hand is worth to the team that took `pts` of the 120 points: the first entry it reaches.
export const HAND_GAMES = [{ min: 120, games: 4 }, { min: 91, games: 2 }, { min: 61, games: 1 }];

export const SETTINGS = [
  { key: "target", label: "Games to win", def: 4, options: () => TARGETS.map(v => [v, String(v)]), summary: v => t("first to {v} {v|game|games}", { v }) },
];

export const suitOf = c => Math.floor(c / 10);
export const rankOf = c => c % 10;
export const pointsOf = c => RANKS[rankOf(c)].points;
export const teamOf = seat => seat % 2;
export const nameOf = c => RANKS[rankOf(c)].id + "♣♦♥♠"[suitOf(c)];
export const gamesFor = pts => (HAND_GAMES.find(h => pts >= h.min) || { games: 0 }).games;
export const handPoints = hand => hand.reduce((sum, c) => sum + pointsOf(c), 0);
const clone = g => JSON.parse(JSON.stringify(g));

// A small seeded generator (mulberry32): returns [value in 0..1, next seed].
function rand(seed) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, (seed + 0x6d2b79f5) | 0];
}

// Ten cards each from a fresh deck shuffled with g.seed.
function shuffled(g) {
  const deck = Array.from({ length: 40 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const [r, next] = rand(g.seed);
    g.seed = next;
    const j = Math.floor(r * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return Array.from({ length: SEATS }, (_, s) => deck.slice(s * HAND, s * HAND + HAND));
}

// Deals a round, the dealer's last card face up as trump, again and again until every hand has
// MIN_POINTS. `redeals` keeps each deal thrown in, as its poorest hand ({seat, points}), for the view.
function deal(g) {
  g.redeals = [];
  for (;;) {
    g.hands = shuffled(g);
    const points = g.hands.map(handPoints), low = Math.min(...points);
    if (low >= MIN_POINTS) break;
    g.redeals.push({ seat: points.indexOf(low), points: low });
  }
  g.trump = g.hands[g.dealer][HAND - 1];
  for (const h of g.hands) h.sort((a, b) => a - b);
  g.leader = g.turn = (g.dealer + 1) % SEATS;
  g.trick = [];
  g.plays = [];
  g.taken = [0, 0];
  g.tricksWon = [0, 0];
}

export function newGame(players, settings = {}, now = 0) {
  // The hub fills empty seats with computer players; anything calling with fewer gets placeholders.
  const all = players.slice(0, SEATS).map(p => ({ ...p }));
  while (all.length < SEATS) all.push({ name: `Player ${all.length + 1}`, color: "#8a8f98" });
  const g = {
    players: all, target: TARGETS.includes(settings.target) ? settings.target : 4,
    seed: (Math.floor(now) ^ 0x5eca) | 0, dealer: 0, handNo: 1,
    games: [0, 0], last: null, lastHand: null, seq: 0, done: false, winner: -1,
  };
  deal(g);
  return g;
}

export const trumpSuit = g => suitOf(g.trump);
export const ledSuit = g => g.trick.length ? suitOf(g.trick[0].card) : -1;

// The cards `seat` may play now: any card, or one of the led suit if they have it.
export function legal(g, seat = g.turn) {
  const hand = g.hands[seat], led = ledSuit(g);
  const follow = hand.filter(c => suitOf(c) === led);
  return follow.length ? follow : hand.slice();
}

// Whether card a, played after b, beats it: higher in b's suit, or a trump on a card that isn't.
export function beats(a, b, trump) {
  if (suitOf(a) === suitOf(b)) return rankOf(a) > rankOf(b);
  return suitOf(a) === trump;
}
// The play ({seat, card}) winning a trick so far.
export function winning(trick, trump) {
  return trick.reduce((best, p) => beats(p.card, best.card, trump) ? p : best);
}

// Actions:
//   {type: "play", card}   play a card from your hand
export function act(g, seat, a, now) {
  if (g.done || seat !== g.turn || !a || a.type !== "play" || !legal(g, seat).includes(a.card)) return null;
  const s = clone(g);
  s.hands[seat] = s.hands[seat].filter(c => c !== a.card);
  s.trick.push({ seat, card: a.card });
  s.plays.push({ seat, card: a.card });
  s.seq++;
  s.last = { type: "play", seat, card: a.card };
  if (s.trick.length < SEATS) { s.turn = (seat + 1) % SEATS; return s; }
  const win = winning(s.trick, trumpSuit(s)).seat, pts = s.trick.reduce((t, p) => t + pointsOf(p.card), 0);
  s.taken[teamOf(win)] += pts;
  s.tricksWon[teamOf(win)]++;
  s.last.trick = { plays: s.trick, winner: win, points: pts };
  s.trick = [];
  s.leader = s.turn = win;
  if (s.hands.every(h => !h.length)) endHand(s);
  return s;
}

// Scores the hand: 61+ wins it (1 game, 2 from 91, 4 for all 120), 60 each is a draw.
function endHand(s) {
  const pts = s.taken, team = pts[0] > pts[1] ? 0 : pts[1] > pts[0] ? 1 : -1;
  const won = team < 0 ? 0 : gamesFor(pts[team]);
  if (team >= 0) s.games[team] += won;
  s.lastHand = { no: s.handNo, points: pts.slice(), team, games: won, trump: s.trump, dealer: s.dealer };
  s.last.handOver = true;
  if (team >= 0 && s.games[team] >= s.target) { s.done = true; s.winner = team; s.turn = -1; return; }
  s.handNo++;
  s.dealer = (s.dealer + 1) % SEATS;
  deal(s);
}

export function removePlayer(g, seat) {
  if (!g.players[seat] || g.players[seat].out) return null;
  const s = clone(g);
  s.players[seat].out = true;   // the computer plays their cards from now on (tick)
  return s;
}
