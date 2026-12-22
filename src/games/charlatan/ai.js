// Charlatan's computer player: the `ai` hook the search engine (src/ai/search.js) plays through.
//
// Islands don't touch, so a turn is a solitaire: what to keep, when to stop rolling, what to build,
// trade or call a knight for. The dice part is solved outright, like Yahtzee: for the island as it
// stands, every final roll is worth its best build plan (plan()), and working back from there gives
// the worth of every set of dice kept with one or two rolls left (turnTable()). A keep is a move
// whose position is already scored by those odds; the builds that follow are searched move by move.
//
// What the rest of the game brings comes from forecast(): each future turn builds the piece that
// gets most points per turn spent, roads towards it included, at the odds of rolling its cost. The
// value of a position is my expected final total against the best rival's, through tanh with a
// spread that shrinks as the turns run out: behind, a long shot is worth more than its average; ahead,
// a safe build is.
import { RES, RES_INFO, MAP, KNIGHTS, BUILDINGS, MAX_ROLLS, newGame } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("charlatan");

const GOLD = 5, FACES = 6, DICE = 6, TRADE = 2;
const bit = i => 1 << i;
const ones = x => { let n = 0; for (; x; x &= x - 1) n++; return n; };
const vec = cost => RES.map(r => cost[r] || 0);

// ---- The island as bitmasks ----------------------------------------------------------------------
const POINTS = Object.keys(MAP.points), at = v => POINTS.indexOf(v);
const ENDS = MAP.roads.map(([a, b]) => [at(a), at(b)]), START = bit(at(MAP.start));
// Every piece in one list: roads, spots, knights. A move or a plan names a piece by its index here.
const PIECES = [
  ...MAP.roads.map((_, id) => ({ kind: "road", id, cost: vec(BUILDINGS.road.cost), points: 1 })),
  ...MAP.spots.map((s, id) => ({ kind: "spot", id, cost: vec(BUILDINGS[s.kind].cost), points: s.value,
    at: at(s.at), before: MAP.spots.reduce((m, o, j) => o.kind === s.kind && o.value < s.value ? m | bit(j) : m, 0) })),
  ...KNIGHTS.map((k, id) => ({ kind: "knight", id, cost: vec(BUILDINGS.knight.cost), points: k.value })),
];
const pieceOf = (kind, id) => PIECES.findIndex(p => p.kind === kind && p.id === Number(id));
const MASK = { road: "r", spot: "s", knight: "k" };
const reached = r => { let m = START; ENDS.forEach(([a, b], i) => { if (r & bit(i)) m |= bit(a) | bit(b); }); return m; };
const built = (isl, P) => (isl[MASK[P.kind]] & bit(P.id)) !== 0;
// The same test as rules.js's canPlace, on bitmasks.
function placeable(isl, P) {
  if (built(isl, P)) return false;
  if (P.kind === "road") { const m = reached(isl.r), [a, b] = ENDS[P.id]; return !!(m & (bit(a) | bit(b))); }
  if (P.kind === "spot") return !!(reached(isl.r) & bit(P.at)) && (isl.s & P.before) === P.before;
  return (isl.k & (bit(P.id) - 1)) === bit(P.id) - 1;
}
const withPiece = (isl, P) => ({ ...isl, [MASK[P.kind]]: isl[MASK[P.kind]] | bit(P.id) });
const islandOf = p => ({
  r: p.roads.reduce((m, b, i) => b ? m | bit(i) : m, 0), s: p.spots.reduce((m, b, i) => b ? m | bit(i) : m, 0),
  k: p.knights.reduce((m, b, i) => b ? m | bit(i) : m, 0), u: p.knightUsed.reduce((m, b, i) => b ? m | bit(i) : m, 0),
});
const islKey = isl => `${isl.r},${isl.s},${isl.k},${isl.u}`;

// Paying a cost from a pool of resources (counts by RES), short ones made up first with gold (two for
// one, gold is worth nothing after this turn), then a knight of that resource, then the any-knight.
// Returns [pool, used knights] after paying, or null.
function pay(pool, isl, cost) {
  const left = pool.slice();
  let u = isl.u;
  for (let r = 0; r < GOLD; r++) {
    let short = cost[r] - left[r];
    if (short <= 0) { left[r] -= cost[r]; continue; }
    left[r] = 0;
    while (short > 0 && left[GOLD] >= TRADE) { left[GOLD] -= TRADE; short--; }
    for (let k = 0; short > 0 && k < KNIGHTS.length; k++)
      if (KNIGHTS[k].res === RES[r] && (isl.k & ~u & bit(k))) { u |= bit(k); short--; }
    const wild = KNIGHTS.findIndex(k => k.res === null);
    if (short > 0 && (isl.k & ~u & bit(wild))) { u |= bit(wild); short--; }
    if (short > 0) return null;
  }
  return [left, u];
}

// ---- Dice as multisets ---------------------------------------------------------------------------
// A handful of dice is a count per face, coded base 7 (no face shows more than six times, so adding
// codes adds handfuls). IDX numbers every handful of up to six dice.
const POW = [1, 7, 49, 343, 2401, 16807];
const codeOf = c => c.reduce((a, n, f) => a + n * POW[f], 0);
const countsOf = code => POW.map(p => Math.floor(code / p) % 7);
const HANDS = [], IDX = new Int16Array(7 ** FACES).fill(-1), BY_SIZE = Array.from({ length: DICE + 1 }, () => []);
(function list(f, c, size) {
  if (f === FACES) { const code = codeOf(c); IDX[code] = HANDS.length; HANDS.push(code); BY_SIZE[size].push(code); return; }
  for (let n = 0; size + n <= DICE; n++) { c[f] = n; list(f + 1, c, size + n); }
  c[f] = 0;
})(0, Array(FACES).fill(0), 0);
const FACT = [1, 1, 2, 6, 24, 120, 720];
// Every way n dice can fall, with its chance.
const ROLLS = BY_SIZE.map((list, n) => list.map(code => [countsOf(code).reduce((p, k) => p / FACT[k], FACT[n] / FACES ** n), code]));
// The handfuls one can keep out of six dice: every one inside it, less all of it.
const keeps = new Map();
function keepsOf(code) {
  if (!keeps.has(code)) {
    const c = countsOf(code);
    keeps.set(code, HANDS.filter(k => k !== code && countsOf(k).every((n, f) => n <= c[f])));
  }
  return keeps.get(code);
}

// A turn's dice, solved backwards from the worth of each final six (worth(code)): with r rolls left,
// a handful is worth the best of stopping and of each keep's average over the reroll.
// {V: [stop, 1 roll left, 2 rolls left] by IDX of six dice, E: [_, 1, 2, 3] by IDX of the kept dice}.
function turnTable(worth) {
  const V = [new Float64Array(HANDS.length)], E = [null];
  for (const m of BY_SIZE[DICE]) V[0][IDX[m]] = worth(m);
  for (let r = 1; r <= 3; r++) {
    const e = new Float64Array(HANDS.length);
    for (let s = 0; s < DICE; s++) for (const k of BY_SIZE[s]) {
      if (r === 3 && s) continue;   // the first roll keeps nothing
      let v = 0;
      for (const [p, o] of ROLLS[DICE - s]) v += p * V[r - 1][IDX[k + o]];
      e[IDX[k]] = v;
    }
    E.push(e);
    if (r === 3) break;
    const v = new Float64Array(HANDS.length);
    for (const m of BY_SIZE[DICE]) {
      let best = V[0][IDX[m]];
      for (const k of keepsOf(m)) if (e[IDX[k]] > best) best = e[IDX[k]];
      v[IDX[m]] = best;
    }
    V.push(v);
  }
  return { V, E };
}

// The chance of rolling a cost in one turn, keeping well (gold traded in, no knights).
const ODDS = Object.fromEntries(Object.entries(BUILDINGS).map(([kind, b]) => {
  const cost = vec(b.cost), t = turnTable(m => pay(countsOf(m), { r: 0, s: 0, k: 0, u: 0 }, cost) ? 1 : 0);
  return [kind, t.E[3][IDX[0]]];
}));
const oddsOf = P => ODDS[P.kind === "spot" ? MAP.spots[P.id].kind : P.kind];

// ---- What the rest of the game brings -------------------------------------------------------------
const ROAD_TURNS = 0.5;     // a road mostly comes along with something else that turn
const SPARE_KNIGHT = 1.5;   // a knight not yet called on: a resource some later turn
// The road pieces to build, nearest first, to reach point `to` from the network.
function pathTo(isl, to) {
  const from = reached(isl.r);
  if (from & bit(to)) return [];
  const back = new Map([...POINTS.keys()].filter(v => from & bit(v)).map(v => [v, -1])), queue = [...back.keys()];
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q];
    ENDS.forEach(([a, b], i) => {
      const w = a === v ? b : b === v ? a : -1;
      if (w < 0 || back.has(w) || (isl.r & bit(i))) return;
      back.set(w, i); queue.push(w);
    });
  }
  if (!back.has(to)) return null;
  const path = [];
  for (let v = to; back.get(v) >= 0; ) { const i = back.get(v); path.unshift(i); v = ENDS[i][0] === v ? ENDS[i][1] : ENDS[i][0]; }
  return path;
}
const turnsFor = P => P.kind === "road" ? ROAD_TURNS : 1 / oddsOf(P);
// Points expected from `turns` more turns on this island: each goes to the piece (or the road towards
// it) with the most points per turn spent.
const forecasts = new Map();
function forecast(isl0, turns) {
  const key = islKey(isl0) + "," + turns;
  if (forecasts.has(key)) return forecasts.get(key);
  let isl = isl0, t = turns, pts = 0;
  while (t > 0) {
    let best = null, rate = 0;
    for (const P of PIECES) {
      if (built(isl, P) || P.kind === "road") continue;
      if (P.kind === "spot" ? (isl.s & P.before) !== P.before : !placeable(isl, P)) continue;
      const path = P.kind === "spot" ? pathTo(isl, P.at) : [];
      if (!path) continue;
      const r = (P.points + path.length) / (turnsFor(P) + path.length * ROAD_TURNS);
      if (r > rate) { rate = r; best = path.length ? PIECES[path[0]] : P; }
    }
    if (!best) best = PIECES.find(P => P.kind === "road" && placeable(isl, P));
    if (!best) break;
    const need = turnsFor(best);
    if (need > t) { pts += best.points * t / need; break; }
    pts += best.points; t -= need; isl = withPiece(isl, best);
  }
  if (turns > 0) pts += SPARE_KNIGHT * ones(isl0.k & ~isl0.u);
  if (forecasts.size > 200000) forecasts.clear();
  forecasts.set(key, pts);
  return pts;
}

// The most points this turn's pool can still bring, the rest of the game's forecast included: the
// best order of builds, each paid as pay() does. `none` adds the idle penalty if nothing gets built.
function plan(pool, isl, turns, none, memo) {
  const key = codeOf(pool) + "," + islKey(isl) + "," + none;
  if (memo.has(key)) return memo.get(key);
  let best = forecast(isl, turns) + none;
  for (const P of PIECES) {
    if (!placeable(isl, P)) continue;
    const paid = pay(pool, isl, P.cost);
    if (!paid) continue;
    const v = P.points + plan(paid[0], { ...withPiece(isl, P), u: paid[1] }, turns, 0, memo);
    if (v > best) best = v;
  }
  memo.set(key, best);
  return best;
}

// ---- Positions -----------------------------------------------------------------------------------
// The game's numbers, each island as bitmasks, and the turn: rolls made, whether building started, the
// pool (unused dice and what trades and knights gave, by RES), points built, `keep` (a handful kept
// and about to be rerolled: scored by the odds, nothing further searched) and `fin` (the turn just
// ended: scored by the forecast). `dice` and `kept` are the game's own, to turn a keep into clicks.
export function encode(g) {
  const t = g.t;
  const pool = RES.map(r => t.bonus[r] || 0);
  t.dice.forEach((d, i) => { if (d !== null && !t.used[i]) pool[RES.indexOf(d)]++; });
  return {
    n: g.players.length, first: g.first, round: g.round, rounds: g.rounds, pen: g.penalty, turn: g.turn, done: g.done,
    P: g.players.map(p => ({ ...islandOf(p), total: p.scores.reduce((a, b) => a + b, 0), out: p.out })),
    rolls: t.rolls, building: t.building, pool, pts: t.built.reduce((a, b) => a + b.points, 0), nb: t.built.length,
    keep: -1, fin: false, dice: t.dice, kept: t.kept,
  };
}
const copy = p => ({ ...p, P: p.P.slice(), pool: p.pool.slice() });

export const turn = p => p.done ? -1 : p.turn;

// Turns `q` still gets after the one being played now (or, when it hasn't started, with it).
function turnsLeft(p, q) {
  const idx = s => (s - p.first + p.n) % p.n, later = p.rounds - p.round;
  if (q === p.turn) return later + (p.rolls === 0 && p.keep < 0 ? 1 : 0);
  return later + (idx(q) > idx(p.turn) ? 1 : 0);
}
const live = p => p.P.map((_, q) => q).filter(q => !p.P[q].out);
const SOLO_MID = 70, SOLO_SPREAD = 120, SPREAD = 4, MARGIN = 80;
// My final total, expected, as -1..1: against the best rival's, or against an even score alone. A
// little of it is the plain margin, which doesn't flatten out, so a lost or won game still tells
// better moves from worse ones.
const odds = (d, spread) => 0.6 * tanh(d / spread) + 0.35 * tanh(d / MARGIN);
function judge(p, me) {
  const rivals = live(p).filter(q => q !== me);
  if (!rivals.length) return (mine, tm) => 0.95 * tanh((mine - SOLO_MID) / SOLO_SPREAD);
  let rival = -Infinity, tr = 0;
  for (const q of rivals) {
    const t = turnsLeft(p, q), v = p.P[q].total + forecast(p.P[q], t) + (q === p.turn && p.rolls ? p.pts : 0);
    if (v > rival) { rival = v; tr = t; }
  }
  return (mine, tm) => odds(mine - rival, SPREAD * Math.sqrt(tm + tr) + 3);
}

// The turn's table for the player on turn, kept for positions that share their island and outlook.
const tables = new Map();
function tableFor(p, me) {
  const P = p.P[me], turns = turnsLeft({ ...p, rolls: 1 }, me), f = judge(p, me);
  const key = [islKey(P), P.total, turns, p.pen, f(0, turns), f(100, turns)].join(",");
  if (!tables.has(key)) {
    if (tables.size > 64) tables.clear();
    const memo = new Map();
    tables.set(key, turnTable(m => f(P.total + plan(countsOf(m), P, turns, p.pen, memo), turns)));
  }
  return tables.get(key);
}

export function evaluate(p, me) {
  const P = p.P[me];
  if (P.out) return -1;
  if (p.turn === me && !p.fin && !p.done) {
    if (p.keep >= 0) return tableFor(p, me).E[MAX_ROLLS - p.rolls][IDX[p.keep]];
    if (p.rolls === 0) return tableFor(p, me).E[3][IDX[0]];
    if (!p.building && p.rolls < MAX_ROLLS) return tableFor(p, me).V[MAX_ROLLS - p.rolls][IDX[codeOf(p.pool)]];
    const turns = turnsLeft(p, me);
    return judge(p, me)(P.total + p.pts + plan(p.pool, P, turns, p.nb ? 0 : p.pen, new Map()), turns);
  }
  const turns = turnsLeft(p, me);
  return judge(p, me)(P.total + forecast(P, turns), turns);
}

export function result(p, me) {
  if (p.P[me].out) return -1;
  if (p.done) {
    const others = live(p).filter(q => q !== me);
    if (!others.length) return judge(p, me)(p.P[me].total, 0);
    const best = Math.max(...others.map(q => p.P[q].total)), mine = p.P[me].total;
    return mine > best ? 1 : mine < best ? -1 : 0;
  }
  if (p.keep >= 0 || p.fin) return evaluate(p, me);
  return null;
}

// Moves: a handful to keep and reroll is its code (the first roll keeps nothing: 0); the rest are
// numbered from these bases.
const BUILD = 200000, SWAP = 300000, CALL = 400000, END = 500000;
const short = (p, r) => PIECES.some(P => placeable(p.P[p.turn], P) && P.cost[r] > p.pool[r]);
export function moves(p) {
  if (p.done || p.fin || p.keep >= 0) return [];
  if (p.rolls === 0) return [0];
  const isl = p.P[p.turn], list = [];
  if (!p.building && p.rolls < MAX_ROLLS) list.push(...keepsOf(codeOf(p.pool)));
  PIECES.forEach((P, i) => { if (placeable(isl, P) && P.cost.every((n, r) => p.pool[r] >= n)) list.push(BUILD + i); });
  for (let r = 0; r < GOLD; r++) {
    if (!short(p, r)) continue;
    if (p.pool[GOLD] >= TRADE) list.push(SWAP + r);
    KNIGHTS.forEach((k, i) => { if ((isl.k & ~isl.u & bit(i)) && (k.res === null || k.res === RES[r])) list.push(CALL + i * 8 + r); });
  }
  list.push(END);
  return list;
}

// The same as rules.js's end and advance: score the turn, hand the dice on, count the rounds.
function endTurn(p) {
  const P = p.P[p.turn] = { ...p.P[p.turn] };
  P.total += p.nb ? p.pts : p.pen;
  p.rolls = 0; p.building = false; p.pool = Array(FACES).fill(0); p.pts = 0; p.nb = 0; p.fin = true;
  let i = p.turn;
  do { i = (i + 1) % p.n; if (i === p.first) p.round++; } while (p.P[i].out);
  p.turn = i;
  if (p.round > p.rounds) p.done = true;
  return p;
}
export function play(p0, m) {
  const p = copy(p0);
  if (m < BUILD) { p.keep = m; return p; }
  if (m === END) return endTurn(p);
  p.building = true;
  const isl = p.P[p.turn] = { ...p.P[p.turn] };
  if (m < SWAP) {
    const P = PIECES[m - BUILD];
    P.cost.forEach((n, r) => { p.pool[r] -= n; });
    isl[MASK[P.kind]] |= bit(P.id);
    p.pts += P.points; p.nb++;
  } else if (m < CALL) { p.pool[GOLD] -= TRADE; p.pool[m - SWAP]++; }
  else { isl.u |= bit((m - CALL) >> 3); p.pool[(m - CALL) & 7]++; }
  return p;
}

export function hash(p) {
  const P = p.P[p.turn];
  const xs = [p.P.reduce((a, q) => a * 31 + q.total, 0) | 0, p.turn, p.rolls, +p.building, p.keep, p.nb, p.pts, +p.fin, p.round, codeOf(p.pool), P.r, P.s, P.k, P.u, P.total];
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (const x of xs) { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x3c6ef372), 0x5bd1e995); b ^= b >>> 13; }
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// Keeps by their odds, best first; then builds, biggest first.
export function order(p, list) {
  const t = !p.building && p.rolls > 0 && p.rolls < MAX_ROLLS ? tableFor(p, p.turn) : null;
  const score = m => m < BUILD ? (t ? t.E[MAX_ROLLS - p.rolls][IDX[m]] : 0) : m < SWAP ? 2 + PIECES[m - BUILD].points : -2;
  return list.sort((x, y) => score(y) - score(x));
}

export const FEATURES = "charlatan-v1";
export const FEATURE_NAMES = ["me.total", "me.forecast", "rival.total", "rival.forecast", "me.turns", "players", "meToMove", "rolls", "building"];
export function features(p, me) {
  const rivals = live(p).filter(q => q !== me), tm = turnsLeft(p, me);
  const rq = rivals.length ? rivals.reduce((a, q) => p.P[q].total > p.P[a].total ? q : a) : me;
  return Float32Array.from([p.P[me].total / 100, forecast(p.P[me], tm) / 100, p.P[rq].total / 100,
    forecast(p.P[rq], turnsLeft(p, rq)) / 100, tm / 20, p.n / 8, p.turn === me ? 1 : 0, p.rolls / 3, p.building ? 1 : 0]);
}

const name = P => P.kind === "spot" ? `${tr(BUILDINGS[MAP.spots[P.id].kind].label).toLowerCase()} ${P.points}` :
  P.kind === "knight" ? tx("knight {n}", { n: P.points }) : tx("a road");
const resName = f => tr(RES_INFO[RES[f]].label).toLowerCase();
const listOf = code => countsOf(code).flatMap((n, f) => n ? [`${n} ${resName(f)}`] : []).join(", ");

export const ai = {
  encode, moves, play, turn, result, hash, evaluate, order, features, FEATURES, FEATURE_NAMES,
  // A point or two this turn moves the value little, so the levels' random pick is narrowed to match:
  // Easy still builds rather than idles, and Normal keeps dice nearly as well as Hard.
  temperature: 0.1,
  // A keep is one roll that names the dice to keep, those already kept staying kept where they can.
  action(m, p) {
    if (m === END) return { type: "end" };
    if (m >= CALL) { const k = (m - CALL) >> 3; return { type: "knight", k, res: RES[(m - CALL) & 7] }; }
    if (m >= SWAP) return { type: "trade", res: RES[m - SWAP] };
    if (m >= BUILD) { const P = PIECES[m - BUILD]; return { type: "build", kind: P.kind, id: P.id }; }
    if (p.rolls === 0) return { type: "roll" };
    const need = countsOf(m), keep = p.dice.map(() => false);
    for (const first of [true, false]) p.dice.forEach((d, i) => {
      const f = RES.indexOf(d);
      if (!keep[i] && !!p.kept[i] === first && need[f] > 0) { need[f]--; keep[i] = true; }
    });
    return { type: "roll", keep };
  },
  // A click on a die isn't a move of its own: the roll that follows is, with the dice then kept.
  moveOf(a, p) {
    if (!a || !p) return null;
    if (a.type === "roll") {
      if (p.rolls === 0) return 0;
      const kept = Array.isArray(a.keep) ? a.keep : p.kept;
      return codeOf(RES.map(r => p.dice.filter((d, i) => d === r && kept[i]).length));
    }
    if (a.type === "build") { const i = pieceOf(a.kind, a.id); return i < 0 ? null : BUILD + i; }
    if (a.type === "trade") return RES.indexOf(a.res) >= 0 ? SWAP + RES.indexOf(a.res) : null;
    if (a.type === "knight") { const k = Number(a.k), r = RES.indexOf(KNIGHTS[k]?.res || a.res); return r < 0 ? null : CALL + k * 8 + r; }
    if (a.type === "end") return END;
    return null;
  },
  describe(m, p) {
    if (m === END) return tx("end the turn");
    if (m >= CALL) return tx("knight {n} for {res}", { n: ((m - CALL) >> 3) + 1, res: resName((m - CALL) & 7) });
    if (m >= SWAP) return tx("gold for {res}", { res: resName(m - SWAP) });
    if (m >= BUILD) return name(PIECES[m - BUILD]);
    if (p.rolls === 0) return tx("roll");
    return m ? tx("keep {list}, reroll", { list: listOf(m) }) : tx("reroll all");
  },
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players || 2 + Math.floor(rand() * 3);
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })),
        { rounds: [5, 10, 15][Math.floor(rand() * 3)], penalty: 1 }, Math.floor(rand() * 1e9));
    },
  },
};
