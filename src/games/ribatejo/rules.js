// Ticket to Ribatejo's rules: pure functions over plain JSON. The shuffles draw from a seed kept in
// the state, so every device deals the same cards.
//
// A turn is one of: draw two train cards (face up or from the deck; a face-up locomotive is the whole
// turn), claim a route by paying its length in cards of one colour (locomotives stand in for any),
// or draw three destination tickets and keep at least one. When someone is down to two carriages or
// fewer, everyone gets one last turn. Then tickets score their value if joined by your own routes and
// lose it if not, and the longest continuous line earns a bonus.
import { CITIES, ROUTES, TICKETS } from "./map.js";
import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("ribatejo");

export { CITIES, ROUTES, TICKETS };
export const COLORS = ["red", "orange", "yellow", "green", "blue", "purple", "black", "white"];
export const CARDS = [...COLORS, "loco"];
export const PER_COLOR = 12, LOCOS = 14, HAND = 4, FACEUP = 5, OFFER = 3, LAST = 2, LONGEST = 10;
export const POINTS = [0, 1, 2, 4, 7, 10, 15];   // by route length

export const SETTINGS = [
  { key: "trains", label: "Carriages each", def: 30, options: () => [[20, tx("20 (quick)")], [30, "30"], [40, tx("40 (long)")]], summary: v => tx("{n} carriages", { n: v }) },
];

const clone = g => JSON.parse(JSON.stringify(g));
const LONG_IDS = TICKETS.map((t, i) => t.long ? i : -1).filter(i => i >= 0);
const SHORT_IDS = TICKETS.map((t, i) => t.long ? -1 : i).filter(i => i >= 0);

// ---- Randomness ---------------------------------------------------------------------------------
export function rnd(g) {
  let t = g.seed = (g.seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(g, list) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd(g) * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

// ---- Setting up ---------------------------------------------------------------------------------
export function newGame(players, settings = {}, now = 1) {
  const trains = [20, 30, 40].includes(+settings.trains) ? +settings.trains : 30;
  const g = {
    seed: Math.floor(Math.abs(now || 0)) % 2147483647 + 1,
    trains,
    players: players.map(p => ({ name: p.name, color: p.color, hand: Object.fromEntries(CARDS.map(c => [c, 0])),
      shown: Object.fromEntries(CARDS.map(c => [c, 0])), tickets: [], offer: null, trains, points: 0, out: false })),
    deck: [], discard: [], faceup: [], tdeck: [], routes: ROUTES.map(() => -1),
    phase: "setup", turn: 0, drew: 0, turnNo: 0, final: -1, lastTurns: 0, log: [], last: null, done: false, end: null, winners: [],
  };
  g.deck = shuffle(g, [...COLORS.flatMap(c => Array(PER_COLOR).fill(c)), ...Array(LOCOS).fill("loco")]);
  g.tdeck = shuffle(g, SHORT_IDS.slice());
  const longs = shuffle(g, LONG_IDS.slice());
  for (const p of g.players) {
    for (let k = 0; k < HAND; k++) p.hand[g.deck.pop()]++;
    p.offer = [longs.pop(), g.tdeck.shift(), g.tdeck.shift()].filter(t => t !== undefined);
  }
  refill(g);
  return g;
}

// ---- Cards --------------------------------------------------------------------------------------
// The top of the deck, shuffling the discards back in when it runs out; null when there's none.
function drawCard(g) {
  if (!g.deck.length && g.discard.length) { g.deck = shuffle(g, g.discard); g.discard = []; }
  return g.deck.length ? g.deck.pop() : null;
}
// Fills the face-up row; three locomotives in it and it's swept away and dealt again.
function refill(g) {
  for (let tries = 0; tries < 4; tries++) {
    for (let i = 0; i < FACEUP; i++) if (!g.faceup[i]) g.faceup[i] = drawCard(g);
    if (g.faceup.filter(c => c === "loco").length < 3) return;
    const left = g.deck.length + g.discard.length;
    if (left < FACEUP) return;
    g.discard.push(...g.faceup.filter(Boolean));
    g.faceup = [];
  }
}
export const handSize = p => CARDS.reduce((a, c) => a + p.hand[c], 0);
const active = g => g.players.filter(p => !p.out).length;

// ---- Routes -------------------------------------------------------------------------------------
// Whether seat s may claim route r at all (cards aside): free, enough carriages, and for a double
// route not already holding the other half (and, with 2–3 players, the other half still open).
export function routeOpen(g, s, r) {
  const R = ROUTES[r];
  if (g.routes[r] !== -1 || g.players[s].trains < R.len) return false;
  if (R.twin >= 0 && g.routes[R.twin] !== -1 && (g.routes[R.twin] === s || active(g) <= 3)) return false;
  return true;
}
// How seat s would pay for route r in colour c ("loco": all locomotives): {c: n, loco: n}, or null.
export function payment(g, s, r, c) {
  const R = ROUTES[r], hand = g.players[s].hand;
  if (!CARDS.includes(c) || (R.color !== "grey" && c !== R.color && c !== "loco")) return null;
  const own = c === "loco" ? 0 : Math.min(hand[c], R.len), loco = R.len - own;
  if (hand.loco < loco || (c !== "loco" && own === 0 && hand.loco < R.len)) return null;
  return c === "loco" ? { loco } : { [c]: own, loco };
}
// The colours seat s could pay route r with: each gives the fewest locomotives for that colour.
export function payOptions(g, s, r) {
  if (!routeOpen(g, s, r)) return [];
  const R = ROUTES[r], list = R.color === "grey" ? COLORS : [R.color];
  const out = list.filter(c => g.players[s].hand[c] > 0 && payment(g, s, r, c));
  if (!out.length && payment(g, s, r, "loco")) out.push("loco");
  return out;
}

// Cities joined by seat s's own routes: a union-find root per city.
export function network(g, s) {
  const up = CITIES.map((_, i) => i), find = x => up[x] === x ? x : (up[x] = find(up[x]));
  g.routes.forEach((o, r) => { if (o === s) up[find(ROUTES[r].a)] = find(ROUTES[r].b); });
  return CITIES.map((_, i) => find(i));
}
export const joined = (g, s, t, net = network(g, s)) => net[TICKETS[t].a] === net[TICKETS[t].b];

// The longest continuous line of seat s's routes, in carriages (no route used twice).
export function longest(g, s) {
  const mine = g.routes.map((o, r) => o === s ? r : -1).filter(r => r >= 0);
  if (!mine.length) return 0;
  const used = new Set();
  let best = 0;
  const walk = (city, len) => {
    if (len > best) best = len;
    for (const r of mine) {
      if (used.has(r)) continue;
      const R = ROUTES[r];
      if (R.a !== city && R.b !== city) continue;
      used.add(r);
      walk(R.a === city ? R.b : R.a, len + R.len);
      used.delete(r);
    }
  };
  for (const c of new Set(mine.flatMap(r => [ROUTES[r].a, ROUTES[r].b]))) walk(c, 0);
  return best;
}

// ---- Turns --------------------------------------------------------------------------------------
export function turnOf(g) {
  if (g.done) return -1;
  if (g.phase === "setup") return g.players.findIndex(p => p.offer && !p.out);
  return g.turn;
}
// What the log says when a face-up card is taken.
const TOOK = {
  red: msg("{name} took a red card"), orange: msg("{name} took an orange card"), yellow: msg("{name} took a yellow card"),
  green: msg("{name} took a green card"), blue: msg("{name} took a blue card"), purple: msg("{name} took a purple card"),
  black: msg("{name} took a black card"), white: msg("{name} took a white card"), loco: msg("{name} took a locomotive"),
};
// `text` is a message in which {name} is the player.
const say = (g, s, text) => { g.log.push({ s, text: { ...text, v: { ...text.v, name: g.players[s].name } } }); if (g.log.length > 40) g.log.shift(); };

function nextTurn(g) {
  const s = g.turn, p = g.players[s];
  g.drew = 0;
  if (g.final >= 0) {
    if (--g.lastTurns <= 0) return finish(g);
  } else if (p.trains <= LAST) {
    g.final = s; g.lastTurns = active(g);
    say(g, s, msg("{name} is down to {n} {n|carriage|carriages}: everyone gets one last turn", { n: p.trains }));
  }
  if (active(g) < 2) return finish(g);
  do g.turn = (g.turn + 1) % g.players.length; while (g.players[g.turn].out);
  g.turnNo++;
  return g;
}

// Whether the player on turn can do anything at all (else they may pass).
export function stuck(g, s) {
  if (g.drew) return false;
  if (g.faceup.some(Boolean) || g.deck.length || g.discard.length || g.tdeck.length) return false;
  return !ROUTES.some((_, r) => payOptions(g, s, r).length);
}

export function act(g0, seat, a, now) {
  if (g0.done || !a || seat < 0 || seat >= g0.players.length || g0.players[seat].out) return null;
  const g = clone(g0), p = g.players[seat];
  if (a.t === "keep") {
    if (!p.offer) return null;
    const ids = Array.isArray(a.ids) ? [...new Set(a.ids)] : [];
    const min = Math.min(p.offer.length, g.phase === "setup" ? 2 : 1);
    if (ids.length < min || ids.some(t => !p.offer.includes(t))) return null;
    p.tickets.push(...ids);
    // Ordinary tickets go back under the pile; long ones leave the game.
    for (const t of p.offer) if (!ids.includes(t) && !TICKETS[t].long) g.tdeck.push(t);
    p.offer = null;
    say(g, seat, msg("{name} kept {n} {n|ticket|tickets}", { n: ids.length }));
    if (g.phase === "setup") {
      if (g.players.every(q => !q.offer || q.out)) { g.phase = "play"; g.turn = g.players.findIndex(q => !q.out); }
      return g;
    }
    return nextTurn(g);
  }
  if (g.phase !== "play" || seat !== g.turn || p.offer) return null;
  if (a.t === "draw") {
    let card;
    if (a.i === -1) {
      card = drawCard(g);
      if (!card) return null;
      say(g, seat, msg("{name} drew from the deck"));
    } else {
      card = g.faceup[a.i];
      if (!Number.isInteger(a.i) || !card || (card === "loco" && g.drew)) return null;
      g.faceup[a.i] = null;
      p.shown[card]++;
      say(g, seat, TOOK[card]);
      refill(g);
    }
    p.hand[card]++;
    g.drew++;
    g.last = null;
    const more = g.faceup.some(c => c && c !== "loco") || g.deck.length || g.discard.length;
    if (g.drew >= 2 || (a.i !== -1 && card === "loco") || !more) return nextTurn(g);
    return g;
  }
  if (g.drew) return null;
  if (a.t === "claim") {
    const r = a.r, pay = Number.isInteger(r) && r >= 0 && r < ROUTES.length && routeOpen(g, seat, r) && payment(g, seat, r, a.color);
    if (!pay) return null;
    for (const [c, n] of Object.entries(pay)) {
      p.hand[c] -= n; p.shown[c] = Math.max(0, p.shown[c] - n);
      for (let k = 0; k < n; k++) g.discard.push(c);
    }
    const R = ROUTES[r];
    g.routes[r] = seat; p.trains -= R.len; p.points += POINTS[R.len];
    g.last = { s: seat, r };
    say(g, seat, msg("{name} claimed {a}–{b} (+{n})", { a: CITIES[R.a].name, b: CITIES[R.b].name, n: POINTS[R.len] }));
    if (!g.faceup.some(Boolean)) refill(g);
    return nextTurn(g);
  }
  if (a.t === "tickets") {
    if (!g.tdeck.length) return null;
    p.offer = g.tdeck.splice(0, OFFER);
    g.last = null;
    say(g, seat, msg("{name} drew {n} {n|ticket|tickets}", { n: p.offer.length }));
    return g;
  }
  if (a.t === "pass") {
    if (!stuck(g, seat)) return null;
    say(g, seat, msg("{name} passed"));
    return nextTurn(g);
  }
  return null;
}

// ---- The end ------------------------------------------------------------------------------------
// Final scores: routes, each ticket made or missed, the longest line. Winners: the most points, then
// the most tickets made, then the longest line.
function finish(g) {
  const lines = g.players.map((_, s) => longest(g, s)), top = Math.max(...g.players.map((p, s) => p.out ? 0 : lines[s]));
  g.end = g.players.map((p, s) => {
    const net = network(g, s), tickets = p.tickets.map(t => ({ t, ok: joined(g, s, t, net) }));
    const made = tickets.reduce((a, x) => a + (x.ok ? TICKETS[x.t].value : -TICKETS[x.t].value), 0);
    const bonus = !p.out && top > 0 && lines[s] === top ? LONGEST : 0;
    return { routes: p.points, tickets, made, line: lines[s], bonus, total: p.points + made + bonus };
  });
  const rank = s => [g.end[s].total, g.end[s].tickets.filter(x => x.ok).length, g.end[s].line];
  const live = g.players.map((_, s) => s).filter(s => !g.players[s].out);
  const better = (a, b) => { const x = rank(a), y = rank(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
  const best = live.reduce((a, b) => better(a, b) >= 0 ? a : b, live[0]);
  g.winners = live.filter(s => better(s, best) === 0);
  g.done = true; g.phase = "done";
  return g;
}
export const total = (g, s) => g.end ? g.end[s].total : g.players[s].points;

// Who still has a last turn, the one on turn first.
function lastRound(g) {
  const n = g.players.length, from = g.players.map((_, i) => (g.turn + i) % n).filter(s => !g.players[s].out);
  return from.slice(0, g.lastTurns);
}

export function removePlayer(g0, seat) {
  if (g0.done || g0.players[seat].out) return g0;
  const g = clone(g0), p = g.players[seat];
  // In the last round, one last turn fewer if theirs was still to come.
  if (g.final >= 0 && g.turn !== seat && lastRound(g).includes(seat)) g.lastTurns--;
  p.out = true;
  if (p.offer) { for (const t of p.offer) if (!TICKETS[t].long) g.tdeck.push(t); p.offer = null; }
  for (const c of CARDS) { for (let k = 0; k < p.hand[c]; k++) g.discard.push(c); p.hand[c] = 0; }
  say(g, seat, msg("{name} left the game"));
  if (active(g) < 2) return finish(g);
  if (g.phase === "setup") {
    if (g.players.every(q => !q.offer || q.out)) { g.phase = "play"; g.turn = g.players.findIndex(q => !q.out); }
  } else if (g.turn === seat) {
    g.drew = 0;
    if (g.final >= 0 && --g.lastTurns <= 0) return finish(g);
    do g.turn = (g.turn + 1) % g.players.length; while (g.players[g.turn].out);
  }
  return g;
}
