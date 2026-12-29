// Charlatan the Dice game: pure rules, no DOM. Imported by the view and by test/charlatan.test.mjs.
//
// Each player has their own island sheet. On your turn you roll six resource dice up to three times,
// keeping any you like between rolls, then spend what you rolled on roads, settlements, cities and
// knights. Building nothing costs 2 points. After the last round the highest total wins.

import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("charlatan");

export const RES = ["ore", "grain", "wool", "lumber", "brick", "gold"];
export const RES_INFO = {
  ore: { icon: "⛰️", label: msg("Ore"), color: "#8c94a6" },
  grain: { icon: "🌾", label: msg("Grain"), color: "#e8c547" },
  wool: { icon: "🐑", label: msg("Wool"), color: "#9bd46a" },
  lumber: { icon: "🪵", label: msg("Lumber"), color: "#3f9b57" },
  brick: { icon: "🧱", label: msg("Brick"), color: "#d0683f" },
  gold: { icon: "🪙", label: msg("Gold"), color: "#f2b417" },
};

// Every kind of building in one table: the view, the cost legend and the rules all read it.
export const BUILDINGS = {
  road: { label: msg("Road"), cost: { lumber: 1, brick: 1 } },
  settlement: { label: msg("Settlement"), cost: { lumber: 1, brick: 1, wool: 1, grain: 1 } },
  city: { label: msg("City"), cost: { ore: 3, grain: 2 } },
  knight: { label: msg("Knight"), cost: { ore: 1, wool: 1, grain: 1 } },
};
export const GOLD_TRADE = 2;   // gold dice per resource of your choice
export const IDLE_PENALTY = -2;
export const MAX_ROLLS = 3;

// The island. Hexes carry the knights (knight k can stand in once for its hex's resource; the
// last one for any). Spots sit on hex corners, roads on hex edges. Coordinates are SVG units.
// A new spot or road is one more entry here; the view and the rules pick it up.
export const MAP = {
  hexes: [
    { x: 80, y: 80, res: "ore" }, { x: 149.3, y: 80, res: "grain" }, { x: 218.6, y: 80, res: "wool" },
    { x: 114.6, y: 140, res: "lumber" }, { x: 183.9, y: 140, res: "brick" }, { x: 253.2, y: 140, res: null },
  ],
  points: {
    v1: [45.4, 60], v2: [80, 40], v3: [114.6, 60], v4: [149.3, 40], v5: [183.9, 60], v6: [218.6, 40], v7: [253.2, 60],
    v8: [45.4, 100], v9: [80, 120], v10: [114.6, 100], v11: [149.3, 120], v12: [183.9, 100], v13: [218.6, 120],
    v14: [253.2, 100], v15: [287.8, 120], v16: [80, 160], v17: [114.6, 180], v18: [149.3, 160], v19: [183.9, 180],
    v20: [218.6, 160], v22: [287.8, 160],
  },
  start: "v16",
  spots: [
    { at: "v9", kind: "settlement", value: 3 }, { at: "v11", kind: "settlement", value: 4 },
    { at: "v4", kind: "settlement", value: 5 }, { at: "v13", kind: "settlement", value: 7 },
    { at: "v6", kind: "settlement", value: 9 }, { at: "v15", kind: "settlement", value: 11 },
    { at: "v8", kind: "city", value: 7 }, { at: "v18", kind: "city", value: 12 },
    { at: "v20", kind: "city", value: 20 }, { at: "v7", kind: "city", value: 30 },
  ],
  roads: [
    ["v16", "v9"], ["v9", "v8"], ["v9", "v10"], ["v10", "v11"], ["v11", "v18"], ["v10", "v3"], ["v3", "v4"],
    ["v11", "v12"], ["v12", "v13"], ["v13", "v20"], ["v12", "v5"], ["v5", "v6"], ["v13", "v14"], ["v14", "v15"],
    ["v6", "v7"], ["v18", "v19"],
  ],
};
export const KNIGHTS = MAP.hexes.map((h, i) => ({ value: i + 1, res: h.res })); // res null = any

export const clone = o => JSON.parse(JSON.stringify(o));

// Randomness comes from a seed kept in the state, stirred with the host's clock on each action, so the
// rules stay pure and every device that replays an action (the review does) rolls the same dice.
// Where the rules take `rng` it may also be a function n -> 0..n-1, as the tests pass.
function rand32(s) {
  s = (s + 0x6D2B79F5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, (t ^ (t >>> 14)) >>> 0];
}
function seeded(g, now) {
  g.seed = (g.seed ^ (Math.floor(now || 0) % 4294967296)) | 0;
  return n => { let r; [g.seed, r] = rand32(g.seed); return Math.floor(r / 4294967296 * n); };
}
const rngFor = (g, rng) => typeof rng === "function" ? rng : seeded(g, rng);

export const SETTINGS = [
  { key: "rounds", label: "Rounds", def: 15,
    options: () => [[5, tx("5 (quick)")], [10, "10"], [15, tx("15 (classic)")], [20, "20"]],
    summary: v => tx("{n} rounds", { n: v }) },
  { key: "penalty", label: "Idle turn", def: 1,
    options: () => [[1, tx("{n} points", { n: IDLE_PENALTY })], [0, tx("No penalty")]],
    summary: v => v ? "" : tx("no idle penalty") },
];

function freshTurn() {
  return { dice: Array(6).fill(null), kept: Array(6).fill(false), used: Array(6).fill(false), rolls: 0, building: false, bonus: {}, built: [] };
}

export function newGame(players, settings, now = 0) {
  const g0 = { seed: 0xd1ce }, first = rngFor(g0, now)(players.length);
  return {
    rounds: settings.rounds, penalty: settings.penalty ? IDLE_PENALTY : 0,
    players: players.map(p => ({
      name: p.name, color: p.color, out: false,
      roads: MAP.roads.map(() => false), spots: MAP.spots.map(() => false),
      knights: KNIGHTS.map(() => false), knightUsed: KNIGHTS.map(() => false),
      scores: [],
    })),
    turn: first, first, round: 1, done: false, seq: 0, seed: g0.seed,
    t: freshTurn(),
  };
}

export const total = p => p.scores.reduce((a, b) => a + b, 0);

// Resources available this turn: unused dice plus anything gained from gold trades and knights.
export function pool(t) {
  const out = Object.fromEntries(RES.map(r => [r, t.bonus[r] || 0]));
  t.dice.forEach((d, i) => { if (d !== null && !t.used[i]) out[d]++; });
  return out;
}
export function affordable(t, cost) {
  const p = pool(t);
  return Object.entries(cost).every(([r, n]) => p[r] >= n);
}
function pay(t, cost) {
  for (const [r, n] of Object.entries(cost)) {
    let left = n;
    const fromBonus = Math.min(left, t.bonus[r] || 0);
    t.bonus[r] = (t.bonus[r] || 0) - fromBonus;
    left -= fromBonus;
    for (let i = 0; i < 6 && left; i++) if (t.dice[i] === r && !t.used[i]) { t.used[i] = true; left--; }
  }
}

// Which corners a player's road network reaches.
export function reached(p) {
  const out = new Set([MAP.start]);
  MAP.roads.forEach(([a, b], i) => { if (p.roads[i]) { out.add(a); out.add(b); } });
  return out;
}

// Can player p build this piece, ignoring cost? {kind: "road"|"spot"|"knight", id}
export function canPlace(p, kind, id) {
  if (kind === "road") {
    const r = MAP.roads[id], net = reached(p);
    return !!r && !p.roads[id] && (net.has(r[0]) || net.has(r[1]));
  }
  if (kind === "spot") {
    const s = MAP.spots[id];
    if (!s || p.spots[id] || !reached(p).has(s.at)) return false;
    // Settlements and cities each go up in value order.
    return MAP.spots.every((o, j) => o.kind !== s.kind || o.value >= s.value || p.spots[j]);
  }
  if (kind === "knight") return Object.hasOwn(KNIGHTS, id) && !p.knights[id] && p.knights.slice(0, id).every(Boolean);
  return false;
}
export function costOf(kind, id) {
  return BUILDINGS[kind === "spot" ? MAP.spots[id].kind : kind].cost;
}
export function pointsOf(kind, id) {
  return kind === "road" ? 1 : kind === "spot" ? MAP.spots[id].value : KNIGHTS[id].value;
}
export function canBuild(g, kind, id) {
  const p = g.players[g.turn], t = g.t;
  return !g.done && t.rolls > 0 && canPlace(p, kind, id) && affordable(t, costOf(kind, id));
}

export const canRoll = g => !g.done && !g.t.building && g.t.rolls < MAX_ROLLS && (g.t.rolls === 0 || g.t.kept.some(k => !k));

// Each action returns the next state, or null when it isn't allowed. `rng(n)` gives 0..n-1.
const ACTIONS = {
  // `keep` (optional, six booleans) sets which dice stay before rolling, in one go.
  roll(g, a, rng) {
    const t = g.t;
    if (Array.isArray(a.keep) && t.rolls > 0 && t.rolls < MAX_ROLLS) t.kept = t.dice.map((_, i) => !!a.keep[i]);
    if (!canRoll(g)) return null;
    t.dice = t.dice.map((d, i) => t.rolls > 0 && t.kept[i] ? d : RES[rng(6)]);
    t.rolls++;
    if (t.rolls === MAX_ROLLS) t.kept = t.kept.map(() => true);
    return g;
  },
  keep(g, a) {
    const t = g.t, i = Number(a.i);
    if (t.building || t.rolls === 0 || t.rolls >= MAX_ROLLS || !(i >= 0 && i < 6)) return null;
    t.kept[i] = !t.kept[i];
    return g;
  },
  build(g, a) {
    const id = Number(a.id);
    if (!["road", "spot", "knight"].includes(a.kind) || !canBuild(g, a.kind, id)) return null;
    const p = g.players[g.turn], t = g.t;
    pay(t, costOf(a.kind, id));
    ({ road: p.roads, spot: p.spots, knight: p.knights })[a.kind][id] = true;
    t.built.push({ kind: a.kind, id, points: pointsOf(a.kind, id) });
    t.building = true;
    return g;
  },
  trade(g, a) {
    const t = g.t;
    if (t.rolls === 0 || !RES.includes(a.res) || a.res === "gold") return null;
    const gold = t.dice.map((d, i) => d === "gold" && !t.used[i] ? i : -1).filter(i => i >= 0);
    if (gold.length < GOLD_TRADE) return null;
    for (const i of gold.slice(0, GOLD_TRADE)) t.used[i] = true;
    t.bonus[a.res] = (t.bonus[a.res] || 0) + 1;
    t.building = true;
    return g;
  },
  knight(g, a) {
    const t = g.t, p = g.players[g.turn], k = Number(a.k);
    if (t.rolls === 0 || !p.knights[k] || p.knightUsed[k]) return null;
    const res = KNIGHTS[k].res || a.res;
    if (!RES.includes(res) || res === "gold") return null;
    p.knightUsed[k] = true;
    t.bonus[res] = (t.bonus[res] || 0) + 1;
    t.building = true;
    return g;
  },
  end(g) {
    if (g.t.rolls === 0) return null;
    const p = g.players[g.turn];
    p.scores.push(g.t.built.length ? g.t.built.reduce((a, b) => a + b.points, 0) : g.penalty);
    return advance(g);
  },
};

export function act(g, seat, a, now = 0) {
  if (!a || g.done || seat !== g.turn || !Object.hasOwn(ACTIONS, a.type)) return null;
  const g1 = clone(g), next = ACTIONS[a.type](g1, a, rngFor(g1, now));
  if (next) next.seq = g.seq + 1;
  return next;
}

// Hand the dice to the next player still in; the round ends when we come back round to the first.
function advance(g) {
  g.t = freshTurn();
  const n = g.players.length;
  if (g.players.every(p => p.out)) { g.done = true; return g; }
  let i = g.turn;
  do {
    i = (i + 1) % n;
    if (i === g.first) g.round++;
  } while (g.players[i].out);
  g.turn = i;
  if (g.round > g.rounds) g.done = true;
  return g;
}

export function removePlayer(g, seat) {
  const p = g.players[seat];
  if (!p || p.out || g.done) return g;
  g = clone(g);
  g.players[seat].out = true;
  g.seq++;
  if (g.turn === seat) {
    if (g.players.every(q => q.out)) { g.done = true; return g; }
    advance(g);
  }
  if (g.first === seat) {
    // Keep counting rounds from the next player still in.
    const n = g.players.length;
    for (let k = 1; k <= n; k++) if (!g.players[(seat + k) % n].out) { g.first = (seat + k) % n; break; }
  }
  return g;
}

export function winners(g) {
  if (!g.done) return null;
  const live = g.players.map((p, i) => [total(p), i]).filter(([, i]) => !g.players[i].out);
  if (!live.length) return [];
  const best = Math.max(...live.map(([s]) => s));
  return live.filter(([s]) => s === best).map(([, i]) => i);
}
