import { test } from "node:test";
import assert from "node:assert/strict";
import "./steady.mjs";
import {
  newGame, act, removePlayer, turnOf, canSettle, canRoad, roadLength, rate, publicVP, totalVP, handSize, victims, count, canPlace,
  HEXES, VERTS, EDGES, COAST, RES, DEV, LAYOUT,
} from "../src/games/settlers/rules.js";
import settlers from "../src/games/settlers/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const zero = () => 0;
// rng that plays back values in order (each taken modulo n), then zeros.
const seq = (...vals) => { let k = 0; return n => k < vals.length ? vals[k++] % n : 0; };
const start = (n = 3, rng = zero) => newGame(players(n), { target: 10 }, rng);
const must = (g, seat, a, rng) => { const n = act(g, seat, a, rng); assert.ok(n, `refused ${JSON.stringify(a)} by ${seat} in ${g.phase}`); return n; };
const give = (g, seat, hand) => { Object.assign(g.players[seat].hand, hand); return g; };

// Places every setup settlement and road on the first legal spot.
function setup(g) {
  while (g.phase === "setup") {
    const s = g.turn;
    g = must(g, s, { type: "place", v: VERTS.findIndex((_, v) => canSettle(g, s, v)) });
    g = must(g, s, { type: "road", e: EDGES.findIndex((_, e) => canRoad(g, s, e)) });
  }
  return g;
}
// Rolls so the two dice add to `sum`.
const rollTo = sum => seq(Math.min(6, sum - 1) - 1, sum - Math.min(6, sum - 1) - 1);

test("the island: 19 hexes, 54 corners, 72 edges, 30 on the coast", () => {
  assert.equal(HEXES.length, 19);
  assert.equal(VERTS.length, 54);
  assert.equal(EDGES.length, 72);
  assert.equal(COAST.length, 30);
  assert.ok(VERTS.every(v => v.adj.length >= 2 && v.adj.length <= 3));
});

test("new game: numbers on land, robber on the desert, no 6 next to an 8, ports apart", () => {
  for (let k = 0; k < 20; k++) {
    const g = start(4, n => Math.floor(Math.random() * n));
    const desert = g.hexes.findIndex(h => !h.res);
    assert.equal(g.robber, desert);
    assert.equal(g.hexes[desert].num, 0);
    assert.deepEqual(g.hexes.filter(h => h.res).map(h => h.num).sort((a, b) => a - b), LAYOUT.numbers.slice().sort((a, b) => a - b));
    const red = i => [6, 8].includes(g.hexes[i].num);
    assert.ok(!HEXES.some((h, i) => red(i) && h.near.some(red)));
    assert.equal(g.deck.length, Object.values(DEV).reduce((a, d) => a + d.count, 0));
    const corners = g.ports.flatMap(p => [EDGES[p.e].a, EDGES[p.e].b]);
    assert.equal(new Set(corners).size, 18);
  }
});

test("setup goes round and back, the second settlement pays, then the first player rolls", () => {
  let g = start(3);
  const turns = [];
  while (g.phase === "setup") {
    const s = g.turn;
    turns.push(s);
    assert.equal(act(g, s, { type: "road", e: 0 }), null, "road before settlement");
    const v = VERTS.findIndex((_, v) => canSettle(g, s, v));
    g = must(g, s, { type: "place", v });
    const near = VERTS[v].adj[0];
    assert.equal(canSettle(g, (s + 1) % 3, near), false, "distance rule");
    const far = EDGES.findIndex(e => e.a !== v && e.b !== v && g.roads[EDGES.indexOf(e)] === -1);
    assert.equal(act(g, s, { type: "road", e: far }), null, "road must touch the new settlement");
    const before = handSize(g.players[s].hand);
    g = must(g, s, { type: "road", e: VERTS[v].edges.find(e => g.roads[e] === -1) });
    if (turns.length <= 3) assert.equal(before, 0);
    else assert.equal(before, VERTS[v].hexes.filter(h => g.hexes[h].res).length);
  }
  assert.deepEqual(turns, [0, 1, 2, 2, 1, 0]);
  assert.equal(g.phase, "roll");
  assert.equal(g.turn, 0);
});

test("a roll pays every town on that number; cities pay two; the robber blocks", () => {
  let g = setup(start(3));
  for (const p of g.players) for (const r of RES) p.hand[r] = 0;
  const h = HEXES.findIndex((_, i) => g.hexes[i].res && g.hexes[i].num !== 0 && i !== g.robber);
  const [a, b] = [HEXES[h].v[0], HEXES[h].v[3]];
  g.towns = g.towns.map(() => null);
  g.towns[a] = { s: 1, city: false };
  g.towns[b] = { s: 2, city: true };
  const res = g.hexes[h].res, num = g.hexes[h].num;
  const paid = must(g, 0, { type: "roll" }, rollTo(num));
  assert.equal(paid.players[1].hand[res], 1 + HEXES.filter((x, i) => i !== h && paid.hexes[i].num === num && x.v.includes(a)).length);
  assert.ok(paid.players[2].hand[res] >= 2);
  g.robber = h;
  if (num !== 7) {
    const blocked = must(g, 0, { type: "roll" }, rollTo(num));
    assert.equal(blocked.players[2].hand[res], HEXES.filter((x, i) => i !== h && blocked.hexes[i].num === num && x.v.includes(b)).length * 2);
  }
});

test("a 7: big hands discard half, then the robber moves and steals", () => {
  let g = setup(start(3));
  for (const p of g.players) for (const r of RES) p.hand[r] = 0;
  give(g, 1, { lumber: 5, brick: 4 });   // 9 cards: discards 4
  give(g, 2, { wool: 3 });
  g = must(g, 0, { type: "roll" }, rollTo(7));
  assert.equal(g.phase, "discard");
  assert.deepEqual(g.discard, { 1: 4 });
  assert.equal(turnOf(g), 1);
  assert.equal(act(g, 0, { type: "robber", hex: 0 }), null);
  assert.equal(act(g, 1, { type: "discard", cards: { lumber: 3 } }), null, "too few");
  g = must(g, 1, { type: "discard", cards: { lumber: 2, brick: 2 } });
  assert.equal(handSize(g.players[1].hand), 5);
  assert.equal(g.phase, "robber");
  assert.equal(act(g, 0, { type: "robber", hex: g.robber }), null, "must move");
  // Put P1 and P2 on one hex so the roller has to pick whom to rob.
  const h = HEXES.findIndex((_, i) => i !== g.robber);
  g.towns[HEXES[h].v[0]] = { s: 1, city: false };
  g.towns[HEXES[h].v[3]] = { s: 2, city: false };
  g = must(g, 0, { type: "robber", hex: h });
  assert.equal(g.phase, "steal");
  assert.deepEqual(victims(g, 0).sort(), [1, 2]);
  g = must(g, 0, { type: "steal", from: 2 });
  assert.equal(g.players[2].hand.wool, 2);
  assert.equal(g.players[0].hand.wool, 1);
  assert.equal(g.phase, "main");
});

test("building costs cards, needs a connection, and other towns block roads", () => {
  let g = setup(start(2));
  g = must(g, g.turn, { type: "roll" }, rollTo(2));
  const s = g.turn;
  for (const r of RES) g.players[s].hand[r] = 0;
  const e = EDGES.findIndex((_, e) => canRoad(g, s, e));
  assert.equal(act(g, s, { type: "build", kind: "road", at: e }), null, "can't afford");
  give(g, s, { lumber: 1, brick: 1 });
  g = must(g, s, { type: "build", kind: "road", at: e });
  assert.equal(handSize(g.players[s].hand), 0);
  const lone = EDGES.findIndex((_, e) => g.roads[e] === -1 && ![EDGES[e].a, EDGES[e].b].some(v => VERTS[v].edges.some(f => g.roads[f] !== -1) || g.towns[v]));
  give(g, s, { lumber: 1, brick: 1 });
  assert.equal(act(g, s, { type: "build", kind: "road", at: lone }), null, "not connected");
  // An opponent's settlement at the end of my road stops me building past it.
  const end = [EDGES[e].a, EDGES[e].b].find(v => !g.towns[v]);
  g.towns[end] = { s: 1 - s, city: false };
  const past = VERTS[end].edges.find(f => f !== e && g.roads[f] === -1);
  if (past !== undefined && !canRoad({ ...g, roads: g.roads.map((r, i) => i === e ? -1 : r) }, s, past))
    assert.equal(canRoad(g, s, past), false);
});

test("a city replaces a settlement and is worth two", () => {
  let g = setup(start(2));
  g = must(g, g.turn, { type: "roll" }, rollTo(2));
  const s = g.turn, v = g.towns.findIndex(t => t && t.s === s);
  const before = publicVP(g, s);
  give(g, s, { grain: 2, ore: 3 });
  g = must(g, s, { type: "build", kind: "city", at: v });
  assert.equal(publicVP(g, s), before + 1);
  assert.equal(act(g, s, { type: "build", kind: "city", at: v }), null);
});

test("longest road: five in a row earns it, an opponent's settlement can break it", () => {
  let g = start(2);
  g.phase = "main"; g.turn = 0;
  // A straight-ish trail along the coast.
  const path = COAST.slice(0, 6);
  // Make sure it's a connected trail: walk edges sharing corners.
  const trail = [path[0]];
  let at = EDGES[path[0]].b;
  while (trail.length < 6) {
    const e = VERTS[at].edges.find(f => !trail.includes(f) && EDGES[f].hexes.length === 1);
    trail.push(e);
    at = EDGES[e].a === at ? EDGES[e].b : EDGES[e].a;
  }
  trail.slice(0, 4).forEach(e => { g.roads[e] = 0; });
  g.towns[EDGES[trail[0]].a] = { s: 0, city: false };
  give(g, 0, { lumber: 2, brick: 2 });
  g = must(g, 0, { type: "build", kind: "road", at: trail[4] });
  assert.equal(roadLength(g, 0), 5);
  assert.equal(g.longest, 0);
  const mid = [EDGES[trail[2]].a, EDGES[trail[2]].b].find(v => [EDGES[trail[1]].a, EDGES[trail[1]].b].includes(v));
  g.towns[mid] = { s: 1, city: false };
  g = must(g, 0, { type: "build", kind: "road", at: trail[5] });
  assert.ok(roadLength(g, 0) < 5);
  assert.equal(g.longest, -1);
});

test("development cards: not the turn you buy them; three knights make the largest army", () => {
  let g = setup(start(2));
  const s = g.turn;
  g.deck.push("knight");
  g = must(g, s, { type: "roll" }, rollTo(2));
  give(g, s, { wool: 1, grain: 1, ore: 1 });
  g = must(g, s, { type: "buy" });
  assert.deepEqual(g.players[s].dev.map(d => d.k), ["knight"]);
  assert.equal(act(g, s, { type: "dev", kind: "knight" }), null, "bought this turn");
  g = must(g, s, { type: "end" });
  g = must(g, g.turn, { type: "roll" }, rollTo(2));
  g = must(g, g.turn, { type: "end" });
  // Before rolling: a knight moves the robber, then it's back to rolling.
  g.players[s].knights = 2;
  g = must(g, s, { type: "dev", kind: "knight" });
  assert.equal(g.phase, "robber");
  assert.equal(g.army, s);
  g = must(g, s, { type: "robber", hex: (g.robber + 1) % 19 }, zero);
  if (g.phase === "steal") g = must(g, s, { type: "steal", from: victims(g, s)[0] });
  assert.equal(g.phase, "roll");
  g.players[s].dev.push({ k: "monopoly", t: -1 });
  g = must(g, s, { type: "roll" }, rollTo(2));
  assert.equal(act(g, s, { type: "dev", kind: "monopoly", res: "ore" }), null, "one card per turn");
});

test("monopoly, year of plenty and road building", () => {
  let g = setup(start(3));
  const s = g.turn;
  g = must(g, s, { type: "roll" }, rollTo(2));
  g.players[s].dev.push({ k: "monopoly", t: -1 }, { k: "plenty", t: -1 }, { k: "roads", t: -1 });
  for (const p of g.players) p.hand.ore = 2;
  const m = must(g, s, { type: "dev", kind: "monopoly", res: "ore" });
  assert.equal(m.players[s].hand.ore, 6);
  assert.ok(m.players.every((p, i) => i === s || p.hand.ore === 0));
  const before = g.players[s].hand.grain;
  const y = must(g, s, { type: "dev", kind: "plenty", res: "grain", res2: "grain" });
  assert.equal(y.players[s].hand.grain, before + 2);
  assert.equal(act(g, s, { type: "dev", kind: "plenty", res: "gold", res2: "grain" }), null);
  let r = must(g, s, { type: "dev", kind: "roads" });
  assert.equal(r.phase, "roads");
  const hand = handSize(r.players[s].hand);
  r = must(r, s, { type: "build", kind: "road", at: EDGES.findIndex((_, e) => canRoad(r, s, e)) });
  r = must(r, s, { type: "build", kind: "road", at: EDGES.findIndex((_, e) => canRoad(r, s, e)) });
  assert.equal(r.phase, "main");
  assert.equal(handSize(r.players[s].hand), hand, "free");
});

test("bank trades at 4:1, or better with a port", () => {
  let g = setup(start(2));
  const s = g.turn;
  g = must(g, s, { type: "roll" }, rollTo(2));
  for (const r of RES) g.players[s].hand[r] = 0;
  g.towns = g.towns.map(t => t && t.s === s ? null : t);
  give(g, s, { wool: 4 });
  assert.equal(rate(g, s, "wool"), 4);
  const t = must(g, s, { type: "bank", give: "wool", get: "ore" });
  assert.deepEqual([t.players[s].hand.wool, t.players[s].hand.ore], [0, 1]);
  const port = g.ports.find(p => p.res === "wool");
  g.towns[EDGES[port.e].a] = { s, city: false };
  assert.equal(rate(g, s, "wool"), 2);
  const any = g.ports.find(p => !p.res);
  g.towns[EDGES[any.e].a] = { s, city: false };
  assert.equal(rate(g, s, "ore"), 3);
});

test("trading with players: offer, accept, confirm", () => {
  let g = setup(start(3));
  const s = g.turn, a = (s + 1) % 3, b = (s + 2) % 3;
  g = must(g, s, { type: "roll" }, rollTo(2));
  for (const p of g.players) for (const r of RES) p.hand[r] = 0;
  give(g, s, { brick: 2 }); give(g, a, { ore: 1 });
  assert.equal(act(g, s, { type: "offer", give: { brick: 3 }, get: { ore: 1 } }), null, "can't offer what you don't have");
  g = must(g, s, { type: "offer", give: { brick: 2 }, get: { ore: 1 } });
  assert.equal(act(g, b, { type: "accept" }), null, "b has no ore");
  g = must(g, b, { type: "decline" });
  g = must(g, a, { type: "accept" });
  assert.equal(act(g, a, { type: "confirm", with: a }), null, "only the offerer confirms");
  g = must(g, s, { type: "confirm", with: a });
  assert.equal(g.offer, null);
  assert.deepEqual([g.players[s].hand.ore, g.players[a].hand.brick], [1, 2]);
});

test("reaching the target on your turn wins", () => {
  let g = setup(start(2));
  const s = g.turn;
  g.target = 3;
  g.players[s].dev.push({ k: "vp", t: -1 });
  g = must(g, s, { type: "roll" }, rollTo(2));
  assert.equal(totalVP(g, s), 3);
  assert.equal(g.winner, s);
  assert.equal(settlers.turnOf(g), -1);
  assert.deepEqual(settlers.result(g).winners, [s]);
});

test("someone leaving: their turn passes on; the last one standing wins", () => {
  let g = setup(start(3));
  const s = g.turn;
  g = removePlayer(g, s);
  assert.equal(g.players[s].out, true);
  assert.notEqual(g.turn, s);
  assert.equal(g.phase, "roll");
  g = removePlayer(g, g.turn);
  assert.equal(g.winner, g.players.findIndex(p => !p.out));
  // In setup, the leaver's places are skipped.
  let h = start(3);
  h = removePlayer(h, 1);
  h = setup(h);
  assert.equal(h.towns.filter(t => t && t.s === 1).length, 0);
  assert.equal(h.towns.filter(Boolean).length, 4);
});

test("the robber: when everyone who could be robbed leaves, the turn goes on", () => {
  let g = setup(start(4));
  const hex = g.robber ? 0 : 1, [a, , b] = HEXES[hex].v;
  for (const v of HEXES[hex].v) g.towns[v] = null;
  g.towns[a] = { s: 1, city: false }; g.towns[b] = { s: 2, city: false };
  g.players.forEach(p => { p.hand.lumber = 1; });
  Object.assign(g, { phase: "robber", back: "main", turn: 0 });
  g = must(g, 0, { type: "robber", hex });
  assert.equal(g.phase, "steal");
  g = removePlayer(g, 1);
  assert.equal(g.phase, "steal", "one of them is still there");
  g = removePlayer(g, 2);
  assert.equal(g.phase, "main");
  assert.equal(turnOf(g), 0);
});

// The island's 30 coast edges in order round it.
function shore() {
  const trail = [COAST[0]];
  let at = EDGES[trail[0]].b;
  while (trail.length < COAST.length) {
    const e = VERTS[at].edges.find(f => !trail.includes(f) && COAST.includes(f));
    trail.push(e);
    at = EDGES[e].a === at ? EDGES[e].b : EDGES[e].a;
  }
  return trail;
}
// A game on seat 0's turn, the dice rolled and nothing built.
const bare = n => Object.assign(start(n), { phase: "main", turn: 0 });

test("winning is for your own turn: enough points on somebody else's wait for it", () => {
  let g = bare(3);
  [0, 1, 2, 3, 4].forEach(v => { g.towns[v] = { s: 1, city: true }; });
  give(g, 0, { wool: 4 });
  g = must(g, 0, { type: "bank", give: "wool", get: "ore" });
  assert.equal(totalVP(g, 1), 10);
  assert.equal(g.winner, -1);
  g = must(g, 0, { type: "end" });
  assert.equal(g.winner, 1);
  assert.deepEqual(settlers.result(g).winners, [1]);
});

test("largest army and longest road: level isn't enough to take them, and a tie for a lost road leaves it with nobody", () => {
  const army = knights => {
    const g = Object.assign(bare(2), { army: 1 });
    knights.forEach((k, s) => { g.players[s].knights = k; });
    return must(g, 0, { type: "end" }).army;
  };
  assert.deepEqual([army([3, 3]), army([4, 3])], [1, 0]);
  const line = shore(), road = (holder, ...lens) => {
    const g = Object.assign(bare(3), { longest: holder });
    lens.forEach((n, s) => line.slice(s * 10, s * 10 + n).forEach(e => { g.roads[e] = s; }));
    return must(g, 0, { type: "end" }).longest;
  };
  assert.equal(road(0, 5, 5, 4), 0, "level with the holder");
  assert.equal(road(0, 5, 6, 4), 1, "past the holder");
  assert.equal(road(0, 4, 5, 5), -1, "the holder's was cut, two others level");
  assert.equal(road(0, 4, 5, 4), 1, "the holder's was cut, one other left");
});

test("a bank short of a resource pays nobody, unless only one player is due it", () => {
  const roll = seats => {
    const g = Object.assign(bare(2), { phase: "roll" });
    const h = HEXES.findIndex((_, i) => g.hexes[i].res && !g.hexes.some((o, j) => j !== i && o.num === g.hexes[i].num && o.res === g.hexes[i].res));
    const { res, num } = g.hexes[h];
    seats.forEach((s, k) => { g.towns[HEXES[h].v[k * 3]] = { s, city: true }; });
    g.bank[res] = 3;
    const n = must(g, 0, { type: "roll" }, rollTo(num));
    return [...n.players.map(p => p.hand[res]), n.bank[res]];
  };
  assert.deepEqual(roll([0, 1]), [0, 0, 3], "four due to two players");
  assert.deepEqual(roll([1, 1]), [0, 3, 0], "four due to one: what's left");
  assert.deepEqual(roll([1]), [0, 2, 1], "enough for all");
});

test("pieces run out: 15 roads, 5 settlements and 4 cities each", () => {
  const spots = { road: EDGES, settlement: VERTS, city: VERTS };
  const build = (g, kind) => {
    for (;;) {
      for (const r of RES) g.players[0].hand[r] = 9;
      const at = spots[kind].findIndex((_, i) => canPlace(g, 0, kind, i));
      assert.ok(at >= 0, `room for another ${kind}`);
      const n = act(g, 0, { type: "build", kind, at });
      if (!n) return g;
      g = n;
      assert.ok(count(g, 0, kind) <= 15, `no limit on ${kind}`);
    }
  };
  let g = Object.assign(bare(2), { target: 99 });
  g.towns[0] = { s: 0, city: false };
  assert.equal(count(build(g, "road"), 0, "road"), 15);
  g = Object.assign(bare(2), { target: 99 });
  shore().forEach(e => { g.roads[e] = 0; });
  g = build(g, "settlement");
  assert.equal(count(g, 0, "settlement"), 5);
  g = build(g, "city");
  assert.deepEqual([count(g, 0, "city"), count(g, 0, "settlement")], [4, 1]);
});

test("the only player who owes a discard leaves: the robber moves", () => {
  let g = Object.assign(bare(3), { phase: "roll" });
  give(g, 1, { lumber: 8 });
  g = must(g, 0, { type: "roll" }, rollTo(7));
  assert.equal(g.phase, "discard");
  g = removePlayer(g, 1);
  assert.equal(g.phase, "robber");
  assert.equal(turnOf(g), 0);
});

test("the robber only goes to a real hex", () => {
  const g = Object.assign(bare(3), { phase: "robber" });
  for (const hex of ["length", "0", -1, 1.5, HEXES.length, null, undefined, g.robber]) assert.equal(act(g, 0, { type: "robber", hex }, zero), null, `went to ${hex}`);
  must(g, 0, { type: "robber", hex: (g.robber + 1) % HEXES.length }, zero);
});
