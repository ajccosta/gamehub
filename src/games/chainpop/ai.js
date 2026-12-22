// Cocó Wars' computer player: the `ai` hook the search engine (src/ai/search.js) plays through.
//
// Search needs millions of positions, so it doesn't use rules.js's state (JSON, cloned per move) but
// its own: the same game in typed arrays. play() here must do exactly what rules.js's play() does;
// test/chainpop-ai.test.mjs plays random games with every modifier through both to keep them equal.
// (One exception: the search doesn't look ahead to an Auto board shrinking when a player goes out,
// rules.js refit(); it starts from the smaller board once it has.)
// (The AI also sees hidden bombs: it reads the same state the host keeps.)
import { SHRINK_ROUNDS, MODS, OPENERS, newGame, diagonal } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";
const { tr } = scope("chainpop");

const ROCK = 1, BOMB = 2, GOLD = 3;
const TERRAIN = { rock: ROCK, bomb: BOMB, gold: GOLD };

// Who's next to whom never changes during a game (rocks are skipped as they appear): built once per
// board size and wraparound.
const topologies = new Map();
function topology(size, wrap) {
  const key = size + (wrap ? "w" : "");
  if (topologies.has(key)) return topologies.get(key);
  const N = size * size, nb = new Int16Array(N * 4).fill(-1), count = new Uint8Array(N), ring = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / size), c = i % size;
    ring[i] = Math.min(r, c, size - 1 - r, size - 1 - c);
    const out = wrap
      ? [((r + size - 1) % size) * size + c, ((r + 1) % size) * size + c, r * size + (c + size - 1) % size, r * size + (c + 1) % size]
      : [r > 0 ? i - size : -1, r < size - 1 ? i + size : -1, c > 0 ? i - 1 : -1, c < size - 1 ? i + 1 : -1].filter(k => k >= 0);
    for (const k of new Set(out)) if (k !== i) nb[i * 4 + count[i]++] = k;
  }
  const t = { nb, count, ring };
  topologies.set(key, t);
  return t;
}

// The hub's game state (rules.js) as a search position.
export function encode(g) {
  const mods = g.mods || {}, per = Math.max(1, Math.floor(g.popAt / 4));
  return {
    size: g.size, N: g.size * g.size, popAt: g.popAt, per, spent: Math.min(g.popAt, 4 * per),
    o: Int8Array.from(g.cells, x => x.o), n: Int16Array.from(g.cells, x => x.n), t: Uint8Array.from(g.cells, x => TERRAIN[x.t] || 0),
    moved: Uint8Array.from(g.players, p => p.moved ? 1 : 0), out: Uint8Array.from(g.players, p => p.out ? 1 : 0),
    first: Int16Array.from(g.players, p => p.first ?? -1), firstAt: Int16Array.from(g.players, p => p.firstAt || 0),
    turns: Int16Array.from(g.players, p => p.turns || 0), skipped: Uint8Array.from(g.players, p => p.skipped ? 1 : 0),
    drops: g.drops || 0, swapped: !!g.swapped, pie: g.pie || 0,
    P: g.players.length, turn: g.turn, winner: g.winner,
    wrap: !!mods.wrap, bombs: !!mods.bombs, gold: !!mods.gold, fort: !!mods.fort, shrink: !!mods.shrink,
    moves: g.moves || 0, ring: g.ring || 0, shrinkAt: g.shrinkAt || 0, topo: topology(g.size, !!mods.wrap),
  };
}
const copy = p => ({ ...p, o: p.o.slice(), n: p.n.slice(), t: p.t.slice(), moved: p.moved.slice(), out: p.out.slice(),
  first: p.first.slice(), firstAt: p.firstAt.slice(), turns: p.turns.slice(), skipped: p.skipped.slice() });

// The pie rule (rules.js OPENERS): the first player's second drop is the other's first blob, then the
// other picks a colour.
const cutting = p => p.pie === 1 && p.drops === 1, choosing = p => p.pie === 1 && p.drops === 2;
export function canPlay(p, i) {
  if (p.winner !== -1 || p.out[p.turn] || p.t[i] === ROCK || choosing(p)) return false;
  return p.moved[p.turn] && !cutting(p) ? p.o[i] === p.turn : p.o[i] === -1;
}
// rules.js OPENERS as moves past the squares: N swaps colours, N + 1 keeps them, N + 2 skips (same
// conditions as there, and tools/cpp/chainpop.cpp's order).
const OPENER_TYPES = ["swap", "keep", "skip"];
const SWAP = p => p.N, KEEP = p => p.N + 1, SKIP = p => p.N + 2;
function canSkip(p) {
  const me = p.turn;
  if (p.P <= 2 || !p.moved[me] || p.turns[me] !== 1 || p.skipped[me]) return false;
  for (let k = 0; k < p.P; k++) if (k !== me && !p.out[k] && p.firstAt[k] > p.firstAt[me] && diagonal(p.size, p.wrap, p.first[k], p.first[me])) return true;
  return false;
}
export function moves(p) {
  const out = [];
  for (let i = 0; i < p.N; i++) if (canPlay(p, i)) out.push(i);
  if (p.winner === -1 && choosing(p)) out.push(SWAP(p), KEEP(p));
  if (p.winner === -1 && canSkip(p)) out.push(SKIP(p));
  return out;
}

function land(p, k, seat, per) {
  const { o, n } = p;
  if (p.fort && o[k] >= 0 && o[k] !== seat && n[k] >= Math.max(2, p.popAt - 1)) { n[k] = Math.max(1, n[k] - per); return; }
  n[k] += per;
  o[k] = seat;
}
// The cells a bomb takes, in rules.js's order: the 3×3 around it, row by row.
function blast(p, b) {
  const s = p.size, r = Math.floor(b / s), c = b % s, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    let rr = r + dr, cc = c + dc;
    if (p.wrap) { rr = (rr + s) % s; cc = (cc + s) % s; } else if (rr < 0 || cc < 0 || rr >= s || cc >= s) continue;
    const k = rr * s + cc;
    if (p.t[k] !== ROCK && !out.includes(k)) out.push(k);
  }
  return out;
}
const counts = p => { const c = new Int16Array(p.P); for (let i = 0; i < p.N; i++) if (p.o[i] >= 0) c[p.o[i]]++; return c; };
function settle(p) {
  const c = counts(p);
  let alive = 0, last = -1;
  for (let k = 0; k < p.P; k++) {
    if (!p.out[k] && p.moved[k] && c[k] === 0) p.out[k] = 1;
    if (!p.out[k]) { alive++; last = k; }
  }
  if (alive <= 1) { p.winner = alive ? last : -2; return true; }
  return false;
}
function advance(p) {
  for (let k = 1; k <= p.P; k++) {
    const t = (p.turn + k) % p.P;
    if (p.out[t]) continue;
    if (!p.moved[t] && !p.o.includes(-1)) { p.out[t] = 1; if (settle(p)) return; continue; }
    p.turn = t;
    if (p.gold) {
      const x = p.t.indexOf(GOLD);
      if (x >= 0 && p.o[x] === t && p.n[x] < p.popAt - 1) p.n[x]++;
    }
    return;
  }
}

let stamp = 0, marks = new Int32Array(256);
// The position after the player on turn plays cell i (one of moves(p)).
export function play(p0, i) {
  const p = copy(p0), seat = p.turn, { o, n, t, N, popAt, per, spent } = p, { nb, count } = p.topo;
  if (i === SWAP(p)) {
    for (let j = 0; j < N; j++) if (o[j] >= 0) o[j] = 1 - o[j];
    [p.first[0], p.first[1]] = [p.first[1], p.first[0]];
    [p.firstAt[0], p.firstAt[1]] = [p.firstAt[1], p.firstAt[0]];
    p.swapped = true;
    p.pie = 2;
    return p;
  }
  if (i === KEEP(p)) { p.pie = 2; advance(p); return p; }
  if (i === SKIP(p)) { p.skipped[seat] = 1; advance(p); return p; }
  const owner = cutting(p) ? 1 - seat : seat;
  if (!p.moved[owner]) { o[i] = owner; n[i] = popAt - 1; p.moved[owner] = 1; p.first[owner] = i; p.firstAt[owner] = ++p.drops; } else n[i]++;
  p.turns[owner]++;
  if (marks.length < N) marks = new Int32Array(N);
  const full = [], hit = [];
  for (let guard = 0; guard < 2000; guard++) {
    full.length = 0;
    for (let j = 0; j < N; j++) if (n[j] >= popAt) full.push(j);
    if (!full.length) break;
    hit.length = 0;
    stamp++;
    for (const j of full) {
      n[j] -= spent;
      if (n[j] === 0) o[j] = -1;
      for (let q = 0; q < count[j]; q++) {
        const k = nb[j * 4 + q];
        if (t[k] === ROCK) continue;
        land(p, k, seat, per);
        if (marks[k] !== stamp) { marks[k] = stamp; hit.push(k); }
      }
    }
    if (p.bombs) {
      const boom = hit.filter(k => t[k] === BOMB);
      for (const b of boom) { t[b] = 0; for (const k of blast(p, b)) land(p, k, seat, 1); }
    }
    if (settle(p)) break;
  }
  if (p.winner === -1 && p.shrink) {
    p.moves++;
    if (p.moves >= p.shrinkAt && p.size - 2 * (p.ring + 1) >= 2) {
      for (let j = 0; j < N; j++) if (p.topo.ring[j] === p.ring) { o[j] = -1; n[j] = 0; t[j] = ROCK; }
      p.ring++;
      let alive = 0;
      for (let k = 0; k < p.P; k++) if (!p.out[k]) alive++;
      p.shrinkAt = p.moves + SHRINK_ROUNDS * alive;
    }
  }
  settle(p);
  if (p.winner === -1 && !cutting(p)) advance(p);
  return p;
}

// What the engine needs to know about a position.
export const turn = p => p.winner === -1 ? p.turn : -1;
// Settled for `me`: 1 won, -1 lost or out, 0 nobody left; null while it's still open.
export function result(p, me) {
  if (p.winner === me) return 1;
  if (p.winner === -2) return 0;
  if (p.winner !== -1 || p.out[me]) return -1;
  return null;
}
// Each cell is mixed on its own and the mixes XORed together, so the C++ engine can keep the cells'
// share up to date as they change instead of going over the board at every position.
const fmix = h => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return h ^ h >>> 16; };
export function hash(p) {
  let ca = 0, cb = 0;
  for (let i = 0; i < p.N; i++) {
    const v = ((p.o[i] + 1) | (p.n[i] << 5) | (p.t[i] << 13)) + i * 0x10000;
    ca ^= fmix(v); cb ^= fmix(v + 0x9e3779b9);
  }
  let a = Math.imul(0x811c9dc5 ^ p.turn ^ ca, 16777619), b = Math.imul(0x9e3779b9 ^ (p.turn * 31) ^ cb, 0x5bd1e995);
  b ^= b >>> 15;
  for (let k = 0; k < p.P; k++) { a = Math.imul(a ^ (p.moved[k] | p.out[k] << 1 | p.skipped[k] << 2 | Math.min(p.turns[k], 2) << 3), 16777619); }
  if (p.swapped) a = Math.imul(a ^ 0x5a5a, 16777619);
  if (p.pie) a = Math.imul(a ^ (0x3c00 + p.pie), 16777619);
  return [a >>> 0, b >>> 0];
}

// What a board looks like to player `me`, as numbers the heuristic weighs and a network learns from.
// Per player (each a share of the board, so any board size reads alike):
const PER_PLAYER = ["cells", "dots", "ready", "threatened", "safeReady", "attacks", "readyLinks", "edges", "alive", "moved"];
function stats(p) {
  const { o, n, t, N, popAt, P } = p, { nb, count } = p.topo;
  const s = Array.from({ length: P }, () => new Float32Array(PER_PLAYER.length));
  let playable = 0;
  for (let i = 0; i < N; i++) {
    if (t[i] !== ROCK) playable++;
    const q = o[i];
    if (q < 0) continue;
    const f = s[q], ready = n[i] >= popAt - 1;
    let threat = false, enemies = 0, links = 0;
    for (let j = 0; j < count[i]; j++) {
      const k = nb[i * 4 + j];
      if (t[k] === ROCK) continue;
      const ok = o[k];
      if (ok >= 0 && ok !== q) { enemies++; if (n[k] >= popAt - 1) threat = true; }
      else if (ok === q && ready && n[k] >= popAt - 1) links++;
    }
    f[0]++; f[1] += n[i];
    if (ready) f[2]++;
    if (threat) f[3] += n[i]; else if (ready) f[4]++;
    if (ready) f[5] += enemies;
    f[6] += links;
    if (count[i] < 4) f[7]++;
  }
  const m = Math.max(1, playable);
  for (let q = 0; q < P; q++) {
    const f = s[q];
    f[0] /= m; f[1] /= m * Math.max(1, popAt - 1); f[2] /= m; f[3] /= m * Math.max(1, popAt - 1); f[4] /= m; f[5] /= 4 * m; f[6] /= 4 * m; f[7] /= m;
    f[8] = p.out[q] ? 0 : 1; f[9] = p.moved[q];
  }
  return { s, playable };
}
const size = f => f[0] + f[1];
function strongestOther(p, s, me) {
  let best = -1;
  for (let q = 0; q < p.P; q++) if (q !== me && !p.out[q] && (best < 0 || size(s[q]) > size(s[best]))) best = q;
  return best;
}

// The hand-written evaluation: me against the strongest other player, from -1 (lost) to 1 (won).
// Owning dots that are safe and ready to burst is good; owning dots next to an enemy ready to burst
// is bad (they go next time it bursts); being on turn with a ready blob next to an enemy is good.
// The weights started hand-picked and were tuned in play, a few at a time, each change kept only if it
// won over thousands of 50 ms games: together they beat the old weights by 38 Elo over 20,000 games (W[6]
// ended at 0: blob links add nothing once the rest is counted).
// TURN weighs being on turn with a ready blob next to an enemy.
const W = [1.2, 0.8, 0.2, -1.8, 0.35, 0.6, 0, 0.05], TURN = 1.2;
export function evaluate(p, me) {
  const { s } = stats(p), opp = strongestOther(p, s, me);
  if (opp < 0) return 0.9;
  const a = s[me], b = s[opp];
  let v = 0;
  for (let k = 0; k < W.length; k++) v += W[k] * (a[k] - b[k]);
  v += (p.turn === me ? 1 : -1) * TURN * (p.turn === me ? a[5] : b[5]);
  // Before anyone has a blob, nothing is decided.
  if (!a[9] || !b[9]) v *= 0.5;
  return tanh(4 * v) * 0.9;
}

// What the counts above can't show: ready cells that touch burst together, one setting off the next.
// Per player, each a share of the board like the counts:
//   chain    the largest group of touching ready cells
//   capture  the most enemy dots one burst takes: those in enemy cells next to the group it sets off
// (cells it captures that are ready burst on in turn; the search sees that, these don't).
const CHAIN = ["chain", "capture"];
let group = new Int32Array(0), seen = new Int32Array(0), stack = new Int32Array(0);
function chains(p, playable) {
  const { o, n, N, popAt, P } = p, { nb, count } = p.topo, ready = i => n[i] >= popAt - 1;
  if (group.length < N) { group = new Int32Array(N); seen = new Int32Array(N); stack = new Int32Array(N); }
  group.fill(0, 0, N); seen.fill(0, 0, N);
  const c = Array.from({ length: P }, () => new Float32Array(CHAIN.length));
  let id = 0;
  for (let i = 0; i < N; i++) {
    const q = o[i];
    if (q < 0 || group[i] || !ready(i)) continue;
    let top = 0, cells = 0, dots = 0;
    group[i] = ++id; stack[top++] = i;
    while (top) {
      const j = stack[--top];
      cells++;
      for (let e = 0; e < count[j]; e++) {
        const k = nb[j * 4 + e], ok = o[k];
        if (ok === q) { if (!group[k] && ready(k)) { group[k] = id; stack[top++] = k; } }
        else if (ok >= 0 && seen[k] !== id) { seen[k] = id; dots += n[k]; }
      }
    }
    const f = c[q];
    if (cells > f[0]) f[0] = cells;
    if (dots > f[1]) f[1] = dots;
  }
  const m = Math.max(1, playable);
  for (const f of c) { f[0] /= m; f[1] /= m * Math.max(1, popAt - 1); }
  return c;
}

// The network's inputs: my numbers, the strongest other player's, everyone else's added up, then the
// game around us. Changing this list means retraining: bump FEATURES so old networks are refused.
export const FEATURES = "chainpop-v2";
const PER = [...PER_PLAYER, ...CHAIN];
export const FEATURE_NAMES = [
  ...PER.map(k => "me." + k), ...PER.map(k => "top." + k), ...PER.map(k => "rest." + k),
  "players", "alive", "popAt", "size", "rock", "empty", "meToMove", "topToMove", "pliesToMe",
  "wrap", "bombs", "gold", "fort", "shrink", "shrinkSoon",
];
export function features(p, me) {
  const { s, playable } = stats(p), c = chains(p, playable), opp = strongestOther(p, s, me), L = PER.length;
  const x = new Float32Array(FEATURE_NAMES.length);
  // Player q's numbers added into x from `at`.
  const add = (q, at) => { for (const f of [s[q], c[q]]) for (let k = 0; k < f.length; k++) x[at++] += f[k]; };
  add(me, 0);
  if (opp >= 0) add(opp, L);
  let alive = 0, empty = 0;
  for (let q = 0; q < p.P; q++) {
    if (!p.out[q]) alive++;
    if (q !== me && q !== opp) add(q, 2 * L);
  }
  for (let i = 0; i < p.N; i++) if (p.o[i] < 0 && p.t[i] !== ROCK) empty++;
  let plies = 0;
  for (let k = 0, q = p.turn; k < p.P && q !== me; k++, q = (q + 1) % p.P) if (!p.out[q]) plies++;
  x.set([p.P / 12, alive / p.P, p.popAt / 8, p.size / 15, 1 - playable / p.N, empty / Math.max(1, playable),
    p.turn === me ? 1 : 0, p.turn === opp ? 1 : 0, plies / p.P,
    +p.wrap, +p.bombs, +p.gold, +p.fort, +p.shrink, p.shrink ? Math.max(0, 1 - (p.shrinkAt - p.moves) / (SHRINK_ROUNDS * p.P)) : 0], 3 * L);
  return x;
}

// Search tries likely moves first, so it can skip the rest sooner: bursts that reach an enemy, then
// other bursts, then the rest.
export function order(p, list) {
  const { o, n, popAt } = p, { nb, count } = p.topo, score = new Map();
  for (const i of list) {
    let v = n[i] >= popAt - 1 ? 2 : 0;
    if (v) for (let q = 0; q < count[i]; q++) { const k = nb[i * 4 + q]; if (o[k] >= 0 && o[k] !== p.turn) { v += 2 + (n[k] >= popAt - 1 ? 2 : 0); } }
    score.set(i, v);
  }
  return list.sort((x, y) => score.get(y) - score.get(x));
}

// The moves worth searching past the depth limit: bursts that reach an enemy, in moves() order.
export function noisy(p) {
  const { o, n, popAt } = p, { nb, count } = p.topo;
  return moves(p).filter(i => n[i] >= popAt - 1 && Array.from({ length: count[i] }, (_, q) => nb[i * 4 + q]).some(k => o[k] >= 0 && o[k] !== p.turn));
}

// The hook games/index.js documents.
export const ai = {
  encode, moves, play, turn, result, hash, evaluate, order, noisy, features, FEATURES, FEATURE_NAMES,
  // The same search compiled from tools/cpp/chainpop.cpp, several times faster.
  engine: () => import("./engine.js").then(m => m.load()),
  // Moves past the squares are rules.js OPENERS. Review positions come from encode(), which knows N.
  action: (cell, p) => p && cell >= p.N ? { type: OPENER_TYPES[cell - p.N] } : { type: "pop", cell },
  moveOf: (a, p) => !a ? null : a.type === "pop" ? a.cell : p && OPENER_TYPES.includes(a.type) ? p.N + OPENER_TYPES.indexOf(a.type) : null,
  // A square's name in review: column letter, row number from the top ("C4").
  describe: (cell, p) => cell >= p.N ? tr(OPENERS.find(r => r.type === OPENER_TYPES[cell - p.N]).word) : String.fromCharCode(65 + cell % p.size) + (Math.floor(cell / p.size) + 1),
  // Trained networks, each one entry (tools/train.mjs writes the file), e.g.
  //   { id: "v1", name: "Network v1", url: new URL("./nets/v1.json", import.meta.url).href }
  nets: [],
  // The games self-play and the arena (tools/) play: mostly the usual set-up, sometimes another
  // board size, pop count or a few modifiers, so a network learns the variants people pick too.
  training: {
    // `players` fixes the seat count (the arena does); otherwise it varies like real tables.
    newGame(rand, players) {
      const n = players || [2, 2, 2, 2, 3, 3, 4, 4, 5, 6][Math.floor(rand() * 10)], st = {};
      if (rand() < 0.3) st.size = 4 + Math.floor(rand() * 6);
      if (rand() < 0.2) st.popAt = 3 + Math.floor(rand() * 3);
      if (rand() < 0.15) st.randomStart = 1;
      for (const m of MODS) if (rand() < 0.08) st[m.key] = 1;
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })), st, k => Math.floor(rand() * k));
    },
  },
};
