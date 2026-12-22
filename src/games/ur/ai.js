// The Royal Game of Ur's computer player: the hook ai/search.js plays (see games/index.js).
//
// A turn is two moves: rolling (one move, ROLL, then chance over the five totals four binary dice
// make, 1:4:6:4:1 in 16) and moving a piece (its index; of the pieces at home only the first). A roll
// with no move passes the turn, as in the rules. A position is valued by how far each side's pieces
// have run, less what the pieces standing in reach of an enemy risk going home.
import { newGame, PIECES, HOME, OFF, ROSETTES, SAFE, SHARED } from "./rules.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("ur");

const ROLL = PIECES;
const ODDS = [1, 4, 6, 4, 1].map(n => n / 16);
const PENDING = -1;   // rolled, dice not yet seen: the chance node
const shared = t => t >= SHARED[0] && t <= SHARED[1];

// pos: {p: Int8Array(2*PIECES), seat s's pieces at s*PIECES.., turn, roll (null, PENDING or 0..4), done, winner}.
export function encode(g) {
  const p = new Int8Array(2 * PIECES);
  g.pieces.forEach((ps, s) => ps.forEach((x, i) => { p[s * PIECES + i] = x; }));
  return { p, turn: g.turn, roll: g.roll, done: g.done, winner: g.winner };
}
export const turn = pos => pos.done ? -1 : pos.turn;

// Where piece i of the seat on turn lands with roll r, or -1 (as rules.js target()).
function target(pos, i, r) {
  const s = pos.turn, b = s * PIECES, from = pos.p[b + i];
  if (!r || from === OFF) return -1;
  const to = from + r;
  if (to > OFF) return -1;
  if (to !== OFF) for (let k = 0; k < PIECES; k++) if (pos.p[b + k] === to) return -1;
  if (to === SAFE && enemyAt(pos, s, to) >= 0) return -1;
  return to;
}
function enemyAt(pos, s, t) {
  if (!shared(t)) return -1;
  const b = (1 - s) * PIECES;
  for (let k = 0; k < PIECES; k++) if (pos.p[b + k] === t) return b + k;
  return -1;
}
function movable(pos, r) {
  const b = pos.turn * PIECES, out = [];
  let home = false;
  for (let i = 0; i < PIECES; i++) {
    if (pos.p[b + i] === HOME) { if (home) continue; home = true; }
    if (target(pos, i, r) >= 0) out.push(i);
  }
  return out;
}

export function moves(pos) {
  if (pos.done || pos.roll === PENDING) return [];
  return pos.roll === null ? [ROLL] : movable(pos, pos.roll);
}
export function play(pos, m) {
  if (m === ROLL) return { ...pos, roll: PENDING };
  const p = pos.p.slice(), s = pos.turn, to = target(pos, m, pos.roll), hit = enemyAt(pos, s, to);
  if (hit >= 0) p[hit] = HOME;
  p[s * PIECES + m] = to;
  let off = 0;
  for (let k = 0; k < PIECES; k++) if (p[s * PIECES + k] === OFF) off++;
  if (off === PIECES) return { p, turn: s, roll: null, done: true, winner: s };
  return { p, turn: ROSETTES.includes(to) ? s : 1 - s, roll: null, done: false, winner: -1 };
}
export function chance(pos) {
  if (pos.roll !== PENDING) return null;
  return ODDS.map((pr, r) => [pr, movable(pos, r).length ? { ...pos, roll: r } : { ...pos, roll: null, turn: 1 - pos.turn }]);
}

export function result(pos, me) {
  return pos.done ? (pos.winner === me ? 1 : pos.winner < 0 ? 0 : -1) : null;
}

// A seat's run: squares covered, a piece borne off counting a little more than the last square, and
// the middle rosette held (it blocks the other side's way).
function run(pos, s) {
  let v = 0;
  for (let k = 0; k < PIECES; k++) {
    const x = pos.p[s * PIECES + k];
    v += x === OFF ? 18 : x === SAFE ? x + 3 : x;
  }
  return v;
}
// What seat s stands to lose on the other side's next roll: each piece in the middle row (not on the
// safe rosette) in reach of an enemy behind it, times the odds of rolling one of those distances.
function risk(pos, s) {
  const mine = s * PIECES, theirs = (1 - s) * PIECES;
  let v = 0;
  for (let k = 0; k < PIECES; k++) {
    const t = pos.p[mine + k];
    if (!shared(t) || t === SAFE) continue;
    const hits = new Set();
    for (let j = 0; j < PIECES; j++) { const d = t - pos.p[theirs + j]; if (d >= 1 && d <= 4 && pos.p[theirs + j] !== HOME) hits.add(d); }
    let pr = 0;
    for (const d of hits) pr += ODDS[d];
    v += pr * t;
  }
  return v;
}
export function evaluate(pos, me) {
  const r = result(pos, me);
  if (r !== null) return r;
  // The side to move gets to strike (or run) first; the other side's pieces are the ones in danger.
  const mover = pos.turn, v = s => run(pos, s) - risk(pos, s) * (s === mover ? 0.3 : 1);
  return 0.95 * Math.tanh((v(me) - v(1 - me) + (mover === me ? 1 : -1)) / 25);
}

// Captures first, then rosettes, then bearing off, then the piece furthest on.
export function order(pos, list) {
  const s = pos.turn, score = m => {
    if (m === ROLL) return 0;
    const to = target(pos, m, pos.roll);
    return (enemyAt(pos, s, to) >= 0 ? 40 : 0) + (ROSETTES.includes(to) ? 30 : 0) + (to === OFF ? 20 : 0) + to;
  };
  return list.sort((a, b) => score(b) - score(a));
}
export const noisy = pos => pos.roll === null || pos.roll === PENDING ? [] : moves(pos).filter(m => enemyAt(pos, pos.turn, target(pos, m, pos.roll)) >= 0);

export function hash(pos) {
  let h = 0, c = 0;
  for (let k = 0; k < PIECES; k++) { h = h * 16 + pos.p[k]; c = c * 16 + pos.p[PIECES + k]; }
  const extra = (pos.turn & 1) | ((pos.roll === null ? 7 : pos.roll === PENDING ? 6 : pos.roll) << 1) | (pos.done ? 16 : 0);
  return [(h ^ Math.imul(extra, 0x9E3779B1)) | 0, (c * 32 + extra) | 0];
}

export const FEATURES = "ur-v1";
export const FEATURE_NAMES = ["me.run", "rival.run", "me.off", "rival.off", "me.risk", "rival.risk", "meToMove", "rolled"];
export function features(pos, me) {
  const off = s => { let n = 0; for (let k = 0; k < PIECES; k++) if (pos.p[s * PIECES + k] === OFF) n++; return n / PIECES; };
  return Float32Array.from([run(pos, me) / 120, run(pos, 1 - me) / 120, off(me), off(1 - me),
    risk(pos, me) / 12, risk(pos, 1 - me) / 12, pos.turn === me ? 1 : 0, pos.roll === null ? 0 : 1]);
}

export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, order, noisy, features, FEATURES, FEATURE_NAMES,
  action: m => m === ROLL ? { type: "roll" } : { type: "move", piece: m },
  moveOf(a, pos) {
    if (!a) return null;
    if (a.type === "roll") return pos.roll === null && !pos.done ? ROLL : null;
    if (a.type !== "move" || pos.roll === null) return null;
    const b = pos.turn * PIECES;
    let i = Number(a.piece);
    if (!(i >= 0 && i < PIECES)) return null;
    if (pos.p[b + i] === HOME) for (let k = 0; k < PIECES; k++) if (pos.p[b + k] === HOME) { i = k; break; }
    return moves(pos).includes(i) ? i : null;
  },
  describe(m, pos) {
    if (m === ROLL) return tx("roll");
    const from = pos.p[pos.turn * PIECES + m], to = target(pos, m, pos.roll);
    const what = from === HOME ? tx("enter to {to}", { to }) : to === OFF ? tx("bear off from {from}", { from }) : tx("{from} to {to}", { from, to });
    return what + (enemyAt(pos, pos.turn, to) >= 0 ? tx(", taking") : "") + (ROSETTES.includes(to) ? tx(", rosette") : "");
  },
  temperature: 0.2,
  nets: [],
  training: {
    newGame: rand => newGame([{ name: "P0", color: "" }, { name: "P1", color: "" }], {}, Math.floor(rand() * 4294967296)),
  },
};
