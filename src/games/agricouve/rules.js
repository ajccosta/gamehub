// Agricoula: the farming game. Put your family on action spaces to gather, build, plow, sow and grow
// the family, then feed everyone at each harvest. Fourteen rounds; the best-rounded farm wins.
// Pure functions over plain JSON state.
//
// This is the Family game: no occupations or minor improvements. Every card a player owns (today the
// major improvements) is an entry in CARDS and works through the same hooks, so those cards would be
// new entries, not new code:
//   the                    its name within a sentence (some languages want the article)
//   cost {goods}           what building it costs        pts n            points at the end
//   cook {good: food}      what one of each is worth     bake {per, max}  baking: food per grain, grain per bake
//   craft {good: food}     one good → food, once a harvest
//   bonus {good, at: [..]} end points for holding that many (1, 2, 3)
//   built(g, s)            when it's built                onSpace(g, s, id) after its owner takes a space
//   price(kind, cost, g, s) -> cost: changes what a room, stable, fence, renovation or card costs

import { scope } from "../../i18n.js";

const { msg, tr } = scope("agricouve");

// ---- Goods --------------------------------------------------------------------------------------
export const GOODS = {
  wood: { icon: "🪵", label: msg("Wood") }, clay: { icon: "🧱", label: msg("Clay") }, reed: { icon: "🎋", label: msg("Reed") },
  stone: { icon: "🪨", label: msg("Stone") }, grain: { icon: "🌾", label: msg("Grain") }, veg: { icon: "🥕", label: msg("Vegetable") },
  food: { icon: "🍲", label: msg("Food") }, sheep: { icon: "🐑", label: msg("Sheep") }, boar: { icon: "🐗", label: msg("Wild boar") },
  cattle: { icon: "🐄", label: msg("Cattle") },
};
export const ANIMALS = ["sheep", "boar", "cattle"];
export const HOUSE = { wood: { next: "clay", label: msg("Wooden hut") }, clay: { next: "stone", label: msg("Clay hut"), became: name => msg("{name} renovated to a clay hut", { name }) }, stone: { label: msg("Stone house"), became: name => msg("{name} renovated to a stone house", { name }) } };
export const MAX_PEOPLE = 5, MAX_FENCES = 15, MAX_STABLES = 4, ROUNDS = 14;
export const HARVESTS = [4, 7, 9, 11, 13, 14];
export const BEGGING = 3;

// ---- The farm: 3 rows of 5 spaces, cell i = row * 5 + column ------------------------------------
// Fences go on edges: 0–19 the horizontal ones (above row r, r = 0–3), 20–37 the vertical ones (left of
// column c, c = 0–5).
export const ROWS = 3, COLS = 5, CELLS = ROWS * COLS, EDGES = 38;
export const hEdge = (r, c) => r * COLS + c;
export const vEdge = (r, c) => (ROWS + 1) * COLS + r * (COLS + 1) + c;
// Each cell's four sides, N E S W: the edge and the cell across it (-1 outside the farm).
export const SIDES = Array.from({ length: CELLS }, (_, i) => {
  const r = Math.floor(i / COLS), c = i % COLS;
  return [
    { e: hEdge(r, c), n: r > 0 ? i - COLS : -1 },
    { e: vEdge(r, c + 1), n: c < COLS - 1 ? i + 1 : -1 },
    { e: hEdge(r + 1, c), n: r < ROWS - 1 ? i + COLS : -1 },
    { e: vEdge(r, c), n: c > 0 ? i - 1 : -1 },
  ];
});
// The cells on either side of each edge (-1 outside).
export const EDGE_CELLS = Array.from({ length: EDGES }, () => []);
SIDES.forEach((sides, i) => sides.forEach(({ e }) => EDGE_CELLS[e].push(i)));
for (const c of EDGE_CELLS) if (c.length === 1) c.push(-1);
const near = i => SIDES[i].map(s => s.n).filter(n => n >= 0);

// The farm split by fences into regions; a region the fences close off from outside is a pasture.
export function regions(fences) {
  const f = new Set(fences), of = Array(CELLS).fill(-1), list = [];
  for (let i = 0; i < CELLS; i++) {
    if (of[i] >= 0) continue;
    const r = { cells: [], closed: true }, todo = [i];
    of[i] = list.length;
    while (todo.length) {
      const c = todo.pop();
      r.cells.push(c);
      for (const s of SIDES[c]) {
        if (f.has(s.e)) continue;
        if (s.n < 0) r.closed = false;
        else if (of[s.n] < 0) { of[s.n] = list.length; todo.push(s.n); }
      }
    }
    r.cells.sort((a, b) => a - b);
    list.push(r);
  }
  return { list, of, pastures: list.filter(r => r.closed) };
}
const inPasture = (p, i) => { const r = regions(p.fences); return r.list[r.of[i]].closed; };

// What's wrong with a set of fences, or "" if nothing is: every fence must close off a pasture, pastures
// hold no rooms or fields and all touch each other.
export function fenceProblem(p, fences) {
  if (fences.length > MAX_FENCES) return msg("At most {n} fences", { n: MAX_FENCES });
  const { list, of, pastures } = regions(fences);
  for (const e of fences) {
    const [a, b] = EDGE_CELLS[e], ra = of[a], rb = b < 0 ? -1 : of[b];
    if (ra === rb || !(list[ra].closed || (rb >= 0 && list[rb].closed))) return msg("Every fence must close off a pasture");
  }
  for (const r of pastures) if (r.cells.some(i => p.farm[i].t)) return msg("Pastures can't hold rooms or fields");
  const cells = pastures.flatMap(r => r.cells);
  if (cells.length) {
    const seen = new Set([cells[0]]), todo = [cells[0]];
    while (todo.length) for (const n of near(todo.pop())) if (cells.includes(n) && !seen.has(n)) { seen.add(n); todo.push(n); }
    if (seen.size < cells.length) return msg("Pastures must touch each other");
  }
  return "";
}

// ---- Animals ------------------------------------------------------------------------------------
// Where animals can live: each pasture holds 2 a space, doubled by every stable in it; a stable on its
// own holds 1; the house keeps one pet. Each place holds one kind.
export function homes(p) {
  const { of, list } = regions(p.fences), out = [];
  for (const r of list) if (r.closed) out.push({ cap: 2 * r.cells.length * 2 ** r.cells.filter(i => p.farm[i].stable).length, cells: r.cells });
  p.farm.forEach((c, i) => { if (c.stable && !list[of[i]].closed) out.push({ cap: 1, cells: [i] }); });
  out.push({ cap: 1, cells: [], house: true });
  return out;
}
// Puts the animals in their homes: the kind for each home (or null), or null if they don't fit.
export function arrange(p, counts = p.goods) {
  const hs = homes(p).map((h, k) => ({ ...h, k })).sort((a, b) => b.cap - a.cap), memo = new Set();
  const pick = Array(hs.length).fill(null);
  const go = (i, left) => {
    if (ANIMALS.every(a => left[a] <= 0)) return true;
    if (i === hs.length) return false;
    const key = i + ":" + ANIMALS.map(a => Math.max(0, left[a])).join(",");
    if (memo.has(key)) return false;
    for (const a of ANIMALS) if (left[a] > 0) {
      pick[hs[i].k] = a;
      if (go(i + 1, { ...left, [a]: left[a] - hs[i].cap })) return true;
    }
    pick[hs[i].k] = null;
    if (go(i + 1, left)) return true;
    memo.add(key);
    return false;
  };
  return go(0, Object.fromEntries(ANIMALS.map(a => [a, counts[a] || 0]))) ? pick : null;
}
export const fits = p => !!arrange(p);

// ---- Cards: the major improvements, and later minor improvements and occupations ----------------
const COOK_FIRE = { veg: 2, sheep: 2, boar: 2, cattle: 3 }, COOK_HEARTH = { veg: 3, sheep: 2, boar: 3, cattle: 4 };
export const CARDS = {
  fireplace2: { name: msg("Fireplace"), the: msg("the fireplace"), icon: "🔥", kind: "fireplace", cost: { clay: 2 }, pts: 1, cook: COOK_FIRE, bake: { per: 2 } },
  fireplace3: { name: msg("Fireplace"), the: msg("the fireplace"), icon: "🔥", kind: "fireplace", cost: { clay: 3 }, pts: 1, cook: COOK_FIRE, bake: { per: 2 } },
  hearth4: { name: msg("Cooking hearth"), the: msg("the cooking hearth"), icon: "🍳", kind: "hearth", swap: "fireplace", cost: { clay: 4 }, pts: 1, cook: COOK_HEARTH, bake: { per: 3 } },
  hearth5: { name: msg("Cooking hearth"), the: msg("the cooking hearth"), icon: "🍳", kind: "hearth", swap: "fireplace", cost: { clay: 5 }, pts: 1, cook: COOK_HEARTH, bake: { per: 3 } },
  clayOven: { name: msg("Clay oven"), the: msg("the clay oven"), icon: "🫓", cost: { clay: 3, stone: 1 }, pts: 2, bake: { per: 5, max: 1 }, bakeNow: true },
  stoneOven: { name: msg("Stone oven"), the: msg("the stone oven"), icon: "🥖", cost: { clay: 1, stone: 3 }, pts: 3, bake: { per: 4, max: 2 }, bakeNow: true },
  joinery: { name: msg("Joinery"), the: msg("the joinery"), icon: "🪚", cost: { wood: 2, stone: 2 }, pts: 2, craft: { wood: 2 }, bonus: { good: "wood", at: [3, 5, 7] } },
  pottery: { name: msg("Pottery"), the: msg("the pottery"), icon: "🏺", cost: { clay: 2, stone: 2 }, pts: 2, craft: { clay: 2 }, bonus: { good: "clay", at: [3, 5, 7] } },
  basket: { name: msg("Basketmaker's workshop"), the: msg("the basketmaker's workshop"), icon: "🧺", cost: { reed: 2, stone: 2 }, pts: 2, craft: { reed: 3 }, bonus: { good: "reed", at: [2, 4, 5] } },
  well: { name: msg("Well"), the: msg("the well"), icon: "⛲", cost: { wood: 1, stone: 3 }, pts: 4,
    built(g, s) { const f = g.players[s].future; for (let r = g.round + 1; r <= Math.min(ROUNDS, g.round + 5); r++) f[r] = (f[r] || 0) + 1; } },
};
export const MAJORS = Object.keys(CARDS);
const cardsOf = p => p.cards.map(id => CARDS[id]);
// Runs every card's `name` hook over a value: price, and anything else a card might change later.
const fold = (g, s, name, value, ...args) => cardsOf(g.players[s]).reduce((v, c) => c[name] ? c[name](v, g, s, ...args) : v, value);
const call = (g, s, name, ...args) => { for (const c of cardsOf(g.players[s])) if (c[name]) c[name](g, s, ...args); };

// Food for one of a good: animals need a cooking improvement; grain and vegetables are 1 raw.
export function cookRate(p, good) {
  const raw = good === "grain" || good === "veg" ? 1 : 0;
  return Math.max(raw, ...cardsOf(p).map(c => (c.cook && c.cook[good]) || 0));
}
const canBake = p => cardsOf(p).some(c => c.bake);
// Food for baking n grain at once: each oven bakes its few, the best fireplace or hearth the rest.
export function bakeFood(p, n) {
  let food = 0;
  for (const b of cardsOf(p).filter(c => c.bake).map(c => c.bake).sort((a, b) => b.per - a.per)) {
    const k = Math.min(n, b.max ?? Infinity);
    food += k * b.per; n -= k;
  }
  return n ? 0 : food;
}

// ---- Action spaces ------------------------------------------------------------------------------
// gain: goods each time · acc: goods piled up each round · pick: one of these · does: farm work to choose
// from (first: the one that must come first) · grow: family growth (room: only with a spare room) ·
// stage: a round card from that stage (else always open) · players: only at these player counts.
export const SPACES = {
  build: { name: msg("Farm expansion"), icon: "🏠", text: msg("Build rooms and/or stables"), does: ["room", "stable"] },
  meeting: { name: msg("Meeting place"), icon: "🔔", text: msg("Become the starting player"), start: true },
  grain: { name: msg("Grain seeds"), icon: "🌾", gain: { grain: 1 } },
  farmland: { name: msg("Farmland"), icon: "🚜", text: msg("Plow 1 field"), does: ["plow"] },
  labor: { name: msg("Day laborer"), icon: "🧑‍🌾", gain: { food: 2 } },
  forest: { name: msg("Forest"), icon: "🌲", acc: { wood: 3 }, solo: { wood: 2 } },
  clayPit: { name: msg("Clay pit"), icon: "🟫", acc: { clay: 1 } },
  reedBank: { name: msg("Reed bank"), icon: "🎋", acc: { reed: 1 } },
  fishing: { name: msg("Fishing"), icon: "🎣", acc: { food: 1 } },
  // Extra spaces for bigger tables.
  market3: { name: msg("Resource market"), icon: "⚖️", pick: [{ reed: 1 }, { stone: 1 }], players: [3] },
  hollow3: { name: msg("Hollow"), icon: "🕳️", acc: { clay: 2 }, players: [3] },
  copse: { name: msg("Copse"), icon: "🌳", acc: { wood: 1 }, players: [4] },
  grove: { name: msg("Grove"), icon: "🌲", acc: { wood: 2 }, players: [4] },
  hollow4: { name: msg("Hollow"), icon: "🕳️", acc: { clay: 2 }, players: [4] },
  market4: { name: msg("Resource market"), icon: "⚖️", gain: { reed: 1, stone: 1, food: 1 }, players: [4] },
  players4: { name: msg("Traveling players"), icon: "🎭", acc: { food: 1 }, players: [4] },
  thicket: { name: msg("Thicket"), icon: "🌲", acc: { wood: 4 }, players: [5] },
  hollow5: { name: msg("Hollow"), icon: "🕳️", acc: { clay: 3 }, players: [5] },
  market5: { name: msg("Resource market"), icon: "⚖️", gain: { reed: 1, stone: 1, wood: 1 }, players: [5] },
  animals5: { name: msg("Animal market"), icon: "🐮", pick: [{ sheep: 1, food: 1 }, { boar: 1 }, { cattle: 1, food: -1 }], players: [5] },
  players5: { name: msg("Traveling players"), icon: "🎭", acc: { food: 1 }, players: [5] },
  seeds5: { name: msg("Vegetable seeds"), icon: "🥕", gain: { veg: 1 }, players: [5] },
  // The round cards, turned up one a round in stage order, shuffled within each stage.
  sheep: { name: msg("Sheep market"), icon: "🐑", acc: { sheep: 1 }, stage: 1 },
  fences: { name: msg("Fencing"), icon: "🪵", text: msg("Build fences: 1 wood each"), does: ["fence"], stage: 1 },
  major: { name: msg("Major improvement"), icon: "🔥", text: msg("Build a major improvement"), does: ["major"], first: "major", stage: 1 },
  sowBake: { name: msg("Grain utilization"), icon: "🍞", text: msg("Sow and/or bake bread"), does: ["sow", "bake"], stage: 1 },
  family: { name: msg("Family growth"), icon: "👶", text: msg("Have a child, if you have a spare room"), grow: "room", stage: 2 },
  quarryW: { name: msg("Western quarry"), icon: "🪨", acc: { stone: 1 }, stage: 2 },
  renovate: { name: msg("House redevelopment"), icon: "🧱", text: msg("Renovate, then a major improvement"), does: ["renovate", "major"], first: "renovate", stage: 2 },
  vegSeeds: { name: msg("Vegetable seeds"), icon: "🥕", gain: { veg: 1 }, stage: 3 },
  pigs: { name: msg("Pig market"), icon: "🐗", acc: { boar: 1 }, stage: 3 },
  quarryE: { name: msg("Eastern quarry"), icon: "🪨", acc: { stone: 1 }, stage: 4 },
  cattle: { name: msg("Cattle market"), icon: "🐄", acc: { cattle: 1 }, stage: 4 },
  cultivate: { name: msg("Cultivation"), icon: "🌱", text: msg("Plow 1 field and/or sow"), does: ["plow", "sow"], stage: 5 },
  urgent: { name: msg("Urgent wish for children"), icon: "🍼", text: msg("Have a child, even without a room"), grow: "any", stage: 5 },
  redevelop: { name: msg("Farm redevelopment"), icon: "🏡", text: msg("Renovate, then build fences"), does: ["renovate", "fence"], first: "renovate", stage: 6 },
};
export const STAGES = [[1, 4], [5, 7], [8, 9], [10, 11], [12, 13], [14, 14]]; // first and last round of each
export const stageOf = round => STAGES.findIndex(([a, b]) => round >= a && round <= b) + 1;
const gainOf = (g, id) => (g.players.length === 1 && SPACES[id].solo) || SPACES[id].acc;

// ---- Farm work: what the `does` of a space can be. Each is one entry -----------------------------
// run gives the log line, if any · before: what to say when it must come first and hasn't yet
// once: at most once a visit · cell: done on a farm space (a.at) · ok(g, s, a): allowed now · run(g, s, a)
const has = (p, cost) => Object.entries(cost).every(([k, n]) => (p.goods[k] || 0) >= n);
const pay = (p, cost) => { for (const [k, n] of Object.entries(cost)) p.goods[k] -= n; };
const roomCount = p => p.farm.filter(c => c.t === "room").length;
const free = (p, i) => !p.farm[i].t && !p.farm[i].stable;
export const roomCost = (g, s) => fold(g, s, "price", { [g.players[s].house]: 5, reed: 2 }, "room");
export const stableCost = (g, s) => fold(g, s, "price", { wood: 2 }, "stable");
export const fenceCost = (g, s, n) => fold(g, s, "price", { wood: n }, "fence");
export const renovateCost = (g, s) => { const p = g.players[s]; return fold(g, s, "price", { [HOUSE[p.house].next]: roomCount(p), reed: 1 }, "renovate"); };
// A card's cost; a cooking hearth can instead be had by handing back a fireplace (`swap`).
export const cardCost = (g, s, id) => fold(g, s, "price", CARDS[id].cost, "card", id);
const swapFor = (p, id) => CARDS[id].swap && p.cards.find(c => CARDS[c].kind === CARDS[id].swap);
export const SOW = { grain: 3, veg: 2 };

export const VERBS = {
  room: { label: msg("Room"), cell: true,
    ok: (g, s, a) => { const p = g.players[s]; return free(p, a.at) && !inPasture(p, a.at) && near(a.at).some(n => p.farm[n].t === "room") && has(p, roomCost(g, s)); },
    run(g, s, a) { const p = g.players[s]; pay(p, roomCost(g, s)); p.farm[a.at].t = "room"; } },
  stable: { label: msg("Stable"), cell: true,
    ok: (g, s, a) => { const p = g.players[s]; return !p.farm[a.at].t && !p.farm[a.at].stable && p.farm.filter(c => c.stable).length < MAX_STABLES && has(p, stableCost(g, s)); },
    run(g, s, a) { const p = g.players[s]; pay(p, stableCost(g, s)); p.farm[a.at].stable = 1; } },
  plow: { label: msg("Plow"), cell: true, once: true,
    ok: (g, s, a) => { const p = g.players[s], fields = p.farm.some(c => c.t === "field"); return free(p, a.at) && !inPasture(p, a.at) && (!fields || near(a.at).some(n => p.farm[n].t === "field")); },
    run(g, s, a) { g.players[s].farm[a.at].t = "field"; } },
  sow: { label: msg("Sow"), cell: true,
    ok: (g, s, a) => { const p = g.players[s], c = p.farm[a.at]; return c.t === "field" && !c.crop && SOW[a.crop] && p.goods[a.crop] > 0; },
    run(g, s, a) { const p = g.players[s]; p.goods[a.crop]--; p.farm[a.at].crop = { k: a.crop, n: SOW[a.crop] }; } },
  bake: { label: msg("Bake"), once: true,
    ok: (g, s, a) => { const p = g.players[s]; return Number.isInteger(a.n) && a.n > 0 && a.n <= p.goods.grain && bakeFood(p, a.n) > 0; },
    run(g, s, a) { const p = g.players[s], food = bakeFood(p, a.n); p.goods.grain -= a.n; p.goods.food += food; return msg("{name} baked {n} 🌾 into {food} 🍲", { name: p.name, n: a.n, food }); } },
  renovate: { label: msg("Renovate"), before: msg("Renovate first"), once: true,
    ok: (g, s) => { const p = g.players[s]; return !!HOUSE[p.house].next && has(p, renovateCost(g, s)); },
    run(g, s) { const p = g.players[s]; pay(p, renovateCost(g, s)); p.house = HOUSE[p.house].next; return HOUSE[p.house].became(p.name); } },
  major: { label: msg("Improvement"), before: msg("Improvement first"), once: true,
    ok: (g, s, a) => { const p = g.players[s]; return g.majors.includes(a.id) && (a.swap ? !!swapFor(p, a.id) : has(p, cardCost(g, s, a.id))); },
    run(g, s, a) {
      const p = g.players[s], c = CARDS[a.id];
      if (a.swap) { const back = swapFor(p, a.id); p.cards.splice(p.cards.indexOf(back), 1); g.majors.push(back); }
      else pay(p, cardCost(g, s, a.id));
      g.majors.splice(g.majors.indexOf(a.id), 1);
      p.cards.push(a.id);
      if (c.built) c.built(g, s);
      if (c.bakeNow) g.doing.extra.push("bake");
      return msg("{name} built {card}", { name: p.name, card: c.the });
    } },
  // Fences are put down one by one (the `fence` move) and paid for and checked on `done`.
  fence: { label: msg("Fences") },
};
// Can this work be done anywhere right now? (For lighting up spaces and tools.)
export function canVerb(g, s, v) {
  const V = VERBS[v], p = g.players[s];
  if (v === "fence") return p.fences.length < MAX_FENCES && has(p, fenceCost(g, s, 1));
  if (v === "bake") return V.ok(g, s, { n: 1 });
  if (v === "major") return g.majors.some(id => V.ok(g, s, { id }) || V.ok(g, s, { id, swap: true }));
  if (v === "sow") return Object.keys(SOW).some(crop => p.farm.some((_, at) => V.ok(g, s, { at, crop })));
  if (V.cell) return p.farm.some((_, at) => V.ok(g, s, { at }));
  return V.ok(g, s, {});
}

// ---- Scoring ------------------------------------------------------------------------------------
// tiers: the counts that score 1, 2, 3, 4 (below the first: -1) · per: points each.
const fieldsOf = p => p.farm.filter(c => c.t === "field");
const onFields = (p, k) => fieldsOf(p).reduce((a, c) => a + (c.crop && c.crop.k === k ? c.crop.n : 0), 0);
export const SCORING = [
  { label: msg("Fields"), icon: "🟫", count: p => fieldsOf(p).length, tiers: [2, 3, 4, 5] },
  { label: msg("Pastures"), icon: "🟩", count: p => regions(p.fences).pastures.length, tiers: [1, 2, 3, 4] },
  { label: msg("Grain"), icon: "🌾", count: p => p.goods.grain + onFields(p, "grain"), tiers: [1, 4, 6, 8] },
  { label: msg("Vegetables"), icon: "🥕", count: p => p.goods.veg + onFields(p, "veg"), tiers: [1, 2, 3, 4] },
  { label: msg("Sheep"), icon: "🐑", count: p => p.goods.sheep, tiers: [1, 4, 6, 8] },
  { label: msg("Wild boar"), icon: "🐗", count: p => p.goods.boar, tiers: [1, 3, 5, 7] },
  { label: msg("Cattle"), icon: "🐄", count: p => p.goods.cattle, tiers: [1, 2, 4, 6] },
  { label: msg("Unused spaces"), icon: "⬜", count: p => p.farm.filter((c, i) => free(p, i) && !inPasture(p, i)).length, per: () => -1 },
  { label: msg("Fenced stables"), icon: "🛖", count: p => p.farm.filter((c, i) => c.stable && inPasture(p, i)).length, per: () => 1 },
  { label: msg("Rooms"), icon: "🏠", count: roomCount, per: p => ({ wood: 0, clay: 1, stone: 2 })[p.house] },
  { label: msg("Family"), icon: "👤", count: p => p.people, per: () => 3 },
  { label: msg("Begging cards"), icon: "🥺", count: p => p.begging, per: () => -BEGGING },
  { label: msg("Improvements"), icon: "🔥", count: p => p.cards.length, points: p => cardsOf(p).reduce((a, c) => a + (c.pts || 0), 0) },
  { label: msg("Bonus"), icon: "⭐", count: p => cardsOf(p).filter(c => c.bonus).length,
    points: p => cardsOf(p).reduce((a, c) => a + (c.bonus ? c.bonus.at.filter(n => p.goods[c.bonus.good] >= n).length : 0), 0) },
];
const tier = (n, at) => n < at[0] ? -1 : at.filter(k => n >= k).length;
export function scoreSheet(p) {
  const rows = SCORING.map(r => {
    const n = r.count(p);
    return { label: r.label, icon: r.icon, n, pts: r.points ? r.points(p) : r.tiers ? tier(n, r.tiers) : n * r.per(p) };
  });
  return { rows, total: rows.reduce((a, r) => a + r.pts, 0) };
}

// ---- Small helpers ------------------------------------------------------------------------------
export const clone = o => JSON.parse(JSON.stringify(o));
export const defaultRng = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = rng(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
const alive = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);
const add = (p, goods) => { for (const [k, n] of Object.entries(goods)) p.goods[k] = (p.goods[k] || 0) + n; };
export const goodsText = goods => Object.entries(goods).filter(([, n]) => n).map(([k, n]) => `${n}${GOODS[k].icon}`).join(" ");
export const low = text => tr(text).toLowerCase(); // a name from these tables, within a sentence
export const need = p => 2 * p.people - p.babies; // food at a harvest: babies born this round eat 1

export const SETTINGS = [];

// ---- A new game ---------------------------------------------------------------------------------
export function newGame(players, settings = {}, rng = defaultRng) {
  const n = players.length;
  const open = Object.keys(SPACES).filter(id => !SPACES[id].stage && (!SPACES[id].players || SPACES[id].players.includes(n)));
  const rounds = STAGES.flatMap((_, k) => shuffle(Object.keys(SPACES).filter(id => SPACES[id].stage === k + 1), rng));
  const start = rng(n);
  const g = {
    players: players.map((p, i) => ({
      name: p.name, color: p.color, out: false,
      people: 2, babies: 0, left: 2, house: "wood", begging: 0, cards: [], fences: [], future: {}, fed: true, crafted: [],
      farm: Array.from({ length: CELLS }, (_, c) => ({ t: c === COLS || c === 2 * COLS ? "room" : "", stable: 0, crop: null })),
      goods: { wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, veg: 0, food: n === 1 ? 0 : i === start ? 2 : 3, sheep: 0, boar: 0, cattle: 0 },
    })),
    round: 0, rounds, open, spaces: {}, majors: MAJORS.slice(),
    start, turn: start, phase: "work", doing: null, before: null,
    log: [], done: false, winners: [],
  };
  for (const id of open) g.spaces[id] = { acc: {}, who: -1, kid: false };
  startRound(g);
  return g;
}

// ---- Rounds -------------------------------------------------------------------------------------
function startRound(g) {
  g.round++;
  const card = g.rounds[g.round - 1];
  g.open.push(card);
  g.spaces[card] = { acc: {}, who: -1, kid: false };
  for (const id of g.open) {
    const sp = g.spaces[id], more = gainOf(g, id);
    sp.who = -1; sp.kid = false;
    if (more) for (const [k, n] of Object.entries(more)) sp.acc[k] = (sp.acc[k] || 0) + n;
  }
  for (const p of g.players) {
    p.left = p.out ? 0 : p.people; p.babies = 0;
    if (p.future[g.round]) { p.goods.food += p.future[g.round]; delete p.future[g.round]; }
  }
  g.phase = "work";
  g.log.push(msg("Round {n}: {space}", { n: g.round, space: SPACES[card].name }));
  g.turn = g.start;
  if (g.players[g.turn].out) nextTurn(g);
}

function nextTurn(g) {
  g.doing = null; g.before = null;
  const n = g.players.length;
  for (let k = 1; k <= n; k++) {
    const s = (g.turn + k) % n;
    if (!g.players[s].out && g.players[s].left > 0) { g.turn = s; return; }
  }
  if (HARVESTS.includes(g.round)) harvest(g);
  else startRound(g);
}

// Fields give one of what's on them, then everyone feeds their family (all at once, see `feed`).
function harvest(g) {
  for (const p of g.players) {
    for (const c of p.farm) if (c.crop) { p.goods[c.crop.k]++; if (!--c.crop.n) c.crop = null; }
    p.fed = p.out; p.crafted = [];
  }
  g.phase = "feed";
  g.log.push(msg("Harvest: the fields are in, time to feed the family"));
  afterFeed(g);
}

// Once everyone has eaten, every kind of animal with a pair has one young, if there's room for it.
function afterFeed(g) {
  if (g.players.some(p => !p.fed)) return;
  for (const p of g.players) {
    if (p.out) continue;
    const pairs = ANIMALS.filter(a => p.goods[a] >= 2);
    let best = [];
    for (let m = 1; m < 1 << pairs.length; m++) {
      const born = pairs.filter((_, k) => m >> k & 1);
      if (born.length > best.length && arrange(p, { ...p.goods, ...Object.fromEntries(born.map(a => [a, p.goods[a] + 1])) })) best = born;
    }
    for (const a of best) p.goods[a]++;
    if (best.length) g.log.push(msg("{name}'s {animals} had young", { name: p.name, animals: best.map(a => GOODS[a].icon).join("") }));
  }
  if (g.round >= ROUNDS) finish(g);
  else startRound(g);
}

function finish(g) {
  g.done = true; g.phase = "done"; g.doing = null; g.before = null;
  const live = alive(g), pts = live.map(s => scoreSheet(g.players[s]).total), top = Math.max(...pts);
  g.winners = live.filter((s, k) => pts[k] === top);
}

// ---- Taking a space -----------------------------------------------------------------------------
export function canTake(g, s, id) {
  const sp = g.spaces[id], S = SPACES[id], p = g.players[s];
  if (!sp || sp.who !== -1 || g.phase !== "work" || g.turn !== s || g.doing || !p.left) return false;
  if (S.grow) return p.people < MAX_PEOPLE && (S.grow === "any" || roomCount(p) > p.people);
  if (S.does) return S.first ? canVerb(g, s, S.first) : S.does.some(v => canVerb(g, s, v));
  if (S.pick) return S.pick.some(o => has(p, Object.fromEntries(Object.entries(o).map(([k, n]) => [k, -n]))));
  return true;
}

function take(g, s, a) {
  const id = a.space, S = SPACES[id], sp = g.spaces[id], p = g.players[s];
  if (!canTake(g, s, id)) return false;
  const before = clone(g);
  sp.who = s; p.left--;
  const got = { ...sp.acc, ...(S.gain || {}) };
  if (S.pick) {
    const o = S.pick[a.pick];
    if (!o || !has(p, Object.fromEntries(Object.entries(o).map(([k, n]) => [k, -n])))) return false;
    Object.assign(got, o);
  }
  add(p, got); sp.acc = {};
  const what = goodsText(got);
  if (S.start) { g.start = s; g.log.push(msg("{name} will start next round", { name: p.name })); }
  if (S.grow) { p.people++; p.babies++; sp.kid = true; g.log.push(msg("{name} had a child", { name: p.name })); }
  else if (what) g.log.push(msg("{name}: {goods}", { name: p.name, goods: what }));
  call(g, s, "onSpace", id);
  g.doing = { space: id, used: {}, fences: [], extra: [] };
  g.before = before;
  if (!S.does && fits(p)) nextTurn(g);
  return true;
}

// The work a space still allows: its own, plus a bake after building an oven.
export function allowed(g) {
  const d = g.doing;
  if (!d) return [];
  const S = SPACES[d.space], all = [...(S.does || []), ...d.extra];
  if (S.first && !d.used[S.first]) return [S.first];
  return all.filter(v => !(VERBS[v].once && d.used[v] >= all.filter(x => x === v).length));
}

// Whether `done` would go through now, or what's still in the way.
export function doneProblem(g) {
  const d = g.doing, S = SPACES[d.space], p = g.players[g.turn];
  if (S.first && !d.used[S.first]) return VERBS[S.first].before;
  if (S.does && !Object.keys(d.used).length && !d.fences.length) return msg("Do something first, or undo");
  if (d.fences.length) {
    const bad = fenceProblem(p, [...p.fences, ...d.fences]);
    if (bad) return bad;
    if (!has(p, fenceCost(g, g.turn, d.fences.length))) return msg("Not enough wood for {n} {n|fence|fences}", { n: d.fences.length });
  }
  if (!fits(p)) return msg("Too many animals: cook or let some go");
  return "";
}

// ---- Moves --------------------------------------------------------------------------------------
const onTurn = (g, s) => g.phase === "work" && s === g.turn;
const feeding = (g, s) => g.phase === "feed" && !g.players[s].fed;
const MOVES = {
  // {type: "take", space, pick?}: put a family member on a space.
  take: { when: (g, s) => onTurn(g, s) && !g.doing, run: take },
  // {type: "work", verb, at?, crop?, n?, id?, swap?}: farm work the space allows.
  work: { when: (g, s) => onTurn(g, s) && g.doing, run(g, s, a) {
    const V = VERBS[a.verb];
    if (!V || !V.run || !allowed(g).includes(a.verb) || (V.cell && !Object.hasOwn(g.players[s].farm, a.at)) || !V.ok(g, s, a)) return false;
    const said = V.run(g, s, a);
    g.doing.used[a.verb] = (g.doing.used[a.verb] || 0) + 1;
    if (said) g.log.push(said);
  } },
  // {type: "fence", e}: put a fence on an edge, or take back one put there this visit.
  fence: { when: (g, s) => onTurn(g, s) && g.doing && allowed(g).includes("fence"), run(g, s, a) {
    const p = g.players[s], f = g.doing.fences;
    if (!Number.isInteger(a.e) || a.e < 0 || a.e >= EDGES || p.fences.includes(a.e)) return false;
    if (f.includes(a.e)) f.splice(f.indexOf(a.e), 1);
    else if (p.fences.length + f.length < MAX_FENCES) f.push(a.e);
    else return false;
  } },
  // {type: "enclose", at}: fence a space in on every open side, or, if it's fenced in already, take
  // back the new fences around it that close it off from outside.
  enclose: { when: (g, s) => onTurn(g, s) && g.doing && allowed(g).includes("fence"), run(g, s, a) {
    const p = g.players[s], f = g.doing.fences, sides = SIDES[a.at];
    if (!Array.isArray(sides)) return false;
    const all = new Set([...p.fences, ...f]), open = sides.filter(x => !all.has(x.e));
    if (open.length) {
      if (p.fences.length + f.length + open.length > MAX_FENCES) return false;
      f.push(...open.map(x => x.e));
      return;
    }
    const { list, of } = regions([...all]);
    const back = sides.filter(x => f.includes(x.e) && (x.n < 0 || !list[of[x.n]].closed || of[x.n] === of[a.at]));
    if (!back.length) return false;
    for (const x of back) f.splice(f.indexOf(x.e), 1);
  } },
  // {type: "done"}: finish this visit (pays for the fences).
  done: { when: (g, s) => onTurn(g, s) && g.doing, run(g, s) {
    if (doneProblem(g)) return false;
    const p = g.players[s], f = g.doing.fences;
    if (f.length) { pay(p, fenceCost(g, s, f.length)); p.fences.push(...f); g.log.push(msg("{name} built {n} {n|fence|fences}", { name: p.name, n: f.length })); }
    nextTurn(g);
  } },
  // {type: "undo"}: take this visit back.
  undo: { when: (g, s) => onTurn(g, s) && g.before, run(g) { const b = g.before; for (const k of Object.keys(g)) delete g[k]; Object.assign(g, b); } },
  // {type: "cook", good}: turn a good into food, any time on your turn or at a harvest.
  cook: { when: (g, s) => onTurn(g, s) || feeding(g, s), run(g, s, a) {
    const p = g.players[s], food = GOODS[a.good] ? cookRate(p, a.good) : 0;
    if (!food || !(p.goods[a.good] > 0)) return false;
    p.goods[a.good]--; p.goods.food += food;
  } },
  // {type: "release", animal}: let an animal go (one that has no room).
  release: { when: (g, s) => onTurn(g, s) || feeding(g, s), run(g, s, a) {
    const p = g.players[s];
    if (!ANIMALS.includes(a.animal) || !(p.goods[a.animal] > 0)) return false;
    p.goods[a.animal]--;
  } },
  // {type: "craft", id}: a workshop turns one good into food, once a harvest.
  craft: { when: feeding, run(g, s, a) {
    const p = g.players[s], c = CARDS[a.id];
    if (!p.cards.includes(a.id) || !c.craft || p.crafted.includes(a.id)) return false;
    const [good, food] = Object.entries(c.craft)[0];
    if (!(p.goods[good] > 0)) return false;
    p.goods[good]--; p.goods.food += food; p.crafted.push(a.id);
  } },
  // {type: "feed"}: pay the food; what's missing is a begging card each.
  feed: { when: feeding, run(g, s) {
    const p = g.players[s], want = need(p), paid = Math.min(want, p.goods.food);
    if (!fits(p)) return false;
    p.goods.food -= paid;
    p.begging += want - paid;
    p.fed = true;
    if (want > paid) g.log.push(msg("{name} begged for {n} food", { name: p.name, n: want - paid }));
    afterFeed(g);
  } },
};

export function act(g, seat, a) {
  if (!a || g.done || !g.players[seat] || g.players[seat].out) return null;
  const M = Object.hasOwn(MOVES, a.type) && MOVES[a.type];
  if (!M || !M.when(g, seat)) return null;
  const n = clone(g);
  return M.run(n, seat, a) === false ? null : n;
}

export const turnOf = g => g.done ? -1 : g.phase === "feed" ? g.players.findIndex(p => !p.fed) : g.turn;

export function removePlayer(g, seat) {
  if (!g.players[seat] || g.players[seat].out || g.done) return g;
  let n = clone(g);
  if (n.phase === "work" && n.turn === seat && n.before) n = n.before;
  else if (n.before) n.before = removePlayer(n.before, seat);   // undoing doesn't bring them back
  const p = n.players[seat];
  p.out = true; p.left = 0; p.fed = true;
  n.log.push(msg("{name} left", { name: p.name }));
  const live = alive(n);
  if (!live.length || (live.length === 1 && n.players.length > 1)) { n.done = true; n.phase = "done"; n.doing = n.before = null; n.winners = live; return n; }
  if (n.phase === "feed") afterFeed(n);
  else if (n.turn === seat) nextTurn(n);
  return n;
}
