// Azulém's computer player: the `ai` hook the search engine (src/ai/search.js) plays through. A
// position is the game itself, played on with the rules' own act(), so the two can't disagree. Its
// seed is scrambled first: the computer can't peek at what the bag deals next round, it only guesses.
// Moves are indices into the position's list of takes (rules.js takes()).
import { act, takes, newGame, placeScore, floorPenalty, colAt, N, TO_FLOOR, BONUS } from "./rules.js";
import { TILES } from "./art.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

export function encode(g) {
  const { last, ...rest } = g;
  return { g: { ...rest, seed: (Math.imul(g.seed ^ 0x5bd1e995, 2654435761) >>> 1) || 1 }, list: null };
}
const listOf = p => p.list || (p.list = takes(p.g));

export const turn = p => p.g.done ? -1 : p.g.turn;
export function result(p, me) {
  if (!p.g.done) return null;
  return p.g.winners.includes(me) ? p.g.winners.length === 1 ? 1 : 0 : -1;
}
export const moves = p => listOf(p).map((_, i) => i);
export function play(p, m) {
  const next = act(p.g, p.g.turn, listOf(p)[m], 0);
  delete next.last;
  return { g: next, list: null };
}

export function hash(p) {
  const g = p.g;
  let a = 0x811c9dc5 ^ g.turn, b = Math.imul(0x9e3779b9 ^ (g.turn * 31), 0x5bd1e995);
  const mix = x => { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; };
  for (const f of g.factories) for (const x of f) mix(x);
  for (const x of g.centre) mix(x);
  mix(g.marker ? 1 : 0); mix(g.round);
  for (const bd of g.boards) {
    for (const l of bd.lines) mix(l.c * 8 + l.n);
    for (const row of bd.wall) mix(row.reduce((s, x, i) => s | x << i, 0));
    mix(bd.floor.length * 8 + (bd.floor.includes(5) ? 1 : 0)); mix(bd.score);
  }
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// What a board looks set to be worth: its score, what its full lines will add when they go up, part
// of what the half-full ones might, the floor's cost, and some credit towards the end bonuses.
export function projected(g, i) {
  const bd = g.boards[i], wall = bd.wall.map(r => r.slice());
  let v = bd.score;
  bd.lines.forEach((l, row) => {
    if (l.c < 0) return;
    const col = colAt(row, l.c);
    if (l.n === row + 1) { wall[row][col] = 1; v += placeScore(wall, row, col); }
    else v += 1.2 * l.n / (row + 1) - .15 * (row + 1 - l.n);
  });
  v += floorPenalty(bd.floor);
  for (let r = 0; r < N; r++) { const k = wall[r].reduce((s, x) => s + x, 0); v += BONUS.row * (k / N) ** 2; }
  for (let c = 0; c < N; c++) { const k = wall.reduce((s, row) => s + row[c], 0); v += BONUS.column * (k / N) ** 3; }
  return v;
}

export function evaluate(p, me) {
  const g = p.g, mine = projected(g, me);
  let rival = -Infinity;
  g.players.forEach((pl, i) => { if (i !== me && !pl.out) rival = Math.max(rival, projected(g, i)); });
  if (rival === -Infinity) return 0.9;
  return 0.95 * tanh((mine - rival) / 12);
}

// Promising first: takes that fill a line exactly, then ones that fit, the floor last.
export function order(p, list) {
  const g = p.g, all = listOf(p), b = g.boards[g.turn];
  const score = m => {
    const { from, c, line } = all[m], n = (from === -1 ? g.centre : g.factories[from])[c];
    if (line === TO_FLOOR) return -10 - n;
    const room = line + 1 - b.lines[line].n;
    return (n === room ? 5 : 0) - 2 * Math.max(0, n - room) + Math.min(n, room) * .5 - (from === -1 && g.marker ? 1 : 0);
  };
  return list.map(m => [m, score(m)]).sort((x, y) => y[1] - x[1]).map(x => x[0]);
}

const { t: tx } = scope("azulem");
const describe = (m, p) => {
  const a = listOf(p)[m];
  if (!a) return "?";
  const n = (a.from === -1 ? p.g.centre : p.g.factories[a.from])[a.c];
  const tiles = TILES[a.c].of(n);
  return a.line === TO_FLOOR ? tx("{tiles} → floor", { tiles }) : tx("{tiles} → line {k}", { tiles, k: a.line + 1 });
};

export const ai = {
  encode, moves, play, turn, result, hash, evaluate, order, describe,
  action: (m, p) => listOf(p)[m],
  moveOf: (a, p) => { const i = listOf(p).findIndex(x => x.from === a.from && x.c === a.c && x.line === a.line); return i < 0 ? null : i; },
  nets: [],
  training: {
    newGame(rand, players = 2 + Math.floor(rand() * 3)) {
      return newGame(Array.from({ length: players }, (_, i) => ({ name: "P" + i, color: "" })), {}, Math.floor(rand() * 1e9) + 1);
    },
  },
};
