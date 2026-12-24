// Cantanhede's computer player: the `ai` hook the search engine (src/ai/search.js) plays through. A
// position is the board (markers, claims, this turn's runners) and where the turn stands: "roll" (roll
// or stop), "rolling" (the dice are a chance node) or "pick" (which pairs to use). It plays through
// rules.js's own options, advance and commit, so the two can't disagree.
//
// The dice: four dice fall 126 ways (as multisets); ways that offer the same choices on this board are
// one outcome, a bust one more, so a roll is a few dozen weighted outcomes, cached by what the board
// allows on each column.
//
// Where the search stops, a player is worth how far up their best columns they are (claimed ones
// count whole, ones someone else claimed nothing). A player whose turn it is can always stop, so their
// runners count as kept; a roll not yet made counts as its average over the dice, busts included,
// which is what makes the computer weigh pushing on against stopping.
import { COLS, HEIGHTS, RUNNERS, options, advance, commit, winnersOf, newGame } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

const ROLL = 0, STOP = 1, PICK = 2;

// The 126 ways four dice fall, ignoring order, each with its chance.
const FALLS = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) for (let c = b; c <= 6; c++) for (let d = c; d <= 6; d++) {
  const n = [a, b, c, d].reduce((m, v) => (m[v] = (m[v] || 0) + 1, m), {});
  const ways = 24 / Object.values(n).reduce((x, k) => x * [1, 1, 2, 6, 24][k], 1);
  FALLS.push([ways / 1296, [a, b, c, d]]);
}

// A roll's outcomes on this board: [[chance, choices]] with choices [] for a bust.
const rolls = new Map();
function outcomes(p) {
  const r = p.runners, slots = RUNNERS - Object.keys(r).length;
  let key = String(slots);
  for (const c of COLS) key += p.claimed[c] !== -1 ? "x" : Math.min(2, HEIGHTS[c] - (r[c] ?? p.pos[p.turn][c])) + (c in r ? "r" : "");
  let list = rolls.get(key);
  if (!list) {
    const by = new Map();
    for (const [pr, dice] of FALLS) {
      const opts = options(p, dice), k = JSON.stringify(opts), o = by.get(k);
      if (o) o[0] += pr; else by.set(k, [pr, opts]);
    }
    list = [...by.values()];
    if (rolls.size > 50000) rolls.clear();
    rolls.set(key, list);
  }
  return list;
}

export function encode(g) {
  return { pos: g.pos.map(o => ({ ...o })), claimed: { ...g.claimed }, runners: { ...g.runners }, turn: g.turn,
    phase: g.dice ? "pick" : "roll", opts: g.dice ? options(g, g.dice) : null,
    out: g.players.map(p => p.out), target: g.target,
    won: !g.done ? [] : g.winner !== -1 ? [g.winner] : winnersOf(g) };
}
const P = p => p.pos.length;
function nextTurn(q) {
  q.runners = {}; q.phase = "roll"; q.opts = null;
  for (let k = 1; k <= P(q); k++) { const t = (q.turn + k) % P(q); if (!q.out[t]) { q.turn = t; return; } }
}

export const turn = p => p.won.length ? -1 : p.turn;
export function result(p, me) {
  if (p.won.includes(me)) return 2 / p.won.length - 1;   // a shared win counts its share: two ways, 0
  if (p.won.length || p.out[me]) return -1;
  return null;
}
export function moves(p) {
  if (p.won.length || p.phase === "rolling") return [];
  if (p.phase === "pick") return p.opts.map((_, i) => PICK + i);
  return Object.keys(p.runners).length ? [ROLL, STOP] : [ROLL];
}
export function play(p, m) {
  if (m === ROLL) return { ...p, phase: "rolling" };
  if (m === STOP) {
    const q = { ...p, pos: p.pos.map(o => ({ ...o })), claimed: { ...p.claimed }, runners: { ...p.runners } };
    commit(q);
    q.won = winnersOf(q, q.out);
    if (!q.won.length) nextTurn(q);
    return q;
  }
  const q = { ...p, runners: { ...p.runners }, phase: "roll" };
  advance(q, p.opts[m - PICK]);
  q.opts = null;
  return q;
}
export function chance(p) {
  if (p.phase !== "rolling" || p.won.length) return null;
  return outcomes(p).map(([pr, opts]) => {
    if (!opts.length) { const q = { ...p }; nextTurn(q); return [pr, q]; }
    return [pr, { ...p, phase: "pick", opts }];
  });
}

export function hash(p) {
  let a = 0x811c9dc5 ^ p.turn, b = Math.imul(0x9e3779b9 ^ (p.turn * 31), 0x5bd1e995);
  const mix = x => { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; };
  for (const o of p.pos) for (const c of COLS) mix(o[c]);
  for (const c of COLS) { mix(p.claimed[c] + 2); mix(p.runners[c] ?? 99); }
  mix(p.phase === "roll" ? 1 : p.phase === "pick" ? 2 : 3);
  if (p.opts) for (const o of p.opts) mix(o[0] * 16 + (o[1] || 0));
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// How far a player has got, 0..1 (1: claimed enough to win). The player on turn keeps their runners.
function worth(p, seat) {
  const v = [];
  for (const c of COLS) {
    const cl = p.claimed[c];
    if (cl !== -1) { v.push(cl === seat ? 1 : 0); continue; }
    const h = seat === p.turn ? p.runners[c] ?? p.pos[seat][c] : p.pos[seat][c], f = h / HEIGHTS[c];
    v.push(f * f * (0.6 + 0.4 * f));
  }
  v.sort((x, y) => y - x);
  let s = 0;
  for (let i = 0; i < v.length; i++) s += i < p.target ? v[i] : 0.08 * v[i];
  return s / p.target;
}
function still(p, me) {
  const mine = worth(p, me);
  let rival = -1;
  for (let q = 0; q < P(p); q++) if (q !== me && !p.out[q]) rival = Math.max(rival, worth(p, q));
  if (rival < 0) return 0.9;
  return 0.95 * tanh((mine - rival) * 3 + (p.turn === me ? 0.05 : -0.05));
}
// A roll not made yet: its average, the player on turn picking what's best for them.
function rolled(p) {
  let v = 0;
  for (const [pr, opts] of outcomes(p)) {
    if (!opts.length) { const q = { ...p }; nextTurn(q); v += pr * worth(q, p.turn) - pr * rivalWorth(q, p.turn); continue; }
    let best = -Infinity;
    for (const o of opts) { const q = { ...p, runners: { ...p.runners } }; advance(q, o); best = Math.max(best, worth(q, p.turn) - rivalWorth(q, p.turn)); }
    v += pr * best;
  }
  return v;
}
function rivalWorth(p, me) {
  let r = 0;
  for (let q = 0; q < P(p); q++) if (q !== me && !p.out[q]) r = Math.max(r, worth(p, q));
  return r;
}
export function evaluate(p, me) {
  if (p.phase !== "rolling") return still(p, me);
  const d = rolled(p) * 3, sign = p.turn === me ? 1 : -1;
  return 0.95 * tanh(sign * d + sign * 0.05);
}

// What the hover preview and the move order use: how much rolling on is worth over stopping now, to
// the player on turn (above 0: roll).
export function rollEdge(p) {
  if (!Object.keys(p.runners).length) return 1;
  return rolled(p) - (worth(p, p.turn) - rivalWorth(p, p.turn));
}
// The choices best first: the most climbed, as the player on turn sees it.
export function order(p, list) {
  if (p.phase !== "pick") return list;
  const gain = m => { const q = { ...p, runners: { ...p.runners } }; advance(q, p.opts[m - PICK]); return worth(q, p.turn); };
  return list.map(m => [gain(m), m]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
}

const { t: tx } = scope("cantanhede");
export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, order,
  action: (m, p) => m === ROLL ? { type: "roll" } : m === STOP ? { type: "stop" } : { type: "pick", i: m - PICK },
  moveOf(a, p) {
    if (!a) return null;
    if (a.type === "roll") return ROLL;
    if (a.type === "stop") return STOP;
    if (a.type === "pick" && p && p.opts && p.opts[a.i]) return PICK + Number(a.i);
    return null;
  },
  describe(m, p) {
    if (m === ROLL) return tx("roll on");
    if (m === STOP) return tx("stop");
    if (!p || !p.opts) return tx("pick");
    const [a, b] = p.opts[m - PICK];
    return b ? tx("{a} and {b}", { a, b }) : String(a);
  },
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players || 2 + Math.floor(rand() * 3);
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })), {}, Math.floor(rand() * 1e9));
    },
  },
};
