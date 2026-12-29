// Hive: pure rules, no DOM. Imported by the view, the demo and test/hive.test.mjs.
//
// There is no board: the pieces are the board. Each turn a player places a piece from their hand
// touching only their own colour, or moves one of their pieces as its bug moves. The hive must stay
// in one piece, and pieces slide on the ground only through gaps wide enough for them. Whoever
// surrounds the other's Queen Bee on all six sides wins; both at once is a draw.
//
// Cells are axial hex coordinates (q, r), keyed "q,r". g.board maps a key to its stack, bottom to
// top, of pieces [seat, bug, n] (n tells copies of a bug apart, so the view can follow a piece).

import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("hive");

// Every bug: how many each player has, and where one can go from `from` on board `b` (the board
// with the moving piece lifted off). `exp` bugs come from expansions and are settings, off by default.
// A new bug is one entry here plus its picture in art.js.
export const BUGS = {
  queen: { name: msg("Queen Bee"), count: 1, moves: (b, from) => slides(b, from) },
  beetle: { name: msg("Beetle"), count: 2, moves: (b, from) => climbs(b, from) },
  hopper: { name: msg("Grasshopper"), count: 3, moves: (b, from) => jumps(b, from) },
  spider: { name: msg("Spider"), count: 2, moves: (b, from) => walk(b, from, 3) },
  ant: { name: msg("Soldier Ant"), count: 3, moves: (b, from) => walk(b, from, Infinity) },
  mosquito: { name: msg("Mosquito"), count: 1, exp: true, moves: (b, from, g) => mimic(b, from, g),
    hint: "Moves like any bug it touches; on top of the hive, like a beetle." },
  ladybug: { name: msg("Ladybug"), count: 1, exp: true, moves: (b, from) => ladybug(b, from),
    hint: "Two steps over the top of the hive, then one down." },
};
export const QUEEN_BY = 4;           // a player's Queen Bee must be down by their fourth turn

export const SETTINGS = Object.entries(BUGS).filter(([, d]) => d.exp).map(([k, d]) => ({
  key: k, label: d.name.k, hint: d.hint, group: "Expansions", def: 0,
  options: () => [[0, tx("Off")], [1, tx("On")]],
  summary: v => v ? tx("with the {name}", { name: d.name }) : "",
}));
export const bugsIn = g => Object.keys(BUGS).filter(k => !BUGS[k].exp || g.settings[k]);

// ---- The hex grid -------------------------------------------------------------------------------
export const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
export const key = (q, r) => q + "," + r;
export const parse = k => k.split(",").map(Number);
export const around = k => { const [q, r] = parse(k); return DIRS.map(([dq, dr]) => key(q + dq, r + dr)); };
const height = (b, k) => b[k] ? b[k].length : 0;
export const top = (b, k) => b[k] ? b[k][b[k].length - 1] : null;

export const clone = o => JSON.parse(JSON.stringify(o));

// The board with the top piece of `from` lifted off.
function lift(board, from) {
  const b = { ...board };
  b[from] = b[from].slice(0, -1);
  if (!b[from].length) delete b[from];
  return b;
}
// One Hive: taking the only piece off a cell must not split the hive in two.
function pinned(board, from) {
  if (board[from].length > 1) return false;
  const b = lift(board, from), keys = Object.keys(b);
  if (!keys.length) return false;
  const seen = new Set([keys[0]]), todo = [keys[0]];
  while (todo.length) for (const n of around(todo.pop())) if (b[n] && !seen.has(n)) { seen.add(n); todo.push(n); }
  return seen.size !== keys.length;
}

// ---- How bugs move ------------------------------------------------------------------------------
// One step on the ground: into an empty cell, through a gap that isn't closed on both sides, and
// staying in touch with the hive (one of the two cells either side of the gap is taken).
function slides(b, k) {
  const n = around(k), out = [];
  for (let i = 0; i < 6; i++) {
    if (b[n[i]]) continue;
    const l = !!b[n[(i + 5) % 6]], r = !!b[n[(i + 1) % 6]];
    if (l !== r) out.push(n[i]);
  }
  return out;
}
// One step that may climb onto or off the hive: blocked when both sides of the gap stand higher
// than where the bug is and where it goes.
function climbs(b, k) {
  const n = around(k), hk = height(b, k), out = [];
  for (let i = 0; i < 6; i++) {
    const ht = height(b, n[i]), hl = height(b, n[(i + 5) % 6]), hr = height(b, n[(i + 1) % 6]);
    if (Math.max(hk, ht) < Math.min(hl, hr)) continue;
    if (!hk && !ht && !hl && !hr) continue;
    out.push(n[i]);
  }
  return out;
}
// In a straight line over one or more pieces, to the first gap.
function jumps(b, k) {
  const [q, r] = parse(k), out = [];
  for (const [dq, dr] of DIRS) {
    let s = 1;
    while (b[key(q + dq * s, r + dr * s)]) s++;
    if (s > 1) out.push(key(q + dq * s, r + dr * s));
  }
  return out;
}
// Ground steps without going back over its own trail: exactly `steps` of them (the spider), or any
// number (the ant).
function walk(b, from, steps) {
  const out = new Set();
  if (steps === Infinity) {
    const seen = new Set([from]), todo = [from];
    while (todo.length) for (const n of slides(b, todo.pop())) if (!seen.has(n)) { seen.add(n); out.add(n); todo.push(n); }
    return [...out];
  }
  const go = (k, path) => {
    if (path.length === steps + 1) { out.add(k); return; }
    for (const n of slides(b, k)) if (!path.includes(n)) go(n, [...path, n]);
  };
  go(from, [from]);
  return [...out];
}
function ladybug(b, from) {
  const out = new Set();
  for (const a of climbs(b, from)) if (b[a])
    for (const c of climbs(b, a)) if (b[c] && c !== from)
      for (const d of climbs(b, c)) if (!b[d] && d !== from) out.add(d);
  return [...out];
}
// The mosquito takes on the moves of every bug it touches (not other mosquitoes); up on the hive it
// is a beetle.
function mimic(b, from, g) {
  if (g.board[from].length > 1) return climbs(b, from);
  const kinds = new Set(around(from).map(n => top(b, n)).filter(Boolean).map(p => p[1]));
  kinds.delete("mosquito");
  const out = new Set();
  for (const kind of kinds) for (const to of BUGS[kind].moves(b, from, g)) out.add(to);
  return [...out];
}

// ---- What a player may do -----------------------------------------------------------------------
export const queenDown = (g, seat) => !g.hand[seat].queen;
// Bugs this player may place now: with the Queen still in hand on the fourth turn, only her.
export function placeable(g, seat) {
  const h = g.hand[seat];
  if (h.queen && g.turns[seat] === QUEEN_BY - 1) return ["queen"];
  return bugsIn(g).filter(k => h[k] > 0);
}
// Where a new piece may go: the very first piece in the middle, the second next to it, then any
// empty cell touching your own colour and none of the other's.
export function placeSpots(g, seat) {
  const keys = Object.keys(g.board);
  if (!keys.length) return [key(0, 0)];
  if (!g.turns[seat]) return [...new Set(keys.flatMap(around))].filter(k => !g.board[k]);
  const out = new Set();
  for (const k of keys) if (top(g.board, k)[0] === seat)
    for (const n of around(k)) if (!g.board[n] && around(n).every(m => !g.board[m] || top(g.board, m)[0] === seat)) out.add(n);
  return [...out];
}
// Where the top piece of `from` may move to, if it is this player's and free to move.
export function moveTargets(g, seat, from) {
  const p = top(g.board, from);
  if (!p || p[0] !== seat || !queenDown(g, seat) || pinned(g.board, from)) return [];
  return BUGS[p[1]].moves(lift(g.board, from), from, g).filter(k => k !== from);
}
// Every legal action, for the demo; with `any`, stops at the first (does this player have to pass?).
export function actions(g, seat = g.turn, any = false) {
  const out = [];
  const bugs = placeable(g, seat), spots = bugs.length ? placeSpots(g, seat) : [];
  for (const bug of bugs) for (const to of spots) { out.push({ type: "place", bug, to }); if (any) return out; }
  if (!(g.hand[seat].queen && g.turns[seat] === QUEEN_BY - 1))
    for (const from of Object.keys(g.board)) for (const to of moveTargets(g, seat, from)) { out.push({ type: "move", from, to }); if (any) return out; }
  return out;
}
const canAct = (g, seat) => actions(g, seat, true).length > 0;

// Where a player's queen is, and how many of her six sides are covered.
// The board after an action (assumed legal), for looking ahead without a whole new state.
export function after(board, seat, a) {
  const b = { ...board };
  if (a.type === "move") {
    const p = b[a.from][b[a.from].length - 1];
    b[a.from] = b[a.from].slice(0, -1);
    if (!b[a.from].length) delete b[a.from];
    b[a.to] = [...(b[a.to] || []), p];
  } else b[a.to] = [...(b[a.to] || []), [seat, a.bug, -1]];
  return b;
}
export function queenAt(g, seat) {
  for (const [k, st] of Object.entries(g.board)) if (st.some(p => p[0] === seat && p[1] === "queen")) return k;
  return null;
}
export function besieged(g, seat) {
  const q = queenAt(g, seat);
  return q ? around(q).filter(n => g.board[n]).length : 0;
}

// ---- The game -----------------------------------------------------------------------------------
export function newGame(players, settings = {}, now = 0) {
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color, out: false })),
    settings: Object.fromEntries(SETTINGS.map(d => [d.key, settings[d.key] ? 1 : 0])),
    board: {},
    hand: [],
    turns: players.map(() => 0),
    turn: Math.floor(now / 7) % 2,  // who starts: from the host's clock, so every device agrees
    last: null,                     // {type, seat, bug, from?, to, passed?} for the view and the status
    seq: 0, done: false, winner: -1,
  };
  g.hand = players.map(() => Object.fromEntries(bugsIn(g).map(k => [k, BUGS[k].count])));
  return g;
}

function endTurn(g, seat) {
  g.turns[seat]++;
  const out = [0, 1].filter(s => besieged(g, s) === 6);
  if (out.length) { g.done = true; g.winner = out.length === 2 ? -1 : 1 - out[0]; return; }
  // A player with nothing to do passes; if neither can, the game is drawn.
  g.turn = 1 - seat;
  if (canAct(g, g.turn)) return;
  g.last.passed = g.turn;
  g.turn = seat;
  if (!canAct(g, seat)) { g.done = true; g.winner = -1; }
}

const ACTIONS = {
  place(g, seat, a) {
    if (!placeable(g, seat).includes(a.bug) || !placeSpots(g, seat).includes(a.to)) return false;
    const n = BUGS[a.bug].count - g.hand[seat][a.bug];
    g.hand[seat][a.bug]--;
    (g.board[a.to] = g.board[a.to] || []).push([seat, a.bug, n]);
    g.last = { type: "place", seat, bug: a.bug, to: a.to };
    return true;
  },
  move(g, seat, a) {
    if (g.hand[seat].queen && g.turns[seat] === QUEEN_BY - 1) return false;
    if (!moveTargets(g, seat, a.from).includes(a.to)) return false;
    const p = g.board[a.from].pop();
    if (!g.board[a.from].length) delete g.board[a.from];
    (g.board[a.to] = g.board[a.to] || []).push(p);
    g.last = { type: "move", seat, bug: p[1], from: a.from, to: a.to };
    return true;
  },
};

export function act(g, seat, a) {
  if (!a || g.done || seat !== g.turn || !Object.hasOwn(ACTIONS, a.type)) return null;
  const next = clone(g);
  if (!ACTIONS[a.type](next, seat, a)) return null;
  endTurn(next, seat);
  next.seq = g.seq + 1;
  return next;
}

// With two players, whoever stays wins.
export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  g = clone(g);
  g.players[seat].out = true;
  g.done = true;
  g.winner = 1 - seat;
  g.seq++;
  return g;
}
