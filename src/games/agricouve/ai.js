// Agricoula's computer player: the hook the search (ai/search.js) plays through (see games/index.js).
//
// The search plays rules.js itself: a farm visit is many clicks (take a space, build two rooms, a
// stable, done), so a move here is a whole visit, a short list of actions found by trying the work
// the space allows in a few sensible ways (rooms toward the house, fields beside fields, a handful of
// good pastures, sowing and baking by how much is needed) and kept if act() takes every click. At a
// harvest the one move is a feeding plan: let go of animals that don't fit, then cook or craft the
// goods that cost the fewest points per food while begging would cost more. The hub gets one click
// at a time (`action`); the next think plans the rest of the visit from where it stands.
//
// Only the round cards turned up so far are known: the rest of each stage is guessed in table order,
// and the move that ends a round is a chance over the cards its stage still has.
//
// A position is worth each player's points now, plus goods and family still to be put to work, minus
// the food the next harvest will be short, against the best rival.
import {
  SPACES, VERBS, CARDS, ANIMALS, SIDES, CELLS, MAX_FENCES, ROUNDS, HARVESTS, SOW, GOODS, stageOf, low,
  act, canTake, allowed, regions, fenceProblem, fenceCost, cookRate, bakeFood, fits, scoreSheet, need, turnOf, newGame,
} from "./rules.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("agricouve");

const SPACE_IDS = Object.keys(SPACES);
const cells = [...Array(CELLS).keys()];
const FEED = 0;              // the one move at a harvest
const PER_SPACE = 4;         // visits kept for each space (the best by a quick look)
const MID_VISIT = 8;         // completions kept when a visit is under way
const clone = o => JSON.parse(JSON.stringify(o));
const alive = g => g.players.map((_, s) => s).filter(s => !g.players[s].out);
const col = i => i % 5, row = i => Math.floor(i / 5);
const near = i => SIDES[i].map(x => x.n).filter(n => n >= 0);

// ---- Positions ----------------------------------------------------------------------------------
// The round cards not turned up yet, guessed: each stage's unseen cards in table order.
function guess(rounds, fixed) {
  const seen = new Set(rounds.slice(0, fixed)), out = rounds.slice(0, fixed);
  for (let r = fixed + 1; r <= ROUNDS; r++) {
    const id = SPACE_IDS.find(k => SPACES[k].stage === stageOf(r) && !seen.has(k));
    seen.add(id); out.push(id);
  }
  return out;
}
// pos: {g, fixed (round cards known), plans (filled on demand)}.
export function encode(g) {
  const c = clone({ ...g, log: [] });
  c.rounds = guess(c.rounds, c.round);
  return { g: c, fixed: c.round, plans: null };
}
export const turn = pos => turnOf(pos.g);

// Does the next move end the round (and turn up a card)?
function ending(g) {
  if (g.done) return false;
  if (g.phase === "feed") return g.players.filter(p => !p.fed).length === 1;
  if (HARVESTS.includes(g.round)) return false;
  const left = g.players.reduce((a, p) => a + (p.out ? 0 : p.left), 0);
  return g.doing ? left === 0 : left === 1;
}
export function chance(pos) {
  const g = pos.g;
  if (pos.fixed > g.round || g.round >= ROUNDS || !ending(g)) return null;
  const seen = new Set(g.rounds.slice(0, g.round)), stage = stageOf(g.round + 1);
  const left = SPACE_IDS.filter(k => SPACES[k].stage === stage && !seen.has(k));
  if (left.length < 2) return null;
  return left.map(id => {
    const rounds = g.rounds.slice(0, g.round);
    rounds.push(id);
    return [1 / left.length, { g: { ...g, rounds: guess(rounds, g.round + 1) }, fixed: g.round + 1, plans: null }];
  });
}

// ---- Plans: a move's clicks and where they lead ---------------------------------------------------
// Plays clicks one after another; null if one is refused. The copy kept for undo is dropped (the
// plans never undo), which halves what every later click has to copy.
function run(g, s, acts) {
  for (const a of acts) {
    g = act(g, s, a);
    if (!g) return null;
    g.before = null; g.log = [];
  }
  return g;
}
const step = (node, s, acts) => { const g = run(node.g, s, acts); return g && { g, acts: [...node.acts, ...acts] }; };

// The best few places for farm work, best first.
const by = (list, score) => list.map(x => [x, score(x)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
function roomCells(g, s) {
  return by(cells.filter(at => VERBS.room.ok(g, s, { at })), i => -col(i) * 2 - Math.abs(row(i) - 1));
}
function plowCells(g, s) {
  const p = g.players[s];
  return by(cells.filter(at => VERBS.plow.ok(g, s, { at })), i => 2 * near(i).filter(n => p.farm[n].t === "field").length + 0.3 * col(i) + (row(i) === 0 ? 1 : 0));
}
function stableCells(g, s) {
  const p = g.players[s], { of, list } = regions(p.fences);
  const pasture = i => list[of[i]].closed;
  return by(cells.filter(at => VERBS.stable.ok(g, s, { at })), i =>
    (pasture(i) ? 3 : 0) + near(i).filter(n => pasture(n)).length + (near(i).some(n => p.farm[n].t === "room") ? -0.5 : 0));
}

// Every connected group of up to four farm spaces: the shapes a new pasture can take.
const SHAPES = (() => {
  const seen = new Set(), out = [];
  const grow = set => {
    const key = [...set].sort((a, b) => a - b).join();
    if (seen.has(key)) return;
    seen.add(key); out.push([...set]);
    if (set.length < 4) for (const c of set) for (const n of near(c)) if (!set.includes(n)) grow([...set, n]);
  };
  for (const c of cells) grow([c]);
  return out;
})();
// Fence sets worth building: new pastures (next to the ones there are) and walls that split one in
// two, ranked by what they add for the wood.
function fencings(g, s) {
  const p = g.players[s], pending = g.doing.fences, have = new Set([...p.fences, ...pending]);
  const { of, list } = regions(p.fences), wood = p.goods.wood, out = [];
  const consider = (edges, gain) => {
    if (!edges.length || p.fences.length + pending.length + edges.length > MAX_FENCES) return;
    if ((fenceCost(g, s, pending.length + edges.length).wood || 0) > wood) return;
    if (fenceProblem(p, [...p.fences, ...pending, ...edges])) return;
    out.push([edges, gain - 0.35 * edges.length]);
  };
  for (const shape of SHAPES) {
    if (shape.some(i => p.farm[i].t || list[of[i]].closed)) continue;
    const edges = [...new Set(shape.flatMap(i => SIDES[i].filter(x => !shape.includes(x.n)).map(x => x.e)))].filter(e => !have.has(e));
    const stables = shape.filter(i => p.farm[i].stable).length;
    consider(edges, 1.5 + shape.length * (1 + 2 ** stables * 0.3) + stables);
  }
  for (const r of list) if (r.closed && r.cells.length > 1)
    for (const i of r.cells) for (const x of SIDES[i]) if (x.n > i && r.cells.includes(x.n) && !have.has(x.e)) consider([x.e], 1.4);
  return by(out, x => x[1]).slice(0, 5).map(x => x[0]);
}

// The ways to do one kind of work, each a list of nodes ({g, acts}) after it, prefixes included.
const WAYS = {
  room(node, s) { const out = []; for (let k = 0, n = node; k < 3 && n; k++) { const at = roomCells(n.g, s)[0]; n = at !== undefined && step(n, s, [{ type: "work", verb: "room", at }]); if (n) out.push(n); } return out; },
  stable(node, s) { const out = []; for (let k = 0, n = node; k < 2 && n; k++) { const at = stableCells(n.g, s)[0]; n = at !== undefined && step(n, s, [{ type: "work", verb: "stable", at }]); if (n) out.push(n); } return out; },
  plow: (node, s) => plowCells(node.g, s).slice(0, 2).map(at => step(node, s, [{ type: "work", verb: "plow", at }])),
  // Vegetables on some empty fields and grain on the rest, as far as the seed goes.
  sow(node, s) {
    const p = node.g.players[s], empty = cells.filter(i => p.farm[i].t === "field" && !p.farm[i].crop), out = [];
    for (let v = Math.min(p.goods.veg, empty.length); v >= 0; v--) {
      const gr = Math.min(p.goods.grain, empty.length - v);
      if (v + gr) out.push(step(node, s, empty.slice(0, v + gr).map((at, k) => ({ type: "work", verb: "sow", at, crop: k < v ? "veg" : "grain" }))));
      if (out.length >= 3) break;
    }
    return out;
  },
  // All the grain, or just what the next harvest is short.
  bake(node, s) {
    const g = node.g, p = g.players[s], short = Math.max(0, need(p) - p.goods.food), ns = new Set([p.goods.grain]);
    for (let n = 1; n <= p.goods.grain; n++) if (bakeFood(p, n) >= short) { ns.add(n); break; }
    return [...ns].filter(n => n > 0 && VERBS.bake.ok(g, s, { n })).map(n => step(node, s, [{ type: "work", verb: "bake", n }]));
  },
  renovate: (node, s) => [step(node, s, [{ type: "work", verb: "renovate" }])],
  major: (node, s) => node.g.majors.flatMap(id => [{ id }, { id, swap: true }]).filter(a => VERBS.major.ok(node.g, s, a)).map(a => step(node, s, [{ type: "work", verb: "major", ...a }])),
  fence: (node, s) => fencings(node.g, s).map(edges => step(node, s, edges.map(e => ({ type: "fence", e })))),
};
// Ends a visit: animals that don't fit are cooked (or let go), then done.
function finish(node, s) {
  const extra = [];
  let g = node.g;
  for (let k = 0; k < 20 && !fits(g.players[s]); k++) {
    const p = g.players[s], a = ANIMALS.filter(x => p.goods[x] > 0).sort((x, y) => p.goods[y] - p.goods[x])[0];
    const click = cookRate(p, a) ? { type: "cook", good: a } : { type: "release", animal: a };
    g = run(g, s, [click]);
    if (!g) return null;
    extra.push(click);
  }
  return step({ g, acts: [...node.acts, ...extra] }, s, [{ type: "done" }]);
}
// The ways to finish the visit under way: its work in the order the space lists it (a bake after an
// oven last), each done one of a few ways or not at all.
function completions(g, s, acts = []) {
  const S = SPACES[g.doing.space], order = [...new Set([...(S.does || []), "bake"])], out = [];
  const go = (node, i) => {
    if (i === order.length) { const f = finish(node, s); if (f) out.push(f); return; }
    const v = order[i];
    if (!allowed(node.g).includes(v)) return go(node, i + 1);
    if (S.first !== v || node.g.doing.used[v]) go(node, i + 1);
    for (const n of WAYS[v](node, s)) if (n) go(n, i + 1);
  };
  go({ g, acts }, 0);
  return out;
}
// The best `k` plans by a quick look at the mover's farm, one for each different farm.
function best(list, s, k) {
  const seen = new Set(), out = [];
  for (const n of list) {
    const key = JSON.stringify(n.g.players[s]) + n.g.majors.join();
    if (seen.has(key)) continue;
    seen.add(key);
    n.v = estimate(n.g, s);
    out.push(n);
  }
  return out.sort((a, b) => b.v - a.v).slice(0, k);
}

// At a harvest: animals that don't fit go first (cooked if they can be), then food from what costs
// the fewest points per food, while begging (3 points a food) would cost more.
function feeding(g, s) {
  const acts = [];
  const pts = g => scoreSheet(g.players[s]).total;
  for (let k = 0; k < 20 && !fits(g.players[s]); k++) {
    const p = g.players[s], a = ANIMALS.filter(x => p.goods[x] > 0).sort((x, y) => p.goods[y] - p.goods[x])[0];
    const click = cookRate(p, a) ? { type: "cook", good: a } : { type: "release", animal: a };
    g = run(g, s, [click]); acts.push(click);
  }
  for (let k = 0; k < 20 && g.players[s].goods.food < need(g.players[s]); k++) {
    const p = g.players[s], now = pts(g), short = need(p) - p.goods.food;
    const clicks = [
      ...p.cards.filter(id => CARDS[id].craft && !p.crafted.includes(id)).map(id => ({ type: "craft", id })),
      ...["veg", "grain", ...ANIMALS].filter(x => p.goods[x] > 0 && cookRate(p, x)).map(good => ({ type: "cook", good })),
    ];
    let pick = null, low = 3;
    for (const c of clicks) {
      const n = run(g, s, [c]);
      if (!n) continue;
      const q = n.players[s], food = Math.min(short, q.goods.food - p.goods.food);
      const pair = c.type === "cook" && ANIMALS.includes(c.good) && p.goods[c.good] === 2 ? 1 : 0;
      const cost = (now - pts(n) + pair) / food;
      if (food > 0 && cost < low) { low = cost; pick = [c, n]; }
    }
    if (!pick) break;
    acts.push(pick[0]); g = pick[1];
  }
  acts.push({ type: "feed" });
  return { g: run(g, s, [{ type: "feed" }]), acts };
}

// Every move from here, with its plan: {move: {acts, g, v}}.
function plansOf(pos) {
  if (pos.plans) return pos.plans;
  const g = pos.g, s = turnOf(g), plans = new Map();
  pos.plans = plans;
  if (s < 0) return plans;
  if (g.phase === "feed") { plans.set(FEED, feeding(g, s)); return plans; }
  if (g.doing) {
    best(completions(g, s), s, MID_VISIT).forEach((n, k) => plans.set(k, n));
    if (!plans.size) plans.set(0, { g: act(g, s, { type: "undo" }), acts: [{ type: "undo" }] });
    return plans;
  }
  g.open.forEach(id => {
    if (!canTake(g, s, id)) return;
    const picks = SPACES[id].pick ? SPACES[id].pick.map((_, k) => k) : [-1];
    for (const pick of picks) {
      const click = pick < 0 ? { type: "take", space: id } : { type: "take", space: id, pick };
      const n = run(g, s, [click]);
      if (!n) continue;
      const list = n.doing ? completions(n, s, [click]) : [{ g: n, acts: [click] }];
      best(list, s, PER_SPACE).forEach((x, k) => plans.set((SPACE_IDS.indexOf(id) * 8 + pick + 2) * 64 + k, x));
    }
  });
  return plans;
}
export const moves = pos => [...plansOf(pos).keys()];
export function play(pos, m) {
  const g = plansOf(pos).get(m).g;
  return { g, fixed: Math.max(pos.fixed, g.round), plans: null };
}
export function order(pos, list) {
  const plans = plansOf(pos);
  return list.sort((a, b) => (plans.get(b)?.v ?? 0) - (plans.get(a)?.v ?? 0));
}

// ---- Judging ------------------------------------------------------------------------------------
// What the goods will be worth: building material while there are rounds to use it, food for the
// harvests.
const WORTH = { wood: 0.3, clay: 0.35, reed: 0.4, stone: 0.5, food: 0.25 };
// The food the next harvest needs that nothing in hand (or about 1.5 food a visit before it) can
// make: begging cards to come.
function shortfall(g, s) {
  const p = g.players[s], h = HARVESTS.find(r => r >= g.round);
  if (g.phase === "feed" ? p.fed : h === undefined) return 0;
  let have = p.goods.food;
  for (const x of ["veg", "grain", ...ANIMALS]) {
    const keep = ANIMALS.includes(x) ? Math.min(p.goods[x], 2) : 0;
    have += (p.goods[x] - keep) * cookRate(p, x);
  }
  if (g.phase === "work") {
    have += p.farm.filter(c => c.crop).length + 1.5 * (p.left + p.people * (h - g.round));
    for (const c of p.cards) if (CARDS[c].craft) have += 1;
  }
  return Math.max(0, need(p) - have);
}
// A player's points as the game stands, plus what's to come.
function estimate(g, s) {
  const p = g.players[s];
  let v = scoreSheet(p).total;
  if (g.done) return v;
  const rounds = ROUNDS - g.round + (g.phase === "work" ? 1 : 0), f = Math.min(1, rounds / 4);
  for (const [k, w] of Object.entries(WORTH)) v += f * w * p.goods[k];
  v += 0.6 * ((g.phase === "work" ? p.left : 0) + p.people * (ROUNDS - g.round));
  const rooms = p.farm.filter(c => c.t === "room").length;
  if (rooms > p.people && p.people < 5 && rounds > 1) v += 1.5;
  if (rounds > 0) for (const a of ANIMALS) if (p.goods[a] >= 2) v += 0.5;
  if (rounds > 0 && !p.cards.some(c => CARDS[c].cook)) v -= 0.15 * rounds;   // no way to cook animals yet
  return v - 2.5 * shortfall(g, s);
}
const tanh = Math.tanh, MARGIN = 20, SOLO_MID = 30, SOLO_SPREAD = 15;
// Most points wins; alone, the result grades the score.
export function result(pos, me) {
  const g = pos.g;
  if (!g.done) return null;
  if (g.players[me].out) return -1;
  const live = alive(g), pts = s => scoreSheet(g.players[s]).total;
  if (live.length === 1) return 0.95 * tanh((pts(me) - SOLO_MID) / SOLO_SPREAD);
  const top = Math.max(...live.map(pts));
  return pts(me) < top ? -1 : live.filter(s => pts(s) === top).length > 1 ? 0 : 1;
}
export function evaluate(pos, me) {
  const g = pos.g, live = alive(g), est = s => estimate(g, s), mine = est(me);
  if (live.length === 1) return 0.95 * tanh((mine - SOLO_MID) / SOLO_SPREAD);
  let rival = -Infinity;
  for (const s of live) if (s !== me) rival = Math.max(rival, est(s));
  const d = mine - rival, T = ROUNDS - g.round;
  return 0.6 * tanh(d / (1.5 * Math.sqrt(T + 2) + 2)) + 0.35 * tanh(d / MARGIN);
}
// FNV over the state as text (the log aside), and the cards known.
export function hash(pos) {
  const t = JSON.stringify(pos.g) + pos.fixed;
  let a = 0x811c9dc5, b = 0x9e3779b1;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15); }
  return [a >>> 0, b >>> 0];
}
export const FEATURES = "agricouve-v1";
export const FEATURE_NAMES = ["me.estimate", "rival.estimate", "me.score", "rival.score", "roundsLeft", "me.people", "me.shortfall", "players", "meToMove"];
export function features(pos, me) {
  const g = pos.g;
  let r = -1;
  for (const s of alive(g)) if (s !== me && (r < 0 || estimate(g, s) > estimate(g, r))) r = s;
  if (r < 0) r = me;
  return Float32Array.from([estimate(g, me) / 50, estimate(g, r) / 50, scoreSheet(g.players[me]).total / 50, scoreSheet(g.players[r]).total / 50,
    (ROUNDS - g.round) / 14, g.players[me].people / 5, shortfall(g, me) / 10, g.players.length / 5, turnOf(g) === me ? 1 : 0]);
}

// ---- Talking to the hub -------------------------------------------------------------------------
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function say(a) {
  switch (a.type) {
    case "take": return tr(SPACES[a.space].name) + (a.pick !== undefined ? ` (${Object.entries(SPACES[a.space].pick[a.pick]).map(([k, n]) => tx("{n} {good}", { n, good: low(GOODS[k].label) })).join(", ")})` : "");
    case "work": return a.verb === "sow" ? (a.crop === "veg" ? tx("sow vegetables") : tx("sow grain")) : a.verb === "bake" ? tx("bake {n} grain", { n: a.n })
      : a.verb === "major" ? (a.swap ? tx("{card} for the fireplace", { card: low(CARDS[a.id].name) }) : low(CARDS[a.id].name)) : low(VERBS[a.verb].label);
    case "cook": return tx("cook {good}", { good: low(GOODS[a.good].label) });
    case "release": return tx("let a {animal} go", { animal: low(GOODS[a.animal].label) });
    case "craft": return tx("craft at {card}", { card: CARDS[a.id].the });
    case "feed": return tx("feed the family");
    case "undo": return tx("undo");
    default: return "";
  }
}
export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, order, features, FEATURES, FEATURE_NAMES,
  // A point or two moves the value little, so the levels' random pick is narrowed to match.
  temperature: 0.1,
  action: (m, pos) => plansOf(pos).get(m).acts[0],
  // A click is the first of the best plan that starts with it: picking a space is rated as that
  // space used well.
  moveOf(a, pos) {
    for (const [m, plan] of plansOf(pos)) if (same(plan.acts[0], a)) return m;
    return null;
  },
  describe(m, pos) {
    const plan = plansOf(pos).get(m);
    if (!plan) return String(m);
    const words = plan.acts.filter(a => a.type !== "fence" && a.type !== "done").map(say);
    const fences = plan.acts.filter(a => a.type === "fence").length;
    if (fences) words.push(tx("{n} {n|fence|fences}", { n: fences }));
    return words.filter(Boolean).join(", ");
  },
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players ? players.length : 1 + Math.floor(rand() * 4);
      const ps = players || Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
      return newGame(ps, {}, k => Math.floor(rand() * k));
    },
  },
};
