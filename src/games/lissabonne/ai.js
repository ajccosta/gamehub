// Lissabonne: the computer players' hook (see games/index.js). The search plays a fast copy of the
// rules: tiles go into a small hash table by square, and every feature of every tile is a node in a
// union-find, whose roots keep what the area has (tiles, shields, open edges, followers per player).
//
// The computer doesn't read the shuffled pile: it counts which tiles are still unseen, and the next
// draw is a chance node over those, each as likely as its count. A turn is two moves, placing the
// tile and then the follower; a position waiting for the follower is valued by the mover's best
// choice, so even a one-move look sees followers. The value is each player's points so far plus what
// their open areas should bring (a city's chance of being finished falls with its open edges and the
// tiles left), measured against the best rival.
import { TILES, START, FOLLOWERS, newGame } from "./rules.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("lissabonne");

const LETTERS = Object.keys(TILES), KI = Object.fromEntries(LETTERS.map((k, i) => [k, i])), K = LETTERS.length;
const FIELD = 0, ROAD = 1, CITY = 2, CLOISTER = 3, TYPE = { field: FIELD, road: ROAD, city: CITY, cloister: CLOISTER };
const ON = [() => tx("follower on the field"), () => tx("follower on the road"), () => tx("follower on the city"), () => tx("follower on the cloister")];
// Per kind: its features {t, shield, cities}, and per turn which feature is at each of the 12 positions.
const FEAT = LETTERS.map(k => TILES[k].features.map(f => ({ t: TYPE[f.t], shield: f.shield ? 1 : 0, cities: f.cities || [] })));
const OWN = LETTERS.map(k => [0, 1, 2, 3].map(r => Array.from({ length: 12 }, (_, q) => TILES[k].owner[(q - 3 * r + 12) % 12])));
const SIDE = LETTERS.map((_, k) => [0, 1, 2, 3].map(r => [0, 1, 2, 3].map(d => FEAT[k][OWN[k][r][d * 3 + 1]].t)));
const COUNT = LETTERS.map(k => TILES[k].count - (k === START ? 1 : 0));
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const AROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const MAXC = 73, NODES = MAXC * 8, W = 160, C = 80, SLOTS = 256;
const PLACE = 0, FOLLOW = 1e6;

// ---- The position -------------------------------------------------------------------------------
const mix = v => { v = Math.imul(v ^ (v >>> 16), 0x45d9f3b); v = Math.imul(v ^ (v >>> 16), 0x45d9f3b); return v ^ (v >>> 16); };
function empty(n, farmers) {
  return {
    n, turn: 0, phase: 0, tile: -1, placed: -1, farmers, done: false, deckLeft: 0, h1: 0, h2: 0,
    left: new Int8Array(n), score: new Int16Array(n), out: new Uint8Array(n), pile: new Int8Array(K),
    nc: 0, ck: new Int8Array(MAXC), cr: new Int8Array(MAXC), cx: new Int16Array(MAXC), cy: new Int16Array(MAXC),
    cm: new Int8Array(MAXC).fill(-1), cs: new Int8Array(MAXC), slot: new Int32Array(SLOTS), sc: new Uint8Array(SLOTS),
    par: new Int16Array(NODES), open: new Int8Array(NODES), parts: new Int16Array(NODES), shields: new Int16Array(NODES),
    men: new Uint8Array(NODES * n), menAll: new Uint8Array(NODES),
  };
}
function copy(p) {
  const q = { ...p };
  for (const k of ["left", "score", "out", "pile", "ck", "cr", "cx", "cy", "cm", "cs", "slot", "sc", "par", "open", "parts", "shields", "men", "menAll"]) q[k] = p[k].slice();
  return q;
}
// The cell at a square, or -1: an open-addressed table keyed by the square.
const sq = (x, y) => (x + C) * W + (y + C) + 1;
function cellAt(p, x, y) {
  const s = sq(x, y);
  for (let i = Math.imul(s, 0x9e3779b1) >>> 24; p.slot[i]; i = (i + 1) & (SLOTS - 1)) if (p.slot[i] === s) return p.sc[i];
  return -1;
}
function setCell(p, x, y, c) {
  let i = Math.imul(sq(x, y), 0x9e3779b1) >>> 24;
  while (p.slot[i]) i = (i + 1) & (SLOTS - 1);
  p.slot[i] = sq(x, y); p.sc[i] = c;
}
const find = (p, a) => { const par = p.par; while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
function union(p, a, b) {
  a = find(p, a); b = find(p, b);
  if (a === b) return a;
  p.par[b] = a;
  p.open[a] += p.open[b]; p.parts[a] += p.parts[b]; p.shields[a] += p.shields[b]; p.menAll[a] += p.menAll[b];
  for (let s = 0; s < p.n; s++) p.men[a * p.n + s] += p.men[b * p.n + s];
  return a;
}
const toggle = (p, v) => { p.h1 ^= mix(v); p.h2 ^= mix(v ^ 0x5bd1e995); };

const fits = (p, k, x, y, r) => {
  if (cellAt(p, x, y) >= 0) return false;
  let touches = false;
  for (let d = 0; d < 4; d++) {
    const n = cellAt(p, x + DIRS[d][0], y + DIRS[d][1]);
    if (n < 0) continue;
    touches = true;
    if (SIDE[k][r][d] !== SIDE[p.ck[n]][p.cr[n]][(d + 2) % 4]) return false;
  }
  return touches;
};
// The empty squares beside the map.
function frontier(p) {
  const seen = new Set(), out = [];
  for (let c = 0; c < p.nc; c++) for (const [dx, dy] of DIRS) {
    const x = p.cx[c] + dx, y = p.cy[c] + dy, s = sq(x, y);
    if (!seen.has(s) && cellAt(p, x, y) < 0) { seen.add(s); out.push([x, y]); }
  }
  return out;
}

// Lay tile k, turned r, at (x, y): new nodes, joined across every edge to the neighbours' features.
function lay(p, k, x, y, r) {
  const c = p.nc++, base = c * 8;
  p.ck[c] = k; p.cr[c] = r; p.cx[c] = x; p.cy[c] = y; p.cm[c] = -1;
  setCell(p, x, y, c);
  toggle(p, (sq(x, y) << 7) | (k << 2) | r);
  FEAT[k].forEach((f, i) => { const v = base + i; p.par[v] = v; p.open[v] = 0; p.parts[v] = 1; p.shields[v] = f.shield; p.menAll[v] = 0; for (let s = 0; s < p.n; s++) p.men[v * p.n + s] = 0; });
  for (let d = 0; d < 4; d++) {
    const n = cellAt(p, x + DIRS[d][0], y + DIRS[d][1]), mid = OWN[k][r][d * 3 + 1], t = FEAT[k][mid].t;
    if (n < 0) { if (t === ROAD || t === CITY) p.open[find(p, base + mid)]++; continue; }
    for (let i = 0; i < 3; i++) union(p, base + OWN[k][r][d * 3 + i], n * 8 + OWN[p.ck[n]][p.cr[n]][((d + 2) % 4) * 3 + 2 - i]);
    if (t === ROAD || t === CITY) p.open[find(p, base + mid)]--;
  }
  return c;
}
const near = (p, c) => { let n = 0; for (const [dx, dy] of AROUND) if (cellAt(p, p.cx[c] + dx, p.cy[c] + dy) >= 0) n++; return n; };
// The tiles an area spans (a tile whose two features meet around a loop counts once).
function tilesOf(p, root) {
  let n = 0;
  for (let c = 0; c < p.nc; c++) for (let f = 0; f < FEAT[p.ck[c]].length; f++) if (find(p, c * 8 + f) === root) { n++; break; }
  return n;
}
// The finished cities a field borders, and the open ones.
function bordering(p, root) {
  const cities = new Set();
  for (let c = 0; c < p.nc; c++) FEAT[p.ck[c]].forEach((f, i) => {
    if (f.t === FIELD && find(p, c * 8 + i) === root) for (const ci of f.cities) cities.add(find(p, c * 8 + ci));
  });
  return cities;
}
function owners(p, root) {
  let most = 0;
  for (let s = 0; s < p.n; s++) most = Math.max(most, p.men[root * p.n + s]);
  const who = [];
  if (most) for (let s = 0; s < p.n; s++) if (p.men[root * p.n + s] === most) who.push(s);
  return who;
}
function lift(p, root) {
  for (let c = 0; c < p.nc; c++) if (p.cm[c] >= 0 && find(p, c * 8 + p.cm[c]) === root) {
    toggle(p, (1 << 24) | ((c * 8 + p.cm[c]) << 3) | p.cs[c]);
    p.left[p.cs[c]]++; p.cm[c] = -1;
  }
  p.menAll[root] = 0;
  for (let s = 0; s < p.n; s++) p.men[root * p.n + s] = 0;
}
const award = (p, root, pts) => { for (const s of owners(p, root)) p.score[s] += pts; };
const alive = p => { const l = []; for (let s = 0; s < p.n; s++) if (!p.out[s]) l.push(s); return l; };

// The features of the tile just laid that can take a follower.
function claimable(p) {
  const c = p.placed, out = [];
  FEAT[p.ck[c]].forEach((f, i) => { if (!p.menAll[find(p, c * 8 + i)] && (f.t !== FIELD || p.farmers)) out.push(i); });
  return out;
}
// Score what the tile finished, hand the turn on, and wait for the next draw (or end the game).
function endTurn(p) {
  const c = p.placed, roots = new Set();
  FEAT[p.ck[c]].forEach((_, i) => roots.add(find(p, c * 8 + i)));
  for (const [dx, dy] of [[0, 0], ...AROUND]) {
    const n = cellAt(p, p.cx[c] + dx, p.cy[c] + dy);
    if (n >= 0) FEAT[p.ck[n]].forEach((f, i) => { if (f.t === CLOISTER) roots.add(n * 8 + i); });
  }
  for (const root of roots) {
    if (!p.menAll[root]) continue;
    const t = FEAT[p.ck[root >> 3]][root & 7].t;
    if (t === CITY && !p.open[root]) award(p, root, 2 * (tilesOf(p, root) + p.shields[root]));
    else if (t === ROAD && !p.open[root]) award(p, root, tilesOf(p, root));
    else if (t === CLOISTER && near(p, root >> 3) === 8) award(p, root, 9);
    else continue;
    lift(p, root);
  }
  const live = alive(p);
  p.turn = live.find(s => s > p.turn) ?? live[0];
  p.phase = 0; p.tile = -1; p.placed = -1;
  if (!p.deckLeft) finish(p);
}
// The pile ran out: unfinished roads, cities and cloisters score what they have, then the fields.
function finish(p) {
  const roots = [];
  for (let c = 0; c < p.nc; c++) for (let i = 0; i < FEAT[p.ck[c]].length; i++) { const v = c * 8 + i; if (p.par[v] === v && p.menAll[v]) roots.push(v); }
  for (const root of roots) {
    const t = FEAT[p.ck[root >> 3]][root & 7].t;
    if (t === ROAD) award(p, root, tilesOf(p, root));
    else if (t === CITY) award(p, root, tilesOf(p, root) + p.shields[root]);
    else if (t === CLOISTER) award(p, root, 1 + near(p, root >> 3));
  }
  for (const root of roots) if (FEAT[p.ck[root >> 3]][root & 7].t === FIELD)
    award(p, root, 3 * [...bordering(p, root)].filter(ci => !p.open[ci]).length);
  p.done = true; p.phase = 2;
}

// ---- The hook -----------------------------------------------------------------------------------
export function encode(g) {
  const p = empty(g.players.length, g.farmers ? 1 : 0);
  for (let k = 0; k < K; k++) p.pile[k] = COUNT[k];
  for (const [at, cell] of Object.entries(g.board)) {
    const [x, y] = at.split(",").map(Number), c = lay(p, KI[cell.k], x, y, cell.r);
    if (at !== "0,0") p.pile[KI[cell.k]]--;
    if (at === g.placed) p.placed = c;
  }
  for (const [at, cell] of Object.entries(g.board)) if (cell.m) {
    const [x, y] = at.split(",").map(Number), c = cellAt(p, x, y), root = find(p, c * 8 + cell.m.f);
    p.cm[c] = cell.m.f; p.cs[c] = cell.m.s; p.men[root * p.n + cell.m.s]++; p.menAll[root]++;
    toggle(p, (1 << 24) | ((c * 8 + cell.m.f) << 3) | cell.m.s);
  }
  g.players.forEach((q, s) => { p.left[s] = q.left; p.score[s] = q.score; p.out[s] = q.out ? 1 : 0; });
  p.turn = g.turn; p.done = !!g.done; p.phase = g.done ? 2 : g.phase === "follow" ? 1 : 0;
  p.tile = g.tile ? KI[g.tile] : -1;
  if (p.tile >= 0) p.pile[p.tile]--;
  p.deckLeft = g.deck.length;
  return p;
}

export const turn = p => p.done ? -1 : p.turn;
export function moves(p) {
  if (p.done) return [];
  if (p.phase === 1) return [-1, ...(p.left[p.turn] ? claimable(p) : [])].map(f => FOLLOW + f + 1);
  if (p.tile < 0) return [];
  const out = [];
  for (const [x, y] of frontier(p)) for (let r = 0; r < 4; r++) if (fits(p, p.tile, x, y, r)) out.push(PLACE + sq(x, y) * 4 + r);
  return out;
}
const square = m => { const s = Math.floor(m / 4) - 1; return [Math.floor(s / W) - C, s % W - C, m % 4]; };
export function play(p, m) {
  const q = copy(p);
  if (m >= FOLLOW) {
    const f = m - FOLLOW - 1, c = q.placed;
    if (f >= 0) {
      const root = find(q, c * 8 + f);
      q.cm[c] = f; q.cs[c] = q.turn; q.left[q.turn]--; q.men[root * q.n + q.turn]++; q.menAll[root]++;
      toggle(q, (1 << 24) | ((c * 8 + f) << 3) | q.turn);
    }
    endTurn(q);
    return q;
  }
  const [x, y, r] = square(m);
  q.placed = lay(q, q.tile, x, y, r);
  q.tile = -1; q.phase = 1;
  if (!q.left[q.turn] || !claimable(q).length) endTurn(q);
  return q;
}
// The next draw: every unseen kind that fits somewhere, as likely as its count. A kind that fits
// nowhere would be put aside and another drawn, so it's left out.
export function chance(p) {
  if (p.done || p.phase !== 0 || p.tile >= 0) return null;
  const spots = frontier(p), ok = [];
  let total = 0;
  for (let k = 0; k < K; k++) if (p.pile[k] > 0 && spots.some(([x, y]) => [0, 1, 2, 3].some(r => fits(p, k, x, y, r)))) { ok.push(k); total += p.pile[k]; }
  if (!ok.length) { const q = copy(p); finish(q); return [[1, q]]; }
  return ok.map(k => { const q = copy(p); q.tile = k; q.pile[k]--; q.deckLeft--; return [p.pile[k] / total, q]; });
}
export function result(p, seat) {
  if (!p.done) return null;
  const live = alive(p), top = Math.max(...live.map(s => p.score[s])), firsts = live.filter(s => p.score[s] === top);
  return !firsts.includes(seat) ? -1 : firsts.length > 1 ? 0 : 1;
}
export function hash(p) {
  let a = p.h1 ^ mix(p.turn * 64 + p.phase * 32 + p.tile + 1), b = p.h2 ^ mix((p.turn * 64 + p.phase * 32 + p.tile + 1) ^ 0x3c6ef372);
  for (let s = 0; s < p.n; s++) { a = Math.imul(a ^ p.score[s], 16777619); b = Math.imul(b ^ (p.score[s] + 977), 0x5bd1e995); }
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// ---- Judging a position -------------------------------------------------------------------------
// How likely an area with `open` open edges is to be finished, with `T` tiles still to come.
const finishes = (open, T) => open ? 0.82 ** open * Math.min(1, T / (4 * open)) : 1;
// Each player's points so far plus what their areas and followers in hand should still bring.
function estimates(p) {
  const est = Array.from(p.score), T = p.deckLeft + (p.tile >= 0 ? 1 : 0);
  if (p.done) return est;
  const fieldCities = new Map();
  for (let c = 0; c < p.nc; c++) FEAT[p.ck[c]].forEach((f, i) => {
    const v = c * 8 + i;
    if (f.t === FIELD) {
      const root = find(p, v);
      if (!p.menAll[root]) return;
      let set = fieldCities.get(root);
      if (!set) fieldCities.set(root, set = new Set());
      for (const ci of f.cities) set.add(find(p, c * 8 + ci));
      return;
    }
    if (p.par[v] !== v || !p.menAll[v]) return;
    let val;
    if (f.t === ROAD) val = p.parts[v] + (p.open[v] ? 0.5 * Math.min(1, T / 10) : 0);
    else if (f.t === CITY) val = (p.parts[v] + p.shields[v]) * (1 + finishes(p.open[v], T)) + (p.open[v] ? Math.min(2, T / 10) : 0);
    else { const n = near(p, c); val = 1 + n + (8 - n) * (1 - Math.exp(-T / (6 * p.n))); }
    for (const s of owners(p, v)) est[s] += val;
  });
  for (const [root, cities] of fieldCities) {
    let val = 0;
    for (const ci of cities) val += 3 * finishes(p.open[ci], T);
    for (const s of owners(p, root)) est[s] += val;
  }
  const spare = Math.min(3, 0.25 * T / p.n);
  for (let s = 0; s < p.n; s++) est[s] += p.left[s] * spare;
  return est;
}
const tanh = Math.tanh, MARGIN = 60;
function judge(p, est, me) {
  let rival = -Infinity;
  for (let s = 0; s < p.n; s++) if (s !== me && !p.out[s]) rival = Math.max(rival, est[s]);
  if (rival === -Infinity) return 0.9;
  const d = est[me] - rival, T = p.deckLeft + (p.tile >= 0 ? 1 : 0);
  return 0.6 * tanh(d / (2 * Math.sqrt(T + 4) + 3)) + 0.35 * tanh(d / MARGIN);
}
// A position waiting for a follower is worth the mover's best choice. The positions a draw leads to
// differ only in the tile drawn, which the value ignores: the last answer is kept for them.
let memo = { a: 0, b: 0, me: -1, v: 0 };
export function evaluate(p, me) {
  if (p.phase === 1) {
    let best = null, bestV = -Infinity;
    for (const m of moves(p)) { const q = play(p, m), v = judge(q, estimates(q), p.turn); if (v > bestV) { bestV = v; best = q; } }
    return evaluate(best, me);
  }
  const [a, b] = hash({ ...p, tile: -1 });
  if (memo.a === a && memo.b === b && memo.me === me) return memo.v;
  const v = p.done ? judge(p, Array.from(p.score), me) : judge(p, estimates(p), me);
  memo = { a, b, me, v };
  return v;
}

// Promising first: snug squares (more neighbours) and followers before none.
export function order(p, list) {
  if (p.phase === 1) return list.slice().reverse();
  const snug = m => { const [x, y] = square(m); let n = 0; for (const [dx, dy] of DIRS) if (cellAt(p, x + dx, y + dy) >= 0) n++; return n; };
  return list.map(m => [snug(m), m]).sort((u, v) => v[0] - u[0]).map(e => e[1]);
}

export const FEATURES = "lissabonne-v1";
export const FEATURE_NAMES = ["me.estimate", "rival.estimate", "me.score", "rival.score", "tilesLeft", "me.followers", "rival.followers", "players", "meToMove"];
export function features(p, me) {
  const est = estimates(p);
  let r = -1;
  for (let s = 0; s < p.n; s++) if (s !== me && !p.out[s] && (r < 0 || est[s] > est[r])) r = s;
  if (r < 0) r = me;
  return Float32Array.from([est[me] / 100, est[r] / 100, p.score[me] / 100, p.score[r] / 100, p.deckLeft / 72,
    p.left[me] / FOLLOWERS, p.left[r] / FOLLOWERS, p.n / 5, p.turn === me ? 1 : 0]);
}

export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, order, features, FEATURES, FEATURE_NAMES,
  action(m) {
    if (m >= FOLLOW) return { type: "follow", f: m - FOLLOW - 1 };
    const [x, y, r] = square(m);
    return { type: "place", x, y, r };
  },
  moveOf(a, p) {
    if (!a) return null;
    if (a.type === "follow" && Number.isInteger(a.f)) return FOLLOW + a.f + 1;
    if (a.type === "place" && [a.x, a.y, a.r].every(Number.isInteger)) return PLACE + sq(a.x, a.y) * 4 + a.r;
    return null;
  },
  describe(m, p) {
    if (m >= FOLLOW) {
      const f = m - FOLLOW - 1;
      return f < 0 ? tx("no follower") : ON[FEAT[p.ck[p.placed]][f].t]();
    }
    const [x, y, r] = square(m);
    const v = { tile: p.tile >= 0 ? LETTERS[p.tile] : "?", x, y, deg: r * 90 };
    return r ? tx("tile {tile} at {x},{y}, turned {deg}°", v) : tx("tile {tile} at {x},{y}", v);
  },
  temperature: 0.1, // a point is a small step in the value: the levels pick more tightly than in games of capture
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players || 2 + Math.floor(rand() * 3);
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })),
        { farmers: 1, length: rand() < 0.5 ? 40 : 72 }, k => Math.floor(rand() * k));
    },
  },
};
