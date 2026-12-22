// Setúbal's computer player: the `ai` hook the search engine (src/ai/search.js) plays through.
// Positions are the game state's round (rows, queue, totals) with the deck and discard pile as counts
// of each kind of card: the search never sees the order of the deck, only what's left in it. They
// play through rules.js's own apply, run and drawn, so the two can't disagree.
//
// The next card is a chance node over every kind still in the deck, weighted by how many are left.
// Where the search stops, each player is worth their total, plus this round's cards if they still
// count, plus for those still in what one more card is worth to them on average (when that's more
// than nothing): so a pending hit is weighed by its risk of busting, and Freeze takes that away.
import { KINDS, MODS, SEVEN, BONUS, apply, run, drawn, targets, turnOf, points, banked, newGame } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("setubal");

const STAY = 0, HIT = 1, GIVE = 10;   // moves: stay, hit, or GIVE + the seat an action card goes to
const NAMES = { freeze: msg("Freeze"), flip3: msg("Flip Three"), second: msg("Second Chance") };

const counts = cards => { const c = new Array(KINDS.length).fill(0); for (const x of cards) c[KINDS.indexOf(x)]++; return c; };
const copyRow = r => ({ ...r, nums: r.nums.slice(), mods: r.mods.slice(), acts: r.acts.slice(), held: r.held.slice() });
const copy = p => ({ ...p, totals: p.totals.slice(), rows: p.rows.map(copyRow), todo: p.todo.slice(), deck: p.deck.slice(), discard: p.discard.slice() });

export function encode(g) {
  return { players: g.players, target: g.target, totals: g.totals.slice(), round: g.round, dealer: g.dealer,
    rows: g.rows.map(copyRow), todo: g.todo.slice(), choice: g.choice, turn: g.turn, phase: g.phase, sevened: g.sevened,
    deck: counts(g.deck), discard: counts(g.discard), counted: true, events: null, done: g.done, winners: g.winners.slice(), need: false };
}

export const turn = p => p.done ? -1 : turnOf(p);
export function result(p, me) {
  if (p.done) return p.winners.includes(me) ? 1 : -1;
  return p.players[me].out ? -1 : null;
}
export function moves(p) {
  if (p.done || p.need) return [];
  if (p.choice) return targets(p, p.choice.card, p.choice.seat).map(s => GIVE + s);
  return p.phase === "play" ? [HIT, STAY] : [];
}
const actionOf = m => m === HIT ? { type: "hit" } : m === STAY ? { type: "stay" } : { type: "give", to: m - GIVE };
export function play(p0, m) {
  const p = copy(p0);
  apply(p, turnOf(p), actionOf(m));
  p.need = run(p) === "card";
  return p;
}
// The deck to draw from: the discard pile once it has run out.
function pile(p) {
  let n = 0;
  for (const c of p.deck) n += c;
  if (n) return [p.deck, n];
  for (const c of p.discard) n += c;
  return [p.discard, n];
}
export function chance(p) {
  if (!p.need) return null;
  const [cards, n] = pile(p);
  if (!n) { const q = copy(p); q.todo.shift(); q.need = run(q) === "card"; return [[1, q]]; }
  const out = [];
  cards.forEach((c, i) => {
    if (!c) return;
    const q = copy(p);
    if (cards === p.discard) { q.deck = q.discard; q.discard = new Array(KINDS.length).fill(0); }
    q.deck[i]--;
    drawn(q, KINDS[i]);
    q.need = run(q) === "card";
    out.push([c / n, q]);
  });
  return out;
}

function fnv(s, h) {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function hash(p) {
  const s = JSON.stringify([p.totals, p.rows, p.todo, p.choice, p.turn, p.phase, p.need, p.deck, p.discard, p.round, p.sevened]);
  return [fnv(s, 0x811c9dc5), fnv(s, 0x01000193 ^ 0x9e3779b9)];
}

// What one more card is worth to seat q on average: what it adds, less the round's points times the
// chance of a number they already have (none with a Second Chance). Action cards count for little.
export function hitValue(p, q) {
  const r = p.rows[q], [cards, n] = pile(p);
  if (!n) return 0;
  const pts = points(r), x2 = r.mods.includes("x2");
  let sum = 0, v = 0;
  for (const x of r.nums) sum += x;
  cards.forEach((c, i) => {
    if (!c) return;
    const k = KINDS[i];
    let gain;
    if (typeof k === "number") gain = r.nums.includes(k) ? (r.second ? -2 : -pts) : (x2 ? 2 * k : k) + (r.nums.length === SEVEN - 1 ? BONUS : 0);
    else if (k === "x2") gain = x2 ? 0 : sum;
    else if (MODS.includes(k)) gain = Number(k.slice(1));
    else gain = k === "second" ? (r.second ? 0 : 3) : 1;
    v += c * gain;
  });
  return v / n;
}
// The chance that seat q's next card busts them.
export function bustRisk(p, q) {
  const r = p.rows[q], [cards, n] = pile(p);
  if (!n || r.second) return 0;
  let k = 0;
  for (const x of r.nums) k += cards[x];
  return k / n;
}
// A player's worth where the search stops: their total and this round's points if they still count,
// and for one still in, one more card's worth when it's worth taking.
export function worth(p, q) {
  const r = p.rows[q];
  if (r.state === "in") return p.totals[q] + points(r) + Math.max(0, hitValue(p, q));
  return p.totals[q] + (banked(r) ? points(r) : 0);
}

function staticEval(p, me) {
  const res = result(p, me);
  if (res !== null) return res;
  const mine = worth(p, me);
  let rival = -Infinity;
  p.rows.forEach((_, q) => { if (q !== me && !p.players[q].out) rival = Math.max(rival, worth(p, q)); });
  if (rival === -Infinity) return 0.9;
  // Points matter more as the end comes near.
  const scale = 12 + 0.35 * Math.max(0, p.target - Math.max(mine, rival));
  return 0.95 * tanh((mine - rival) / scale);
}
// The hand-written evaluation, averaged over the next card when one is about to be drawn.
export function evaluate(p, me) {
  const outcomes = chance(p);
  if (!outcomes) return staticEval(p, me);
  let v = 0;
  for (const [pr, q] of outcomes) v += pr * staticEval(q, me);
  return v;
}

export const FEATURES = "setubal-v1";
export const FEATURE_NAMES = ["me.total", "rival.total", "me.round", "rival.round", "me.in", "me.risk", "me.hit", "players", "toGo"];
export function features(p, me) {
  let rival = 0, rr = 0;
  p.rows.forEach((r, q) => { if (q !== me && !p.players[q].out && p.totals[q] >= rival) { rival = p.totals[q]; rr = banked(r) || r.state === "in" ? points(r) : 0; } });
  const r = p.rows[me], T = p.target;
  return Float32Array.from([p.totals[me] / T, rival / T, (banked(r) || r.state === "in" ? points(r) : 0) / 50, rr / 50,
    r.state === "in" ? 1 : 0, r.state === "in" ? bustRisk(p, me) : 0, r.state === "in" ? hitValue(p, me) / 10 : 0, p.rows.length / 8,
    Math.max(0, T - Math.max(p.totals[me], rival)) / T]);
}

export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, features, FEATURES, FEATURE_NAMES,
  action: m => actionOf(m),
  moveOf(a) {
    if (!a) return null;
    if (a.type === "hit") return HIT;
    if (a.type === "stay") return STAY;
    if (a.type === "give") return GIVE + Number(a.to);
    return null;
  },
  describe(m, p) {
    if (m === HIT) return tx("hit");
    if (m === STAY) return tx("stay");
    return tx("{card} to {name}", { card: NAMES[p.choice.card], name: p.players[m - GIVE].name });
  },
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players || 2 + Math.floor(rand() * 4);
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })), { target: 200 }, Math.floor(rand() * 1e9));
    },
  },
};
