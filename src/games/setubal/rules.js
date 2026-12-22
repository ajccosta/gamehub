// Setúbal (sete, seven): a Flip 7-style push-your-luck card game. Pure rules, no DOM. Imported by the
// view, the demo, the computer player (ai.js, which plays through the same apply, run and drawn on
// its own positions) and test/setubal*.test.mjs.
//
// Each round every player is dealt a card, then in turn takes another ("hit") or stays. A number they
// already have busts them: nothing for the round. Seven different numbers ends the round at once with
// a bonus. Modifiers add to the round's points; action cards are given to a player still in: Freeze
// makes them stay, Flip Three makes them take three cards, Second Chance saves them from one bust.
//
// The round is a queue of tasks (g.todo) worked through by run(): a card to draw for a seat, an
// action card to hand out, whose turn comes next. run() stops when it needs a decision (a hit or
// stay, who gets an action card) or a card. The real game draws one at random (settle); the computer
// player's search averages over every card still in the deck instead (ai.js chance).
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("setubal");

// Every kind of card: the numbers 0–12 (n copies of n, one 0), the modifiers, the actions.
export const MODS = ["+2", "+4", "+6", "+8", "+10", "x2"];
export const ACTIONS = ["freeze", "flip3", "second"];
export const KINDS = [...Array(13).keys(), ...MODS, ...ACTIONS];
export const COPIES = KINDS.map(k => typeof k === "number" ? Math.max(1, k) : MODS.includes(k) ? 1 : 3);
export const kindIndex = c => typeof c === "number" ? c : 13 + (MODS.includes(c) ? MODS.indexOf(c) : MODS.length + ACTIONS.indexOf(c));
export const fullDeck = () => KINDS.flatMap((k, i) => Array(COPIES[i]).fill(k));
export const SEVEN = 7, BONUS = 15;

export const SETTINGS = [
  { key: "target", label: "Play to", def: 200, options: () => [100, 150, 200, 300].map(v => [v, tx("{v} points", { v })]),
    summary: v => v === 200 ? "" : tx("to {v}", { v }) },
];

export const clone = o => JSON.parse(JSON.stringify(o));

// Randomness comes from a seed kept in the state, stirred with the host's clock on each draw, so the
// rules stay pure and every device that replays an action draws the same card.
function rand32(s) {
  s = (s + 0x6D2B79F5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, (t ^ (t >>> 14)) >>> 0];
}
const stir = (seed, now) => (seed ^ (Math.floor(now || 0) % 4294967296)) | 0;

// A player's cards this round and where they stand: "in", "stay", "frozen", "bust", "seven" (flipped
// seven) or "out" (left the game). `held`: action cards drawn during a Flip Three, handed out after it.
const newRow = out => ({ nums: [], mods: [], acts: [], held: [], second: 0, dup: null, state: out ? "out" : "in" });

// A row's points: the numbers (doubled by x2), the + modifiers, and the bonus for seven numbers.
export function points(row) {
  if (row.state === "bust" || row.state === "out") return 0;
  let n = 0, plus = 0;
  for (const x of row.nums) n += x;
  for (const m of row.mods) if (m !== "x2") plus += Number(m.slice(1));
  return (row.mods.includes("x2") ? 2 * n : n) + plus + (row.nums.length >= SEVEN ? BONUS : 0);
}
export const banked = row => row.state !== "in" && row.state !== "bust" && row.state !== "out";

const ev = (g, e) => { if (g.events) g.events.push(e); };
// Cards leaving the table. The real game keeps them in a list; the computer's positions count them.
function toDiscard(g, cards) {
  if (g.counted) for (const c of cards) g.discard[kindIndex(c)]++;
  else g.discard.push(...cards);
}

// The next seat after `from` still in the round, or -1 (from itself if it is the only one).
export function nextIn(g, from) {
  const P = g.rows.length;
  for (let k = 1; k <= P; k++) { const s = (from + k) % P; if (g.rows[s].state === "in") return s; }
  return -1;
}

// Who an action card may go to: Freeze and Flip Three to anyone still in (the one who drew it too),
// a spare Second Chance to someone else still in without one.
export function targets(g, card, seat) {
  const out = [];
  g.rows.forEach((r, s) => {
    if (r.state !== "in") return;
    if (card === "second" && (s === seat || r.second)) return;
    out.push(s);
  });
  return out;
}

function startRound(g) {
  g.rows = g.players.map(p => newRow(p.out));
  g.phase = "deal";
  g.turn = -1;
  g.choice = null;
  g.sevened = false;
  g.todo = [];
  const P = g.players.length;
  for (let k = 1; k <= P; k++) { const s = (g.dealer + k) % P; if (!g.players[s].out) g.todo.push({ t: "draw", seat: s, src: "deal" }); }
}

// Scores the round, then starts the next one, or ends the game: at the end of a round where someone
// has reached the target, the highest total wins (a tie at the top plays another round).
function endRound(g) {
  const gains = g.rows.map(points);
  g.totals = g.totals.map((t, s) => t + gains[s]);
  for (const r of g.rows) toDiscard(g, [...r.nums, ...r.mods, ...r.acts, ...r.held, ...(r.second ? ["second"] : []), ...(r.dup !== null ? [r.dup] : [])]);
  if (!g.counted) g.lastRound = { round: g.round, rows: g.rows, gains };
  ev(g, { k: "round", round: g.round, gains });
  const alive = g.players.map((p, s) => s).filter(s => !g.players[s].out);
  const top = Math.max(...alive.map(s => g.totals[s])), best = alive.filter(s => g.totals[s] === top);
  if (alive.length <= 1 || (top >= g.target && best.length === 1)) {
    g.done = true; g.winners = alive.length ? best : []; g.turn = -1; g.todo = []; g.phase = "over";
    return;
  }
  g.round++;
  do g.dealer = (g.dealer + 1) % g.players.length; while (g.players[g.dealer].out);
  startRound(g);
}

// Offers an action card drawn by `seat`: nobody to take it, it's discarded; one, it goes there;
// more, `seat` chooses (g.choice).
function offer(g, seat, card) {
  const to = g.players[seat].out ? [] : targets(g, card, seat);
  if (!to.length) { toDiscard(g, [card]); ev(g, { k: "lost", seat, card }); return; }
  if (to.length === 1) { give(g, seat, to[0], card); return; }
  g.choice = { seat, card };
}

export function give(g, from, to, card) {
  const r = g.rows[to];
  g.choice = null;
  ev(g, { k: "give", seat: from, to, card });
  if (card === "second") { r.second = 1; return; }
  r.acts.push(card);
  if (card === "freeze") { r.state = "frozen"; return; }
  // Flip Three: three cards one by one (stopping if they bust or flip seven), then the action cards
  // that came up among them.
  g.todo.unshift({ t: "draw", seat: to, src: "flip" }, { t: "draw", seat: to, src: "flip" }, { t: "draw", seat: to, src: "flip" }, { t: "held", seat: to });
}

// Works through the queue until it needs a decision (returns null) or a card (returns "card").
export function run(g) {
  for (;;) {
    if (g.done || g.choice) return null;
    const t = g.todo[0];
    if (!t) {
      if (g.sevened || nextIn(g, 0) < 0) { endRound(g); continue; }
      if (g.phase === "deal") { g.phase = "play"; g.turn = nextIn(g, g.dealer); }
      return null;
    }
    if (t.t === "draw") {
      if (g.rows[t.seat].state === "in") return "card";
      g.todo.shift();
    } else if (t.t === "act") {
      g.todo.shift();
      offer(g, t.seat, t.card);
    } else if (t.t === "held") {
      g.todo.shift();
      const r = g.rows[t.seat], held = r.held;
      r.held = [];
      if (r.state === "in") g.todo.unshift(...held.map(card => ({ t: "act", seat: t.seat, card })));
      else toDiscard(g, held);
    } else if (t.t === "next") {
      g.todo.shift();
      g.turn = nextIn(g, t.seat);
    }
  }
}

// The card the draw at the front of the queue turned up.
export function drawn(g, card) {
  const t = g.todo.shift(), seat = t.seat, r = g.rows[seat];
  if (typeof card === "number") {
    if (r.nums.includes(card)) {
      if (r.second) { r.second = 0; toDiscard(g, [card, "second"]); ev(g, { k: "draw", seat, card, saved: true }); }
      else { r.state = "bust"; r.dup = card; ev(g, { k: "draw", seat, card, bust: true }); }
      return;
    }
    r.nums.push(card);
    ev(g, { k: "draw", seat, card });
    if (r.nums.length >= SEVEN) { r.state = "seven"; g.sevened = true; g.todo = []; }
    return;
  }
  ev(g, { k: "draw", seat, card });
  if (MODS.includes(card)) { r.mods.push(card); return; }
  if (card === "second" && !r.second) { r.second = 1; return; }
  if (t.src === "flip" && card !== "second") { r.held.push(card); return; }
  g.todo.unshift({ t: "act", seat, card });
}

// A random card from the deck, the discard pile shuffled back in when it runs out; null if every card
// is on the table.
function takeCard(g, now) {
  if (!g.deck.length) {
    if (!g.discard.length) return null;
    g.deck = g.discard; g.discard = [];
    ev(g, { k: "shuffle" });
  }
  let r;
  [g.seed, r] = rand32(stir(g.seed, now));
  const i = Math.floor(r / 4294967296 * g.deck.length), card = g.deck[i];
  g.deck[i] = g.deck[g.deck.length - 1]; g.deck.pop();
  return card;
}
function settle(g, now) {
  while (run(g) === "card") {
    const card = takeCard(g, now);
    if (card === null) g.todo.shift(); else drawn(g, card);
  }
}

export function newGame(players, settings, now = 0) {
  const st = readSettings(SETTINGS, settings || {});
  const [seed, r] = rand32(stir(0x5e7e, now));
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color, out: false })),
    target: st.target,
    totals: players.map(() => 0),
    round: 1, dealer: r % players.length,
    rows: [], todo: [], choice: null, turn: -1, phase: "deal", sevened: false,
    deck: fullDeck(), discard: [],
    lastRound: null, events: [],
    seed, seq: 0, done: false, winners: [],
  };
  startRound(g);
  settle(g, now);
  return g;
}

// Whose decision it is: the player handing out an action card, else the player on turn.
export const turnOf = g => g.done ? -1 : g.choice ? g.choice.seat : g.phase === "play" ? g.turn : -1;

// Applies a decision to g in place (no cards drawn yet): true, or false to refuse it.
export function apply(g, seat, a) {
  if (!a || g.done || seat !== turnOf(g)) return false;
  if (g.choice) {
    const to = Number(a.to);
    if (a.type !== "give" || !targets(g, g.choice.card, seat).includes(to)) return false;
    give(g, seat, to, g.choice.card);
    return true;
  }
  if (a.type === "hit") { g.todo = [{ t: "draw", seat, src: "hit" }, { t: "next", seat }]; return true; }
  if (a.type === "stay") {
    g.rows[seat].state = "stay";
    ev(g, { k: "stay", seat });
    g.todo = [{ t: "next", seat }];
    return true;
  }
  return false;
}

export function act(g, seat, a, now = 0) {
  const next = clone(g);
  next.events = [];
  if (!apply(next, seat, a)) return null;
  settle(next, now);
  next.seq = g.seq + 1;
  return next;
}

// A player who leaves is out: their cards score nothing, an action card they were handing out is
// discarded, and the last one left wins.
export function removePlayer(g, seat, now = 0) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  g = clone(g);
  g.events = [];
  g.players[seat].out = true;
  g.rows[seat].state = "out";
  if (g.choice && g.choice.seat === seat) { toDiscard(g, [g.choice.card]); g.choice = null; }
  if (g.phase === "play" && g.turn === seat && !g.todo.length) g.todo = [{ t: "next", seat }];
  if (g.players.filter(p => !p.out).length <= 1) {
    g.done = true; g.phase = "over"; g.turn = -1; g.todo = []; g.choice = null;
    g.winners = g.players.map((p, s) => s).filter(s => !g.players[s].out);
  } else settle(g, now);
  g.seq++;
  return g;
}
