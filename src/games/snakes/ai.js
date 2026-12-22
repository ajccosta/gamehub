// Snakes and Ladders' computer player: the `ai` hook the search engine (src/ai/search.js) plays
// through. Positions are the game's counters, small enough to copy, and play through rules.js's own
// moveCounter, choices and settleDuel, so the two can't disagree.
//
// The search averages over every roll and duel (chance) and picks the moves, so it plays the strategy
// the settings add: one die or two (further, but doubles go back), which counter, whether to land on
// someone and duel. Where it stops, it weighs each player by the turns their counters still need on
// average from where they stand (expectedTurns, computed once per board).
import { boardOf, choices, moveCounter, settleDuel, home, deltas, deltaOf, counts, expectedTurns, newGame, SIZES } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("snakes");

// Moves: a counter's index once the dice are down; before, ROLL + the number of dice.
const ROLL = 64;

// Boards seen recently, with their distance table, by board and settings.
const boards = new Map();
function board(g) {
  const key = JSON.stringify([g.size, g.jumps, g.opts]);
  if (!boards.has(key)) {
    if (boards.size > 16) boards.clear();
    const B = boardOf(g);
    B.E = expectedTurns(B);
    boards.set(key, B);
  }
  return boards.get(key);
}

// A position: the counters and whose turn, then where the turn stands: `count` dice chosen and not
// rolled yet (chance), `delta` rolled and a counter to pick, or a `duel` to settle (chance).
export function encode(g) {
  return { B: board(g), tokens: g.tokens.map(t => t.slice()), out: g.players.map(p => p.out), turn: g.turn,
    count: 0, delta: g.dice ? deltaOf(g.dice) : null, duel: null, winner: g.done ? g.winner : -1, P: g.players.length };
}
const copy = p => ({ ...p, tokens: p.tokens.map(t => t.slice()) });

export const turn = p => p.winner === -1 ? p.turn : -1;
export function result(p, me) {
  if (p.winner === me) return 1;
  if (p.winner !== -1 || p.out[me]) return -1;
  return null;
}

export function moves(p) {
  if (p.winner !== -1 || p.count || p.duel) return [];
  if (p.delta === null) return counts(p.B).map(c => ROLL + c);
  return choices(p.B, p.tokens[p.turn]);
}
// The same as the end of rules.js's move(): all counters home wins, else the next player's turn.
function finish(p) {
  const seat = p.turn;
  p.delta = null; p.duel = null;
  if (home(p.B, p.tokens[seat])) { p.winner = seat; return p; }
  for (let k = 1; k <= p.P; k++) { const t = (p.turn + k) % p.P; if (!p.out[t]) { p.turn = t; break; } }
  return p;
}
export function play(p0, m) {
  const p = copy(p0);
  if (m >= ROLL) { p.count = m - ROLL; return p; }   // the dice are chance(): the position waits for them
  const { foes } = moveCounter(p, p.B, p.turn, m, p.delta, p.out);
  if (foes.length) { p.duel = { mover: [p.turn, m], foes, k: 0 }; return p; }
  return finish(p);
}
// Every distance the dice can move (a roll with one counter to move plays it, as the rules do), or
// either way a duel can go.
export function chance(p) {
  if (p.winner !== -1) return null;
  if (p.count) return deltas(p.count).map(([pr, delta]) => {
    const q = copy(p);
    q.count = 0; q.delta = delta;
    const ms = moves(q);
    return [pr, ms.length === 1 ? play(q, ms[0]) : q];
  });
  if (p.duel) return [true, false].map(won => {
    const q = copy(p), { mover, foes, k } = p.duel;
    settleDuel(q, q.B, mover, foes[k], won);
    if (won && k + 1 < foes.length) { q.duel = { mover, foes, k: k + 1 }; return [0.5, q]; }
    return [0.5, finish(q)];
  });
  return null;
}

export function hash(p) {
  let a = 0x811c9dc5 ^ p.turn, b = Math.imul(0x9e3779b9 ^ (p.turn * 31), 0x5bd1e995);
  for (const ts of p.tokens) for (const x of ts) { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; }
  const d = p.delta === null ? 0 : p.delta + 100;
  a = Math.imul(a ^ d, 16777619); b = Math.imul(b ^ (d << 8), 0x5bd1e995);
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// Turns each player still needs: their counters' distances added up (one counter moves per turn),
// less the turns they'll have had before me in the order of play.
function need(p, q) {
  let v = 0;
  for (const x of p.tokens[q]) v += p.B.E[x];
  return v + ((q - p.turn + p.P) % p.P) / p.P - (q === p.turn && p.delta !== null ? 0.5 : 0);
}
// The hand-written evaluation: my turns needed against the closest rival's, as a share of how much
// a race that long swings with the dice. -1 lost .. 1 won.
export function evaluate(p, me) {
  const mine = need(p, me);
  let rival = Infinity;
  for (let q = 0; q < p.P; q++) if (q !== me && !p.out[q]) rival = Math.min(rival, need(p, q));
  if (rival === Infinity) return 0.9;
  return 0.95 * tanh((rival - mine) / Math.sqrt(0.6 * (mine + rival) + 2));
}

// Promising first: the move that leaves the counter nearest the end, by the board's distance.
const landingTo = (p, t) => { const q = copy(p); return moveCounter(q, q.B, p.turn, t, p.delta, p.out).to; };
export function order(p, list) {
  if (p.delta === null) return list;
  const mine = p.tokens[p.turn], after = t => p.B.E[landingTo(p, t)] - p.B.E[mine[t]];
  return list.sort((x, y) => after(x) - after(y));
}

// The network's inputs, if one is ever trained: turns needed by me, the closest rival and the rest.
export const FEATURES = "snakes-v2";
export const FEATURE_NAMES = ["me.need", "rival.need", "rest.need", "players", "meToMove", "rolled", "dice", "tokens", "duels"];
export function features(p, me) {
  const scale = p.B.E[0] * p.tokens[me].length || 1;
  let rival = Infinity, rest = 0, n = 0;
  for (let q = 0; q < p.P; q++) if (q !== me && !p.out[q]) { const v = need(p, q); rest += v; n++; rival = Math.min(rival, v); }
  if (!n) rival = 0;
  return Float32Array.from([need(p, me) / scale, rival / scale, n ? rest / n / scale : 0, p.P / 6,
    p.turn === me ? 1 : 0, p.delta !== null ? 1 : 0, p.B.dice / 2, p.tokens[me].length / 3, p.B.bump ? 1 : 0]);
}

export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, order, features, FEATURES, FEATURE_NAMES,
  action: m => m >= ROLL ? { type: "roll", count: m - ROLL } : { type: "move", token: m },
  // Counters on one square are alike: a move of any of them is the move of the first.
  moveOf(a, p) {
    if (!a) return null;
    if (a.type === "roll") return ROLL + Number(a.count ?? 1);
    if (a.type !== "move" || !p) return null;
    const mine = p.tokens[p.turn];
    return mine.indexOf(mine[a.token]);
  },
  describe(m, p) {
    if (m >= ROLL) return m - ROLL === 1 ? tx("roll one die") : tx("roll two dice");
    const back = p.delta < 0, v = { c: m + 1, n: Math.abs(p.delta), to: landingTo(p, m) };
    if (p.tokens[p.turn].length > 1) return back ? tx("counter {c} back {n} to {to}", v) : tx("counter {c} +{n} to {to}", v);
    return back ? tx("back {n} to {to}", v) : tx("+{n} to {to}", v);
  },
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players || 2 + Math.floor(rand() * 3);
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })),
        { size: SIZES[Math.floor(rand() * SIZES.length)], tokens: 1 + Math.floor(rand() * 2) }, Math.floor(rand() * 1e9));
    },
  },
};
