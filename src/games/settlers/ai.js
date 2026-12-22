// The Settlers of Charlatan's computer player: the `ai` hook the search engine (src/ai/search.js)
// plays through.
//
// It follows catanatron (github.com/bcollazo/catanatron), whose strongest bot is a shallow
// alpha-beta search averaging over the dice, with a hand-written value function and pruned moves.
// Catanatron is GPL-3.0, so nothing here is copied from it: the ideas are reimplemented over this
// game's rules, and the weights are this game's own, tuned by playing it (tools/arena.mjs).
//   - The value: points first, then what you produce (with the robber where it is, and a bonus for
//     each resource you get at all), the production of corners you could settle now or one road
//     away, how many such corners, hexes touched, road length, how close your hand is to a city or a
//     settlement, cards in hand (less if a 7 would halve them), development cards and knights.
//     Each player gets that score and the position is worth mine against the best other's.
//   - Moves pruned as catanatron does: the robber only goes to the few hexes that hurt others most;
//     bank trades only toward something you can't yet afford; setup skips one-hex corners.
//   - Chance: the dice, the card a robber steals (weighted by the victim's hand) and the development
//     card you buy (weighted by the cards you haven't seen) are averaged over.
//   - Hidden information: positions hold the whole game, but the search uses only what the player
//     it searches for (`me`) knows. Others' development cards count by number (each for its chance
//     of being a point) and are never played in the search; a card I buy is any I haven't seen; a
//     win on points nobody else can see yet isn't believed. Hands are known, as a player counting
//     cards would know them.
//   - Trades between players: the computer doesn't offer them, and answers offers with respond(),
//     taking those that leave it better placed against the leader (no search, see src/ai/driver.js).
//
// Positions are the game's own state, lightly copied, and moves are played with rules.js's ACTIONS
// and settle, so the two can't disagree. A move is a number: a slot in one of KINDS, one entry per
// kind of move, which says when it can be played and how it maps to the hub's actions.
import { RES, RES_INFO, BUILD, DEV, HEXES, VERTS, EDGES, ACTIONS, HAND_LIMIT, settle, canSettle, canRoad, canCity, count,
  has, handSize, rate, victims, playable, publicVP, totalVP, turnOf, newGame } from "./rules.js";
import { tanh } from "../../ai/net.js";
import { scope } from "../../i18n.js";

const { t: tx, tr: show } = scope("settlers");

const odds = n => n ? (6 - Math.abs(7 - n)) / 36 : 0;

// What the board pays, worked out once per board: each hex's chance per roll, each corner's sum.
const boards = new WeakMap();
function board(p) {
  let B = boards.get(p.hexes);
  if (!B) {
    const hex = p.hexes.map(h => h.res ? odds(h.num) : 0);
    B = { hex, res: p.hexes.map(h => RES.indexOf(h.res)), corner: VERTS.map(v => v.hexes.reduce((a, h) => a + hex[h], 0)) };
    boards.set(p.hexes, B);
  }
  return B;
}

// ---- Positions ----------------------------------------------------------------------------------
// The game, searched for `me` (the player on the move unless said), without its log or an open offer.
export function encode(g, me = turnOf(g)) {
  return { ...copy(g), offer: null, me, pending: null, longestLen: (g.longestLen || []).slice(), P: g.players.length };
}
// The same position searched for another player (tools/ play positions forward, each seat in turn).
export const viewAs = (p, me) => ({ ...p, me });
// Development cards `me` hasn't seen: the deck and everyone else's hands, by kind.
function unseen(p) {
  const pool = Object.fromEntries(Object.keys(DEV).map(k => [k, 0]));
  for (const k of p.deck) pool[k]++;
  p.players.forEach((q, s) => { if (s !== p.me) for (const c of q.dev) pool[c.k]++; });
  return pool;
}
const copy = p => ({ ...p, log: [], towns: p.towns.slice(), roads: p.roads.slice(), bank: { ...p.bank }, deck: p.deck.slice(),
  players: p.players.map(q => ({ ...q, hand: { ...q.hand }, dev: q.dev.slice() })), setup: { ...p.setup }, discard: { ...p.discard } });

export const turn = p => p.winner !== -1 ? -1 : turnOf(p);
export function result(p, me) {
  if (p.winner === me) return 1;
  if (p.winner !== -1 || p.players[me].out) return -1;
  return null;
}

// An action through the rules, as act() would play it. rng gives the dice or the card drawn.
const NO_RNG = () => { throw new Error("chance move played without its outcome"); };
function run(q, s, a, rng = NO_RNG) {
  if (!ACTIONS[a.type].run(q, s, a, rng)) throw new Error(`refused ${JSON.stringify(a)} in ${q.phase}`);
  const phase = q.phase;
  settle(q);
  // Someone else winning on hidden points is news to me: it doesn't happen until it does.
  if (q.winner !== -1 && q.winner !== q.me && publicVP(q, q.winner) < q.target) { q.winner = -1; q.phase = phase; }
}
// rng playing back fixed values, round and round (one is shared by every roll of that total); and the
// one that steals resource r from a hand.
const fixed = (...vals) => { let k = 0; return () => vals[k++ % vals.length]; };
const stealing = (hand, r) => fixed(RES.slice(0, RES.indexOf(r)).reduce((a, x) => a + hand[x], 0));
const stealOutcomes = hand => { const n = handSize(hand); return RES.filter(r => hand[r]).map(r => [hand[r] / n, stealing(hand, r)]); };

// ---- Pruning helpers ----------------------------------------------------------------------------
const range = (n, ok) => { const out = []; for (let i = 0; i < n; i++) if (ok(i)) out.push(i); return out; };
const afford = (p, s, kind) => has(p.players[s].hand, BUILD[kind].cost);
const GOALS = ["settlement", "city", "dev", "road"].map(k => BUILD[k].cost);

// A bank trade is worth considering if it gets something a purchase lacks and the give leaves enough.
function useful(hand, give, n, get) {
  return GOALS.some(c => !has(hand, c) && (c[get] || 0) > hand[get] && hand[give] - n >= (c[give] || 0));
}

// The robber's hexes, most harmful to others first: what each pays (cities double), more so the
// closer its owner is to winning, and never one that pays me. The top few are searched.
const ROBBER_TRIES = 4;
function robberHexes(p, s) {
  const B = board(p), vp = p.players.map((_, i) => publicVP(p, i)), harm = new Map();
  HEXES.forEach((h, i) => {
    if (i === p.robber) return;
    let v = 0.001 * victims(p, s, i).length;
    for (const x of h.v) {
      const t = p.towns[x];
      if (t) v += (t.s === s ? -3 : 1 + vp[t.s] / p.target) * (t.city ? 2 : 1) * B.hex[i];
    }
    harm.set(i, v);
  });
  return [...harm.keys()].sort((a, b) => harm.get(b) - harm.get(a)).slice(0, ROBBER_TRIES);
}

// Ways to give up half your cards on a 7: keep what goes toward each purchase in turn (or nothing),
// shedding the biggest surplus first.
function discards(p, s) {
  const n = p.discard[s] || 0, hand = p.players[s].hand, out = [], seen = new Set();
  for (const keep of [...GOALS, {}]) {
    const left = { ...hand }, give = Object.fromEntries(RES.map(r => [r, 0]));
    for (let k = 0; k < n; k++) {
      const r = RES.filter(x => left[x]).reduce((a, b) => left[b] - (keep[b] || 0) > left[a] - (keep[a] || 0) ? b : a);
      left[r]--; give[r]++;
    }
    const key = RES.map(r => give[r]).join();
    if (!seen.has(key)) { seen.add(key); out.push(give); }
  }
  return out;
}
const sameCards = (a, b) => RES.every(r => (a[r] || 0) === (b[r] || 0));

// ---- Moves --------------------------------------------------------------------------------------
// One entry per kind of move. n: its slots (move = base + slot). type/match: which hub actions it
// covers. list(p, s): the slots playable now. action(i, p, s) and of(a, p, s): slot <-> hub action.
// chance(p, s, i): [[probability, rng, prep(q)?]] when the outcome is luck, else null. after(q, s):
// fix-ups once played. rank: tried in this order. name(i, p): for the review.
const res = i => RES[i], label = r => show(RES_INFO[r].label).toLowerCase();
const where = (p, v) => VERTS[v].hexes.map(h => p.hexes[h].num).filter(Boolean).join("·") || tx("the coast");
export const KINDS = [
  { id: "place", n: VERTS.length, type: "place", rank: 1,
    list(p, s) {
      if (p.phase !== "setup" || p.setup.v !== -1) return [];
      const all = range(VERTS.length, v => canSettle(p, s, v)), rich = all.filter(v => VERTS[v].hexes.length > 1);
      return rich.length ? rich : all;
    },
    action: v => ({ type: "place", v }), of: a => a.v, name: (v, p) => tx("settle on {place}", { place: where(p, v) }) },
  { id: "setupRoad", n: EDGES.length, type: "road", rank: 1,
    list: (p, s) => p.phase === "setup" && p.setup.v !== -1 ? range(EDGES.length, e => canRoad(p, s, e)) : [],
    action: e => ({ type: "road", e }), of: a => a.e, name: () => tx("road") },
  { id: "city", n: VERTS.length, type: "build", match: a => a.kind === "city", rank: 0,
    list: (p, s) => p.phase === "main" && afford(p, s, "city") && count(p, s, "city") < BUILD.city.max ? range(VERTS.length, v => canCity(p, s, v)) : [],
    action: v => ({ type: "build", kind: "city", at: v }), of: a => a.at, name: (v, p) => tx("city on {place}", { place: where(p, v) }) },
  { id: "settlement", n: VERTS.length, type: "build", match: a => a.kind === "settlement", rank: 1,
    list: (p, s) => p.phase === "main" && afford(p, s, "settlement") && count(p, s, "settlement") < BUILD.settlement.max ? range(VERTS.length, v => canSettle(p, s, v)) : [],
    action: v => ({ type: "build", kind: "settlement", at: v }), of: a => a.at, name: (v, p) => tx("settlement on {place}", { place: where(p, v) }) },
  { id: "knight", n: 1, type: "dev", match: a => a.kind === "knight", rank: 2,
    list: (p, s) => s === p.me && playable(p, s, "knight") ? [0] : [], action: () => ({ type: "dev", kind: "knight" }), of: () => 0, name: () => tx("knight") },
  { id: "devRoads", n: 1, type: "dev", match: a => a.kind === "roads", rank: 2,
    list: (p, s) => s === p.me && playable(p, s, "roads") ? [0] : [], action: () => ({ type: "dev", kind: "roads" }), of: () => 0, name: () => tx("road building") },
  { id: "plenty", n: 25, type: "dev", match: a => a.kind === "plenty", rank: 2,
    list: (p, s) => s === p.me && playable(p, s, "plenty") ? range(25, i => {
      const a = Math.floor(i / 5), b = i % 5;
      return a <= b && p.bank[res(a)] >= (a === b ? 2 : 1) && p.bank[res(b)] >= 1;
    }) : [],
    action: i => ({ type: "dev", kind: "plenty", res: res(Math.floor(i / 5)), res2: res(i % 5) }),
    of: a => { const x = RES.indexOf(a.res), y = RES.indexOf(a.res2); return x < 0 || y < 0 ? null : Math.min(x, y) * 5 + Math.max(x, y); },
    name: i => tx("year of plenty: {a} and {b}", { a: label(res(Math.floor(i / 5))), b: label(res(i % 5)) }) },
  { id: "monopoly", n: 5, type: "dev", match: a => a.kind === "monopoly", rank: 2,
    list: (p, s) => s === p.me && playable(p, s, "monopoly") ? range(5, r => p.players.some((q, i) => i !== s && q.hand[res(r)])) : [],
    action: r => ({ type: "dev", kind: "monopoly", res: res(r) }), of: a => RES.indexOf(a.res), name: r => tx("monopoly on {res}", { res: label(res(r)) }) },
  { id: "buy", n: 1, type: "buy", rank: 3,
    list: (p, s) => p.phase === "main" && p.deck.length && afford(p, s, "dev") ? [0] : [],
    action: () => ({ type: "buy" }), of: () => 0, name: () => tx("buy a development card"),
    // My own draw is luck: any card I haven't seen. Drawing one someone else holds swaps it with the
    // deck's top card, as if the shuffle had gone the other way. Someone else's draw I don't see.
    chance(p, s) {
      if (s !== p.me) return null;
      const pool = unseen(p), total = Object.values(pool).reduce((a, b) => a + b, 0);
      return Object.keys(pool).filter(k => pool[k]).map(k => [pool[k] / total, NO_RNG, q => {
        const top = q.deck.length - 1;
        if (q.deck[top] === k) return;
        const j = q.deck.lastIndexOf(k);
        if (j >= 0) { [q.deck[j], q.deck[top]] = [q.deck[top], k]; return; }
        const s2 = q.players.findIndex((o, i) => i !== q.me && o.dev.some(c => c.k === k)), dev = q.players[s2].dev;
        const c = dev.findIndex(c => c.k === k);
        dev[c] = { ...dev[c], k: q.deck[top] };
        q.deck[top] = k;
      }]);
    } },
  { id: "road", n: EDGES.length, type: "build", match: a => a.kind === "road", rank: 4,
    list: (p, s) => (p.phase === "roads" || (p.phase === "main" && afford(p, s, "road"))) && count(p, s, "road") < BUILD.road.max
      ? range(EDGES.length, e => canRoad(p, s, e)) : [],
    action: e => ({ type: "build", kind: "road", at: e }), of: a => a.at, name: () => tx("road") },
  { id: "bank", n: 25, type: "bank", rank: 5,
    list(p, s) {
      if (p.phase !== "main") return [];
      const hand = p.players[s].hand, out = [];
      for (let g = 0; g < 5; g++) {
        const n = rate(p, s, res(g));
        if (hand[res(g)] < n) continue;
        for (let t = 0; t < 5; t++) if (t !== g && p.bank[res(t)] && useful(hand, res(g), n, res(t))) out.push(g * 5 + t);
      }
      return out;
    },
    action: i => ({ type: "bank", give: res(Math.floor(i / 5)), get: res(i % 5) }),
    of: a => { const g = RES.indexOf(a.give), t = RES.indexOf(a.get); return g < 0 || t < 0 ? null : g * 5 + t; },
    name: (i, p) => tx("trade {n} {a} for 1 {b}", { n: rate(p, p.turn, res(Math.floor(i / 5))), a: label(res(Math.floor(i / 5))), b: label(res(i % 5)) }) },
  { id: "roll", n: 1, type: "roll", rank: 6,
    list: p => p.phase === "roll" ? [0] : [], action: () => ({ type: "roll" }), of: () => 0, name: () => tx("roll"),
    chance: () => DICE },
  { id: "robber", n: HEXES.length, type: "robber", rank: 0,
    list: (p, s) => p.phase === "robber" ? robberHexes(p, s) : [],
    action: h => ({ type: "robber", hex: h }), of: a => a.hex, name: (h, p) => p.hexes[h].num ? tx("robber on {n}", { n: p.hexes[h].num }) : tx("robber on the desert"),
    // With one player to rob, the steal comes at once.
    chance(p, s, h) { const can = victims(p, s, h); return can.length === 1 ? stealOutcomes(p.players[can[0]].hand) : null; } },
  { id: "steal", n: 8, type: "steal", rank: 0,
    list: (p, s) => p.phase === "steal" ? victims(p, s) : [], action: v => ({ type: "steal", from: v }), of: a => a.from,
    name: (v, p) => tx("steal from {name}", { name: p.players[v].name }), chance: (p, s, v) => stealOutcomes(p.players[v].hand) },
  { id: "discard", n: 8, type: "discard", rank: 0,
    list: (p, s) => p.phase === "discard" ? discards(p, s).map((_, i) => i) : [],
    action: (i, p, s) => ({ type: "discard", cards: discards(p, s)[i] }),
    of: (a, p, s) => { const i = discards(p, s).findIndex(c => sameCards(c, a.cards || {})); return i < 0 ? null : i; },
    name: (i, p) => tx("discard {list}", { list: RES.filter(r => discards(p, turnOf(p))[i][r]).map(r => tx("{n} {res}", { n: discards(p, turnOf(p))[i][r], res: label(r) })).join(", ") }) },
  { id: "end", n: 1, type: "end", rank: 7,
    list: p => p.phase === "main" ? [0] : [], action: () => ({ type: "end" }), of: () => 0, name: () => tx("end turn") },
];
// The dice: each total with its chance, as the pair of dice rules.js's roll draws.
const DICE = Array.from({ length: 11 }, (_, k) => {
  const sum = k + 2, a = Math.max(1, sum - 6);
  return [(6 - Math.abs(7 - sum)) / 36, fixed(a - 1, sum - a - 1)];
});
// Every slot's kind, by move number.
const KIND_OF = [];
for (const k of KINDS) { k.base = KIND_OF.length; for (let i = 0; i < k.n; i++) KIND_OF.push(k); }
const rankOf = m => KIND_OF[m].rank;

export function moves(p) {
  if (p.pending || p.winner !== -1) return [];
  const s = turnOf(p), out = [];
  for (const k of KINDS) for (const i of k.list(p, s)) out.push(k.base + i);
  return out;
}

export function play(p0, m) {
  const k = KIND_OF[m], i = m - k.base, q = copy(p0), s = turnOf(q);
  if (k.chance && k.chance(q, s, i)) { q.pending = { m, s }; return q; }   // chance() plays it
  run(q, s, k.action(i, q, s));
  if (k.after) k.after(q, s);
  return q;
}
export function chance(p) {
  if (!p.pending) return null;
  const { m, s } = p.pending, k = KIND_OF[m], i = m - k.base;
  return k.chance(p, s, i).map(([pr, rng, prep]) => {
    const q = copy(p);
    q.pending = null;
    if (prep) prep(q);
    run(q, s, k.action(i, q, s), rng);
    return [pr, q];
  });
}

export const order = (p, list) => list.sort((a, b) => rankOf(a) - rankOf(b));

// ---- Hashing ------------------------------------------------------------------------------------
const PHASES = ["setup", "roll", "discard", "robber", "steal", "main", "roads", "done"];
const DEV_KEYS = Object.keys(DEV);
export function hash(p) {
  let a = 0x811c9dc5 | 0, b = 0x9e3779b9 | 0;
  const mix = x => { a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ (x + 0x7f4a7c15), 0x5bd1e995); b ^= b >>> 13; };
  for (const t of p.towns) mix(t ? 2 + t.s * 2 + (t.city ? 1 : 0) : 0);
  for (const r of p.roads) mix(r + 1);
  for (const q of p.players) {
    for (const r of RES) mix(q.hand[r]);
    mix(q.knights); mix(q.dev.length);
    if (q === p.players[p.me]) for (const c of q.dev) mix(DEV_KEYS.indexOf(c.k) * 2 + (c.t < p.turnNo ? 1 : 0));
    mix(q.out ? 1 : 0);
  }
  for (let s = 0; s < p.players.length; s++) mix(p.discard[s] || 0);
  mix(p.robber); mix(PHASES.indexOf(p.phase)); mix(p.turn); mix(p.setup.v); mix(p.setup.i);
  mix(p.free); mix(p.devPlayed ? 1 : 0); mix(p.deck.length); mix(p.pending ? p.pending.m + 1 : 0);
  mix(p.army + 1); mix(p.longest + 1);
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// ---- The value ----------------------------------------------------------------------------------
// One player's standing, feature by feature (catanatron's, in this game's terms). Production is in
// cards per roll.
export const FEATURE_NAMES = ["vp", "production", "variety", "reach0", "reach1", "buildable", "tiles", "road",
  "roadStuck", "synergy", "cards", "overLimit", "devs", "knights"];
export function standing(p, s) {
  const B = board(p), q = p.players[s], f = new Float64Array(FEATURE_NAMES.length);
  // Points: all of mine; of others', the ones in sight plus each face-down card's chance of being one.
  if (s === p.me) f[0] = totalVP(p, s);
  else {
    const pool = unseen(p), total = Object.values(pool).reduce((x, y) => x + y, 0);
    f[0] = publicVP(p, s) + (total ? q.dev.length * pool.vp / total : 0);
  }
  // What my towns produce with the robber where it is, and which hexes and resources they touch.
  const net = new Uint8Array(VERTS.length), tiles = new Set();
  let made = 0, kinds = 0;
  for (let v = 0; v < VERTS.length; v++) {
    const t = p.towns[v];
    if (!t || t.s !== s) continue;
    net[v] = 1;
    for (const h of VERTS[v].hexes) {
      if (B.res[h] < 0) continue;
      tiles.add(h);
      if (h === p.robber) continue;
      made += B.hex[h] * (t.city ? 2 : 1);
      kinds |= 1 << B.res[h];
    }
  }
  f[1] = made;
  for (let r = 0; r < 5; r++) f[2] += (kinds >> r) & 1;
  // Where I could settle: free corners my roads reach (reach0), and those one more road away (reach1).
  for (let e = 0; e < EDGES.length; e++) if (p.roads[e] === s)
    for (const v of [EDGES[e].a, EDGES[e].b]) if (!p.towns[v] || p.towns[v].s === s) net[v] = 1;
  const open = v => !p.towns[v] && !VERTS[v].adj.some(w => p.towns[w]);
  const next = new Uint8Array(VERTS.length);
  for (let v = 0; v < VERTS.length; v++) {
    if (!net[v]) continue;
    if (open(v)) { f[3] += B.corner[v]; f[5]++; }
    for (const e of VERTS[v].edges) {
      if (p.roads[e] !== -1) continue;
      const w = EDGES[e].a === v ? EDGES[e].b : EDGES[e].a;
      if (!net[w] && !next[w]) { next[w] = 1; if (open(w)) f[4] += B.corner[w]; }
    }
  }
  f[6] = tiles.size;
  f[7] = (p.longestLen && p.longestLen[s]) || 0;
  f[8] = f[5] ? 0 : f[7];
  // How near the hand is to a city (2 grain, 3 ore) and a settlement (one of four): 1 has both.
  const h = q.hand, toCity = (Math.max(2 - h.grain, 0) + Math.max(3 - h.ore, 0)) / 5;
  const toTown = ["lumber", "brick", "wool", "grain"].reduce((x, r) => x + Math.max(1 - h[r], 0), 0) / 4;
  f[9] = (2 - toCity - toTown) / 2;
  f[10] = handSize(h);
  f[11] = f[10] > HAND_LIMIT ? 1 : 0;
  f[12] = s === p.me ? q.dev.filter(c => !DEV[c.k].vp).length : q.dev.length;
  f[13] = q.knights;
  return f;
}

// Weights in points: what a card per roll of production is worth against a point, and so on. Tuned
// by playing (tools/arena.mjs); scale sets how many points ahead is nearly a sure win.
export const WEIGHTS = {
  vp: 1, production: 6, variety: 0.15, reach0: 1, reach1: 0.5, buildable: 0.08, tiles: 0.02, road: 0.03,
  roadStuck: 0.05, synergy: 0.3, cards: 0.04, overLimit: -0.3, devs: 0.35, knights: 0.15, scale: 3,
};
const score = (f, w) => FEATURE_NAMES.reduce((a, k, i) => a + w[k] * f[i], 0);

// How many points my score is ahead of the best of the others' (Infinity with nobody left).
function lead(p, me, w) {
  let best = -Infinity;
  p.players.forEach((q, s) => { if (s !== me && !q.out) best = Math.max(best, score(standing(p, s), w)); });
  return score(standing(p, me), w) - best;
}
// -1..1: that lead, squashed.
export function valueWith(w) {
  return (p, me) => { const d = lead(p, me, w); return d === Infinity ? 0.9 : 0.95 * tanh(d / w.scale); };
}
export const evaluate = valueWith(WEIGHTS);

// The network's inputs, if one is ever trained: my standing, then the best other's.
export const FEATURES = "settlers-v1";
const NAMES = [...FEATURE_NAMES.map(n => "me." + n), ...FEATURE_NAMES.map(n => "rival." + n), "players", "meToMove", "target"];
export function features(p, me) {
  let rival = null, best = -Infinity;
  p.players.forEach((q, s) => {
    if (s === me || q.out) return;
    const f = standing(p, s), v = score(f, WEIGHTS);
    if (v > best) { best = v; rival = f; }
  });
  return Float32Array.from([...standing(p, me), ...(rival || new Float64Array(FEATURE_NAMES.length)), p.players.length / 4,
    turnOf(p) === me ? 1 : 0, p.target / 10]);
}

// ---- Trades between players ---------------------------------------------------------------------
// What a computer seat says to the offer on the table: accept if the swap leaves it better placed
// against the leader, by its own value, else decline. null if there's nothing for it to answer.
const TRADE_MARGIN = 0.02;   // in points
export function respond(g, seat) {
  const o = g.offer;
  if (!o || g.winner !== -1 || seat === g.turn || g.players[seat].out || o.yes.includes(seat) || o.no.includes(seat)) return null;
  if (!has(g.players[seat].hand, o.get) || publicVP(g, g.turn) >= g.target - 2) return { type: "decline" };
  const p = encode(g, seat), q = copy(p);
  for (const r of RES) {
    q.players[seat].hand[r] += o.give[r] - o.get[r];
    q.players[g.turn].hand[r] += o.get[r] - o.give[r];
  }
  return lead(q, seat, WEIGHTS) > lead(p, seat, WEIGHTS) + TRADE_MARGIN ? { type: "accept" } : { type: "decline" };
}

export const ai = {
  encode, viewAs, moves, play, chance, turn, result, hash, evaluate, order, features, FEATURES, FEATURE_NAMES: NAMES, respond,
  action(m, p) { const k = KIND_OF[m]; return k.action(m - k.base, p, turnOf(p)); },
  moveOf(a, p) {
    if (!a || !p) return null;
    const s = turnOf(p);
    for (const k of KINDS) {
      if (k.type !== a.type || (k.match && !k.match(a))) continue;
      const i = k.of(a, p, s);
      if (Number.isInteger(i) && i >= 0 && i < k.n) return k.base + i;
    }
    return null;
  },
  describe(m, p) { const k = KIND_OF[m]; return k.name(m - k.base, p); },
  // The same search compiled from C++ (tools/cpp/settlers.cpp): many times the positions a second.
  engine: () => import("./engine.js").then(m => m.load()),
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players || 2 + Math.floor(rand() * 3);
      return newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" })), { target: 10 }, Math.floor(rand() * 1e9));
    },
  },
};
