// Ticket to Ribatejo's computer player: the `ai` hook the search engine (src/ai/search.js) plays
// through, and the ticket and route sense the hover preview's player (demo.js) shares.
//
// A position is a lean copy of the game as the player it searches for (`me`) sees it:
//   - Hands: mine as they are; everyone else's as the cards they took face up (still unspent) plus
//     their other cards guessed in proportion to the cards nobody has seen.
//   - The deck: a draw from it is a chance move over the unseen cards, by colour. Others' deck draws
//     take the likeliest colour, so the tree doesn't branch on them. A face-up card taken is replaced
//     by one nobody knows yet, which nobody can take within the search.
//   - Tickets: only mine. Others never draw tickets in the search; drawing my own is valued by hand
//     (worth it with no ticket left to finish and carriages to spare), since the search can't know
//     what comes up. Choosing which to keep is searched like any move.
// The value: route points, plus each of my tickets weighed by how likely it looks to be finished
// (the carriages still needed against those left, over routes not blocked), plus a little for each
// card in hand, against the best of the others.
import { CITIES, ROUTES, TICKETS, COLORS, CARDS, POINTS, PER_COLOR, LOCOS, LAST, FACEUP, newGame, turnOf, routeOpen, payOptions, joined, network, handSize } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { CARD } from "./art.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("ribatejo");

const N = CARDS.length, LOCO = N - 1, CI = Object.fromEntries(CARDS.map((c, i) => [c, i]));
const TOTAL = CARDS.map(c => c === "loco" ? LOCOS : PER_COLOR);
const ADJ = CITIES.map((_, i) => ROUTES.map((R, r) => R.a === i || R.b === i ? r : -1).filter(r => r >= 0));
const CARD_VALUE = 0.3, TICKET_DRAW = 6, RISK = 0.92;

// ---- Paths --------------------------------------------------------------------------------------
// Fewest carriages seat s still needs to join cities a and b: its own routes are free, open ones
// cost their length, others' are closed. {cost, path: [routes to claim]}; cost Infinity if cut off.
// `own(r)` gives a route's owner (-1 free); `open(r)` whether s could still take a free one.
export function cheapest(own, open, s, a, b) {
  const n = CITIES.length, d = new Array(n).fill(Infinity), via = new Array(n).fill(-1), done = new Array(n).fill(false);
  d[a] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0) break;
    if (u === b) break;
    done[u] = true;
    for (const r of ADJ[u]) {
      const R = ROUTES[r], o = own(r), w = o === s ? 0 : o === -1 && open(r) ? R.len : Infinity;
      const v = R.a === u ? R.b : R.a;
      if (d[u] + w < d[v]) { d[v] = d[u] + w; via[v] = r; }
    }
  }
  const path = [];
  if (d[b] < Infinity) for (let v = b; v !== a;) { const r = via[v]; if (own(r) !== s) path.push(r); v = ROUTES[r].a === v ? ROUTES[r].b : ROUTES[r].a; }
  return { cost: d[b], path };
}
// Whether a free route could still go to seat s (the other half of a double aside).
const twinOk = (own, s, players) => r => { const t = ROUTES[r].twin; return t < 0 || (own(t) !== s && (own(t) === -1 || players > 3)); };

// How much tickets are worth to their holder as things stand: each one's value times (2 × the chance
// it gets finished − 1). The chance weighs the turns the unfinished ones still need (a turn per route
// to claim, half a turn per card still to draw, over the union of their cheapest paths) against the
// turns the game likely has left (`turns`), and a ticket's own share of the work. Cut off, longer
// than the carriages left, or unfinished in the last round: lost.
export function ticketWorth(own, open, s, tickets, trains, last, cards = 0, turns = 20) {
  const paths = tickets.map(t => cheapest(own, open, s, TICKETS[t].a, TICKETS[t].b)), union = new Set();
  for (const x of paths) if (x.cost < Infinity && x.cost <= trains) for (const r of x.path) union.add(r);
  let need = 0;
  for (const r of union) need += ROUTES[r].len;
  const work = union.size + Math.max(0, need - cards) / 2, slack = turns - work;
  return tickets.reduce((sum, t, k) => {
    const c = paths[k].cost, v = TICKETS[t].value;
    if (c === 0) return sum + v;
    if (c === Infinity || c > trains || need > trains + 4 && c > trains / 2 || last) return sum - v;
    const own_ = paths[k].path.length + Math.max(0, c - cards) / 2;
    const p = 1 / (1 + Math.exp(-(Math.min(slack, turns - own_) + 1.5) / 2.5));
    // Every route still to claim may be taken first by someone else.
    return sum + v * (2 * p * RISK ** paths[k].path.length - 1);
  }, 0);
}
// About how many more turns each player gets: the game ends when the quickest is out of carriages,
// and a player lays about one and a half a turn on average. The callers leave out the ticket holder's
// own carriages, which their tickets' work already counts: laying a route mustn't look like a loss.
const turnsLeft = trains => Math.max(1, Math.min(30, (Math.min(...trains) - LAST) / 1.5));
const gameOwn = g => r => g.routes[r];
const gameOpen = (g, s) => { const ok = twinOk(gameOwn(g), s, g.players.filter(p => !p.out).length); return r => ok(r); };

// Which tickets of an offer seat s keeps: the set worth most, by ticketWorth, of at least `min`.
export function chooseTickets(g, s) {
  const p = g.players[s], offer = p.offer, min = Math.min(offer.length, g.phase === "setup" ? 2 : 1);
  const own = gameOwn(g), open = gameOpen(g, s);
  let best = null, bestV = -Infinity;
  for (let mask = 1; mask < 1 << offer.length; mask++) {
    const ids = offer.filter((_, k) => mask >> k & 1);
    if (ids.length < min) continue;
    const v = ticketWorth(own, open, s, [...p.tickets, ...ids], p.trains, false, handSize(p), turnsLeft(g.players.map((q, i) => q.out || i === s && g.players.length > 1 ? Infinity : q.trains))) + ids.length * 0.5;
    if (v > bestV) { bestV = v; best = ids; }
  }
  return best;
}
// The routes seat s's unfinished tickets want next, most wanted first (shared by several tickets,
// then shortest ticket first).
export function wanted(g, s) {
  const own = gameOwn(g), open = gameOpen(g, s), net = network(g, s), score = new Map();
  const todo = g.players[s].tickets.filter(t => !joined(g, s, t, net))
    .map(t => ({ t, ...cheapest(own, open, s, TICKETS[t].a, TICKETS[t].b) })).filter(x => x.cost < Infinity && x.cost <= g.players[s].trains)
    .sort((a, b) => a.cost - b.cost);
  todo.forEach((x, k) => { for (const r of x.path) score.set(r, (score.get(r) || 0) + 10 - k + ROUTES[r].len * .1); });
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r);
}

// What a computer seat off its turn does now: choose its starting tickets.
export function respond(g, seat) {
  if (g.phase !== "setup" || !g.players[seat].offer || turnOf(g) === seat) return null;
  return { t: "keep", ids: chooseTickets(g, seat) };
}

// ---- Positions ----------------------------------------------------------------------------------
const count = list => { const a = new Array(N).fill(0); for (const c of list) if (c) a[CI[c]]++; return a; };

export function encode(g, me = turnOf(g)) {
  const P = g.players.length, hands = g.players.map(p => CARDS.map(c => p.hand[c]));
  // Cards I can't account for: not in my hand, face up, spent (the discards), or known in a hand.
  const pool = TOTAL.slice(), face = count(g.faceup), disc = count(g.discard);
  for (let i = 0; i < N; i++) pool[i] -= hands[me][i] + face[i] + disc[i];
  g.players.forEach((p, s) => { if (s !== me) CARDS.forEach((c, i) => pool[i] -= Math.min(p.shown[c], p.hand[c])); });
  for (let i = 0; i < N; i++) pool[i] = Math.max(0, pool[i]);
  const guess = g.players.map((p, s) => {
    if (s === me) return hands[s].slice();
    const known = CARDS.map(c => Math.min(p.shown[c], p.hand[c])), unknown = hands[s].reduce((a, b) => a + b, 0) - known.reduce((a, b) => a + b, 0);
    const sum = pool.reduce((a, b) => a + b, 0) || 1, share = pool.map(x => unknown * x / sum), h = known.map((k, i) => k + Math.floor(share[i]));
    let left = unknown - share.reduce((a, x) => a + Math.floor(x), 0);
    for (const i of share.map((x, i) => i).sort((a, b) => (share[b] % 1) - (share[a] % 1))) if (left-- > 0) h[i]++;
    return h;
  });
  return {
    me, P, routes: g.routes.slice(), hands: guess, trains: g.players.map(p => p.trains), points: g.players.map(p => p.points),
    out: g.players.map(p => p.out), active: g.players.filter(p => !p.out).length,
    faceup: Array.from({ length: FACEUP }, (_, i) => g.faceup[i] ? CI[g.faceup[i]] : -1), pool, deck: g.deck.length + g.discard.length,
    tickets: g.players[me].tickets.slice(), offer: g.players[me].offer ? g.players[me].offer.slice() : null,
    min: g.phase === "setup" ? 2 : 1, setup: g.phase === "setup", tdeck: g.tdeck.length, drawn: 0,
    turn: turnOf(g), drew: g.drew, final: g.final, lastTurns: g.lastTurns, done: g.done, pending: false,
  };
}
export const viewAs = (p, me) => ({ ...p, me });
const copy = p => ({ ...p, routes: p.routes.slice(), hands: p.hands.map(h => h.slice()), trains: p.trains.slice(), points: p.points.slice(),
  faceup: p.faceup.slice(), pool: p.pool.slice(), tickets: p.tickets.slice() });

export const turn = p => p.done ? -1 : p.turn;

const posOwn = p => r => p.routes[r];
const posOpen = (p, s) => { const ok = twinOk(posOwn(p), s, p.active); return r => ok(r); };
function worth(p, s) {
  if (s !== p.me) return p.points[s] + CARD_VALUE * Math.min(p.trains[s], p.hands[s].reduce((a, b) => a + b, 0));
  const cards = p.hands[s].reduce((a, b) => a + b, 0);
  return p.points[s] + ticketWorth(posOwn(p), posOpen(p, s), s, p.tickets, p.trains[s], p.done || p.final >= 0 && p.lastTurns <= 1, cards,
    p.final >= 0 ? p.lastTurns / p.active : turnsLeft(p.trains.map((t, i) => p.out[i] || i === s ? Infinity : t)))
    + CARD_VALUE * Math.min(p.trains[s], cards) + p.drawn * TICKET_DRAW;
}
export function result(p, me) {
  if (!p.done) return null;
  const mine = worth(p, me);
  let other = -Infinity;
  for (let s = 0; s < p.P; s++) if (s !== me && !p.out[s]) other = Math.max(other, worth(p, s));
  return mine > other ? 1 : mine < other ? -1 : 0;
}
export function evaluate(p, me) {
  const mine = worth(p, me);
  let other = -Infinity;
  for (let s = 0; s < p.P; s++) if (s !== me && !p.out[s]) other = Math.max(other, worth(p, s));
  return 0.95 * tanh((mine - other) / 25);
}

// ---- Moves --------------------------------------------------------------------------------------
// 0–4 take that face-up card, 5 draw from the deck, 6 draw tickets, 7 pass, 100 + mask keep those
// tickets of the offer, 1000 + route × 16 + card claim that route paying in that colour.
const TAKE = 0, DECK = 5, TICKETS_MOVE = 6, PASS = 7, KEEP = 100, CLAIM = 1000;

// The colour seat s pays route r with in the search: fewest locomotives, then the most cards of it.
function payIn(p, s, r) {
  const R = ROUTES[r], h = p.hands[s];
  if (p.routes[r] !== -1 || p.trains[s] < R.len || !posOpen(p, s)(r)) return -1;
  let best = -1, bestLoco = Infinity, bestHave = -1;
  for (const c of R.color === "grey" ? COLORS : [R.color]) {
    const i = CI[c], own = Math.min(h[i], R.len), loco = R.len - own;
    if (!own || loco > h[LOCO]) continue;
    if (loco < bestLoco || (loco === bestLoco && h[i] > bestHave)) { best = i; bestLoco = loco; bestHave = h[i]; }
  }
  if (best < 0 && h[LOCO] >= R.len) best = LOCO;
  return best;
}

export function moves(p) {
  if (p.done || p.pending) return [];
  const s = p.turn, list = [];
  if (p.offer && s === p.me) {
    for (let mask = 1; mask < 1 << p.offer.length; mask++) {
      let n = 0; for (let k = mask; k; k >>= 1) n += k & 1;
      if (n >= Math.min(p.min, p.offer.length)) list.push(KEEP + mask);
    }
    return list;
  }
  // The routes my tickets still want, those I have the carriages for.
  const mine = s === p.me ? new Set(p.tickets.map(t => cheapest(posOwn(p), posOpen(p, s), s, TICKETS[t].a, TICKETS[t].b))
    .filter(x => x.cost <= p.trains[s]).flatMap(x => x.path)) : null;
  if (!p.drew) {
    // Claims: for me, routes my tickets want or worth points; for others, long ones and ones in my way.
    const want = s === p.me ? null : new Set(p.tickets.flatMap(t => cheapest(posOwn(p), posOpen(p, p.me), p.me, TICKETS[t].a, TICKETS[t].b).path));
    const late = p.trains[s] <= 6 || p.final >= 0;
    const pays = ROUTES.map((_, r) => payIn(p, s, r)), any = mine && [...mine].some(r => pays[r] >= 0);
    for (let r = 0; r < ROUTES.length; r++) {
      const c = pays[r];
      if (c < 0) continue;
      if (late || (mine ? mine.has(r) || !any && ROUTES[r].len >= 3 : ROUTES[r].len >= 3 || want.has(r))) list.push(CLAIM + r * 16 + c);
    }
    list.sort((a, b) => ROUTES[(b - CLAIM) >> 4].len - ROUTES[(a - CLAIM) >> 4].len);
  }
  // Face-up cards: for me, only locomotives and the colours my tickets' routes still need.
  const need = s === p.me && mine.size ? new Set([...mine].filter(r => p.routes[r] === -1)
    .flatMap(r => ROUTES[r].color === "grey" ? COLORS.map(c => CI[c]) : [CI[ROUTES[r].color]])) : null;
  const seen = new Set();
  p.faceup.forEach((c, i) => {
    if (c >= 0 && !seen.has(c) && !(c === LOCO && p.drew) && (!need || c === LOCO || need.has(c))) { seen.add(c); list.push(TAKE + i); }
  });
  if (p.deck > 0 && p.pool.some(x => x > 0)) list.push(DECK);
  if (!p.drew && s === p.me && p.tdeck > 0 && !p.setup && p.final < 0 && p.trains[s] >= 10
    && p.tickets.every(t => cheapest(posOwn(p), posOpen(p, s), s, TICKETS[t].a, TICKETS[t].b).cost === 0)) list.push(TICKETS_MOVE);
  if (!list.length) list.push(PASS);
  return list;
}

function endTurn(q) {
  q.drew = 0;
  if (q.final >= 0) { if (--q.lastTurns <= 0) { q.done = true; return q; } }
  else if (q.trains[q.turn] <= LAST) { q.final = q.turn; q.lastTurns = q.active; }
  do q.turn = (q.turn + 1) % q.P; while (q.out[q.turn]);
  return q;
}
// One card into the hand of the player on turn, then the turn goes on or ends.
function gain(q, i, ends) {
  q.hands[q.turn][i]++;
  q.drew++;
  return ends || q.drew >= 2 ? endTurn(q) : q;
}

export function play(p0, m) {
  const q = copy(p0), s = q.turn;
  if (m >= CLAIM) {
    const r = (m - CLAIM) >> 4, i = (m - CLAIM) & 15, R = ROUTES[r], h = q.hands[s];
    const own = i === LOCO ? 0 : Math.min(h[i], R.len);
    h[i] -= own; h[LOCO] -= R.len - own;
    q.routes[r] = s; q.trains[s] -= R.len; q.points[s] += POINTS[R.len];
    return endTurn(q);
  }
  if (m >= KEEP) {
    const ids = q.offer.filter((_, k) => (m - KEEP) >> k & 1);
    q.tickets.push(...ids); q.offer = null;
    if (q.setup) { q.setup = false; q.turn = q.out.indexOf(false); return q; }
    return endTurn(q);
  }
  if (m === TICKETS_MOVE) { q.drawn++; q.tdeck = Math.max(0, q.tdeck - 3); return endTurn(q); }
  if (m === PASS) return endTurn(q);
  if (m === DECK) {
    q.deck--;
    if (s === q.me) { q.pending = true; return q; }
    const i = q.pool.indexOf(Math.max(...q.pool));
    q.pool[i]--;
    return gain(q, i, false);
  }
  const c = q.faceup[m];
  q.faceup[m] = -1;
  return gain(q, c, c === LOCO);
}

// My draw from the deck: each colour by how many of it nobody has seen.
export function chance(p) {
  if (!p.pending) return null;
  const sum = p.pool.reduce((a, b) => a + b, 0), out = [];
  for (let i = 0; i < N; i++) if (p.pool[i]) {
    const q = copy(p);
    q.pending = false; q.pool[i]--;
    out.push([p.pool[i] / sum, gain(q, i, false)]);
  }
  return out;
}

export const order = (p, list) => list;

export function hash(p) {
  let a = 0x811c9dc5 ^ p.turn, b = Math.imul(0x9e3779b9 ^ (p.drew * 7 + (p.pending ? 3 : 0)), 0x5bd1e995);
  const mix = x => { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; };
  for (const o of p.routes) mix(o + 1);
  for (const h of p.hands) for (const x of h) mix(x);
  for (const c of p.faceup) mix(c + 1);
  mix(p.tickets.length); mix(p.offer ? p.offer.length : 0); mix(p.drawn); mix(p.lastTurns);
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

export function action(m, p) {
  if (m >= CLAIM) return { t: "claim", r: (m - CLAIM) >> 4, color: CARDS[(m - CLAIM) & 15] };
  if (m >= KEEP) return { t: "keep", ids: p.offer.filter((_, k) => (m - KEEP) >> k & 1) };
  if (m === TICKETS_MOVE) return { t: "tickets" };
  if (m === PASS) return { t: "pass" };
  return { t: "draw", i: m === DECK ? -1 : m };
}
export function moveOf(a, p) {
  if (!a) return null;
  if (a.t === "claim") return CI[a.color] === undefined ? null : CLAIM + a.r * 16 + CI[a.color];
  if (a.t === "keep") return p.offer ? KEEP + p.offer.reduce((m, t, k) => a.ids.includes(t) ? m | 1 << k : m, 0) : null;
  if (a.t === "tickets") return TICKETS_MOVE;
  if (a.t === "pass") return PASS;
  if (a.t === "draw") return a.i === -1 ? DECK : a.i;
  return null;
}
export function describe(m, p) {
  const a = action(m, p);
  if (a.t === "claim") { const R = ROUTES[a.r]; return `${tr(CITIES[R.a].name)}–${tr(CITIES[R.b].name)}`; }
  if (a.t === "keep") return tx("keep {n}", { n: a.ids.length });
  if (a.t === "draw") {
    const c = CARDS[p.faceup[a.i]];
    return a.i === -1 ? tx("deck") : !c ? tx("card") : c === "loco" ? tx("loco") : tr(CARD[c].name).toLowerCase();
  }
  return a.t === "tickets" ? tx("tickets") : tx("pass");
}

export const ai = {
  encode, viewAs, moves, play, chance, turn, result, hash, evaluate, order, respond, action, moveOf, describe,
  nets: [],
  training: {
    newGame(rand, players = 2 + Math.floor(rand() * 3)) {
      return newGame(Array.from({ length: players }, (_, i) => ({ name: "P" + i, color: "" })), { trains: 30 }, Math.floor(rand() * 1e9));
    },
  },
};
export { payOptions, routeOpen };
