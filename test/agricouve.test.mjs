import { test } from "node:test";
import assert from "node:assert/strict";
import {
  newGame, act, regions, fenceProblem, homes, arrange, fits, scoreSheet, bakeFood, cookRate, canTake, allowed, doneProblem,
  removePlayer, turnOf, hEdge, vEdge, SIDES, SPACES, CELLS, ROUNDS, ANIMALS, MAJORS, CARDS, need,
} from "../src/games/agricouve/rules.js";
import agricouve from "../src/games/agricouve/index.js";
import { tr } from "../src/i18n.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const zero = () => 0;
const start = (n = 2) => newGame(players(n), {}, zero);
const must = (g, seat, a) => { const n = act(g, seat, a); assert.ok(n, `refused ${JSON.stringify(a)}`); return n; };
// A bare player to test farm functions on.
const farmer = () => structuredClone(start(1).players[0]);
// The fences around a block of cells.
const around = cells => {
  const out = new Set();
  for (const i of cells) for (const s of SIDES[i]) if (!cells.includes(s.n)) out.add(s.e);
  return [...out];
};
// Hand the player on turn a space (opening it if it's a round card) with some goods first.
const visit = (g, id, goods = {}) => {
  g = structuredClone(g);
  if (!g.spaces[id]) { g.open.push(id); g.spaces[id] = { acc: { ...SPACES[id].acc }, who: -1, kid: false }; }
  Object.assign(g.players[g.turn].goods, goods);
  return must(g, g.turn, { type: "take", space: id });
};

test("new game: two rooms, two people, food by seat, the first round card up", () => {
  const g = start(3);
  assert.equal(g.round, 1);
  assert.equal(g.rounds.length, ROUNDS);
  assert.ok(g.rounds.slice(0, 4).every(id => SPACES[id].stage === 1));
  assert.equal(g.rounds[13], "redevelop");
  assert.ok(g.open.includes("market3") && !g.open.includes("copse"));
  assert.equal(g.spaces.forest.acc.wood, 3);
  for (const p of g.players) {
    assert.equal(p.farm.filter(c => c.t === "room").length, 2);
    assert.equal(p.people, 2);
  }
  assert.equal(g.players[g.start].goods.food, 2);
  assert.equal(g.players[(g.start + 1) % 3].goods.food, 3);
  assert.equal(start(1).spaces.forest.acc.wood, 2);
  assert.equal(start(1).players[0].goods.food, 0);
});

test("fences: a closed loop makes a pasture, a stray fence or a gap doesn't", () => {
  const p = farmer();
  const one = around([4]);
  assert.equal(one.length, 4);
  assert.equal(regions(one).pastures.length, 1);
  assert.equal(fenceProblem(p, one), "");
  // Missing a side: nothing is closed, so the fences close off nothing.
  assert.notEqual(fenceProblem(p, one.slice(1)), "");
  // Two cells, split down the middle: two pastures.
  const two = [...around([3, 4]), vEdge(0, 4)];
  assert.equal(regions(two).pastures.length, 2);
  assert.equal(fenceProblem(p, two), "");
  // A fence inside a pasture that splits nothing.
  const big = around([2, 3, 4, 7, 8, 9]);
  assert.equal(fenceProblem(p, big), "");
  assert.notEqual(fenceProblem(p, [...big, hEdge(1, 3)]), ""); // between 3 and 8, still joined via 4–9
  // Fencing in the house is not allowed, nor pastures apart from each other.
  assert.match(tr(fenceProblem(p, around([5]))), /rooms/);
  assert.match(tr(fenceProblem(p, [...around([0]), ...around([4])])), /touch/);
  // The farm edge counts as nothing: a pasture against it still needs a fence there.
  assert.equal(regions(around([14]).filter(e => e !== vEdge(2, 5))).pastures.length, 0);
});

test("animal homes: 2 a space doubled by stables, lone stables 1, a pet in the house", () => {
  const p = farmer();
  p.fences = around([3, 4]);
  assert.deepEqual(homes(p).map(h => h.cap), [4, 1]);
  p.farm[4].stable = 1;
  p.farm[12].stable = 1;
  assert.deepEqual(homes(p).map(h => h.cap).sort((a, b) => a - b), [1, 1, 8]);
  Object.assign(p.goods, { sheep: 8, boar: 1, cattle: 1 });
  assert.ok(fits(p));
  p.goods.cattle = 2;
  assert.ok(!fits(p));
  // One kind per home: 2 sheep and 2 boar don't share the pasture.
  const q = farmer();
  q.fences = around([3, 4]);
  Object.assign(q.goods, { sheep: 2, boar: 2 });
  assert.ok(!fits(q));
  q.fences.push(vEdge(0, 4));
  assert.ok(fits(q));
  const pick = arrange(q);
  assert.deepEqual(pick.filter(Boolean).sort(), ["boar", "sheep"]);
});

test("taking animals you can't keep: cook or let go before the turn ends", () => {
  let g = start(2);
  const s = g.turn;
  g = visit(g, "sheep");
  assert.equal(g.players[s].goods.sheep, 1); // the pet in the house
  assert.notEqual(g.turn, s);
  g = structuredClone(g);
  g.spaces.sheep.acc = { sheep: 3 }; g.spaces.sheep.who = -1;
  g.players[g.turn].goods.sheep = 0;
  const t = g.turn;
  g = must(g, t, { type: "take", space: "sheep" });
  assert.equal(g.turn, t);
  assert.match(tr(doneProblem(g)), /animals/);
  assert.equal(act(g, t, { type: "cook", good: "sheep" }), null); // no fireplace
  g = must(g, t, { type: "release", animal: "sheep" });
  g = must(g, t, { type: "release", animal: "sheep" });
  g = must(g, t, { type: "done" });
  assert.notEqual(g.turn, t);
});

test("rooms, stables and plowing go where they may", () => {
  let g = start(2);
  const s = g.turn;
  g = visit(g, "build", { wood: 10, reed: 4 });
  assert.equal(act(g, s, { type: "work", verb: "room", at: 14 }), null); // not by the house
  g = must(g, s, { type: "work", verb: "room", at: 0 });
  g = must(g, s, { type: "work", verb: "stable", at: 14 });
  assert.deepEqual(g.players[s].goods, { ...g.players[s].goods, wood: 3, reed: 2 });
  g = must(g, s, { type: "done" });
  const t = g.turn;
  g = visit(g, "farmland");
  g = must(g, t, { type: "work", verb: "plow", at: 2 });
  assert.equal(act(g, t, { type: "work", verb: "plow", at: 3 }), null); // once a visit
  g = must(g, t, { type: "done" });
  // A second field must be next to the first.
  g.players[t].left = 2; g.turn = t; g.spaces.farmland.who = -1;
  g = visit(g, "farmland");
  assert.equal(act(g, t, { type: "work", verb: "plow", at: 14 }), null);
  must(g, t, { type: "work", verb: "plow", at: 3 });
});

test("undo puts the space, the goods and the turn back", () => {
  let g = start(2);
  const s = g.turn, before = structuredClone(g);
  g = visit(g, "build", { wood: 10, reed: 4 });
  g = must(g, s, { type: "work", verb: "room", at: 0 });
  g = must(g, s, { type: "undo" });
  assert.equal(g.spaces.build.who, -1);
  assert.equal(g.players[s].farm[0].t, "");
  assert.equal(g.players[s].goods.wood, before.players[s].goods.wood + 10);
});

test("fencing a pasture by taps, paying wood on done", () => {
  let g = start(2);
  const s = g.turn;
  g = visit(g, "fences", { wood: 6 });
  g = must(g, s, { type: "enclose", at: 4 });
  g = must(g, s, { type: "enclose", at: 3 }); // shares the side with 4: 3 more
  assert.equal(g.doing.fences.length, 7);
  g = must(g, s, { type: "fence", e: vEdge(0, 4) }); // take the middle one back: one big pasture
  assert.equal(doneProblem(g), "");
  g = must(g, s, { type: "done" });
  assert.equal(g.players[s].fences.length, 6);
  assert.equal(g.players[s].goods.wood, 0);
  assert.equal(regions(g.players[s].fences).pastures[0].cells.length, 2);
  // Not enough wood, or fences that close nothing, can't be finished.
  let h = visit(start(2), "fences", { wood: 2 });
  h = must(h, h.turn, { type: "enclose", at: 4 });
  assert.match(tr(doneProblem(h)), /wood/);
  h = must(h, h.turn, { type: "enclose", at: 4 }); // tapped again: taken back
  h = must(h, h.turn, { type: "fence", e: hEdge(0, 0) });
  assert.match(tr(doneProblem(h)), /close off/);
});

test("sowing and baking, ovens, hearths and cooking", () => {
  let g = start(2);
  const s = g.turn;
  g.players[s].farm[2].t = "field"; g.players[s].farm[3].t = "field";
  g = visit(g, "sowBake", { grain: 2, veg: 1 });
  g = must(g, s, { type: "work", verb: "sow", at: 2, crop: "grain" });
  g = must(g, s, { type: "work", verb: "sow", at: 3, crop: "veg" });
  assert.deepEqual(g.players[s].farm[2].crop, { k: "grain", n: 3 });
  assert.deepEqual(g.players[s].farm[3].crop, { k: "veg", n: 2 });
  assert.equal(act(g, s, { type: "work", verb: "bake", n: 1 }), null); // nothing to bake with
  const p = structuredClone(g.players[s]);
  p.cards = ["fireplace2"];
  assert.equal(bakeFood(p, 3), 6);
  assert.equal(cookRate(p, "cattle"), 3);
  p.cards = ["hearth4", "clayOven", "stoneOven"];
  assert.equal(bakeFood(p, 1), 5);
  assert.equal(bakeFood(p, 4), 5 + 8 + 3);
  assert.equal(cookRate(farmer(), "sheep"), 0);
  assert.equal(cookRate(farmer(), "veg"), 1);
  // Building a hearth by handing back a fireplace; an oven gives a bake straight away.
  let m = structuredClone(g);
  m = must(m, s, { type: "done" });
  const t = m.turn;
  m.players[t].cards = ["fireplace2"]; m.majors = MAJORS.filter(id => id !== "fireplace2");
  m = visit(m, "major", { clay: 3, stone: 1, grain: 2 });
  m = must(m, t, { type: "work", verb: "major", id: "hearth4", swap: true });
  assert.deepEqual(m.players[t].cards, ["hearth4"]);
  assert.ok(m.majors.includes("fireplace2"));
  m = must(m, t, { type: "undo" });
  m = visit(m, "major", { clay: 3, stone: 1, grain: 2 });
  m = must(m, t, { type: "work", verb: "major", id: "clayOven" });
  assert.deepEqual(allowed(m), ["bake"]);
  m = must(m, t, { type: "work", verb: "bake", n: 1 });
  assert.equal(m.players[t].goods.food, start(2).players[t].goods.food + 5);
});

test("renovation and family growth", () => {
  let g = start(2);
  const s = g.turn;
  g = structuredClone(g);
  g.open.push("family"); g.spaces.family = { acc: {}, who: -1, kid: false };
  assert.ok(!canTake(g, s, "family")); // two rooms, two people
  g.players[s].farm[0].t = "room";
  g = must(g, s, { type: "take", space: "family" });
  assert.equal(g.players[s].people, 3);
  assert.equal(g.players[s].left, 1); // the child works from next round
  assert.equal(need(g.players[s]), 5);
  let r = start(2);
  const t = r.turn;
  r = visit(r, "renovate", { clay: 2, reed: 1 });
  assert.deepEqual(allowed(r), ["renovate"]);
  assert.match(tr(doneProblem(r)), /Renovate first/);
  r = must(r, t, { type: "work", verb: "renovate" });
  assert.equal(r.players[t].house, "clay");
  assert.equal(r.players[t].goods.clay, 0);
  assert.equal(doneProblem(r), "");
});

test("harvest: fields, feeding with begging, and breeding", () => {
  let g = start(2);
  // Skip to the last turn of round 4.
  g = structuredClone(g);
  g.round = 4;
  const [a, b] = [0, 1];
  Object.assign(g.players[a].goods, { food: 1, sheep: 2, boar: 1, cattle: 2 });
  g.players[a].fences = around([3, 4]);
  g.players[a].farm[12].stable = g.players[a].farm[13].stable = 1;
  g.players[a].farm[2].t = "field"; g.players[a].farm[2].crop = { k: "grain", n: 1 };
  g.players[b].goods.food = 10;
  g.players[a].left = 0; g.players[b].left = 1; g.turn = b;
  g = must(g, b, { type: "take", space: "grain" });
  assert.equal(g.phase, "feed");
  assert.equal(g.players[a].goods.grain, 1);
  assert.equal(g.players[a].farm[2].crop, null);
  assert.equal(turnOf(g), a);
  g = must(g, a, { type: "cook", good: "grain" }); // raw grain: 1 food
  assert.equal(g.players[a].goods.food, 2);
  g = must(g, b, { type: "feed" });
  assert.equal(g.phase, "feed");
  g = must(g, a, { type: "feed" });
  assert.equal(g.players[a].begging, 2);
  assert.equal(g.players[b].goods.food, 6);
  // Breeding: the sheep have room in their pasture, the cattle (one in each stable) have none.
  assert.equal(g.players[a].goods.sheep, 3);
  assert.equal(g.players[a].goods.cattle, 2);
  assert.equal(g.players[a].goods.boar, 1);
  assert.equal(g.round, 5);
  assert.equal(g.phase, "work");
});

test("crafts at a harvest: once each", () => {
  let g = start(1);
  g.round = 4; g.players[0].left = 1;
  g.players[0].cards = ["joinery"]; g.players[0].goods.wood = 3;
  g = must(g, 0, { type: "take", space: "labor" });
  assert.equal(g.phase, "feed");
  g = must(g, 0, { type: "craft", id: "joinery" });
  assert.equal(act(g, 0, { type: "craft", id: "joinery" }), null);
  assert.equal(g.players[0].goods.food, 4);
  g = must(g, 0, { type: "feed" });
  assert.equal(g.players[0].begging, 0);
});

test("scoring: every row of the table", () => {
  const p = farmer();
  let sheet = scoreSheet(p);
  const row = l => sheet.rows.find(r => tr(r.label) === l).pts;
  // An empty start farm: −1 for each of the 7 categories, 13 unused spaces, 2 people.
  assert.equal(row("Unused spaces"), -13);
  assert.equal(row("Family"), 6);
  assert.equal(sheet.total, -7 - 13 + 6);
  p.farm[2].t = "field"; p.farm[3].t = "field"; p.farm[4].t = "field";
  p.farm[2].crop = { k: "grain", n: 3 };
  p.goods.grain = 1; p.goods.veg = 4;
  p.fences = around([12, 13, 14]); p.farm[14].stable = 1;
  Object.assign(p.goods, { sheep: 8, boar: 3, cattle: 6, wood: 7 });
  p.house = "stone"; p.begging = 1; p.cards = ["joinery", "well"];
  sheet = scoreSheet(p);
  assert.equal(row("Fields"), 2);
  assert.equal(row("Pastures"), 1);
  assert.equal(row("Grain"), 2);
  assert.equal(row("Vegetables"), 4);
  assert.equal(row("Sheep"), 4);
  assert.equal(row("Wild boar"), 2);
  assert.equal(row("Cattle"), 4);
  assert.equal(row("Unused spaces"), -(15 - 2 - 3 - 3));
  assert.equal(row("Fenced stables"), 1);
  assert.equal(row("Rooms"), 4);
  assert.equal(row("Begging cards"), -3);
  assert.equal(row("Improvements"), 6);
  assert.equal(row("Bonus"), 3);
});

test("leaving: the turn passes on, and the last one standing wins", () => {
  let g = start(3);
  const s = g.turn;
  g = removePlayer(g, s);
  assert.notEqual(g.turn, s);
  g = removePlayer(g, g.turn);
  assert.ok(g.done);
  assert.equal(agricouve.result(g).winners.length, 1);
});

// A random player: takes a random space it can, then does random farm work, then finishes.
function randomMove(g, rng) {
  const pickOf = list => list[Math.floor(rng() * list.length)];
  if (g.phase === "feed") {
    const s = turnOf(g), p = g.players[s];
    for (const good of ["grain", "veg", ...ANIMALS]) {
      if (p.goods.food >= need(p)) break;
      const n = act(g, s, { type: "cook", good });
      if (n) return n;
    }
    for (const id of p.cards) { const n = act(g, s, { type: "craft", id }); if (n && rng() < .5) return n; }
    return must(g, s, { type: "feed" });
  }
  const s = g.turn;
  if (!g.doing) {
    const open = g.open.filter(id => canTake(g, s, id));
    assert.ok(open.length, "always somewhere to go");
    const id = pickOf(open);
    for (const pick of SPACES[id].pick ? [0, 1, 2] : [undefined]) { const n = act(g, s, { type: "take", space: id, pick }); if (n) return n; }
    assert.fail("couldn't take " + id);
  }
  // Some work, chosen at random among what's possible.
  const tries = [];
  for (const verb of allowed(g)) {
    if (verb === "fence") {
      if (g.players[s].goods.wood >= g.doing.fences.length + 4) for (let at = 0; at < CELLS; at++) tries.push({ type: "enclose", at });
      continue;
    }
    if (verb === "bake") tries.push({ type: "work", verb, n: 1 + Math.floor(rng() * 2) });
    else if (verb === "major") for (const id of MAJORS) tries.push({ type: "work", verb, id }, { type: "work", verb, id, swap: true });
    else if (verb === "sow") for (let at = 0; at < CELLS; at++) tries.push({ type: "work", verb, at, crop: pickOf(["grain", "veg"]) });
    else if (verb === "renovate") tries.push({ type: "work", verb });
    else for (let at = 0; at < CELLS; at++) tries.push({ type: "work", verb, at });
  }
  const stop = Object.keys(g.doing.used).length + g.doing.fences.length > 0 && rng() < .4;
  if (!stop) for (let k = 0; k < 6 && tries.length; k++) {
    const n = act(g, s, tries.splice(Math.floor(rng() * tries.length), 1)[0]);
    if (n) return n;
  }
  const done = act(g, s, { type: "done" });
  if (done) return done;
  // Can't finish: let extra animals go, or undo and try another space.
  if (!fits(g.players[s]) && !g.doing.fences.length) {
    for (const good of ANIMALS) { const n = act(g, s, { type: "cook", good }); if (n) return n; }
    for (const animal of ANIMALS) { const n = act(g, s, { type: "release", animal }); if (n) return n; }
  }
  return must(g, s, { type: "undo" }); // try another space
}

test("random games run to the end with sane farms", () => {
  const seen = { fences: 0, cards: 0, born: 0, begging: 0, stone: 0, animals: 0 };
  for (const n of [1, 2, 3, 4, 5]) for (let seed = 1; seed <= 4; seed++) {
    let x = seed * 9973 + n;
    const rng = () => (x = (x * 16807) % 2147483647) / 2147483647;
    let g = newGame(players(n), {}, k => Math.floor(rng() * k));
    for (let steps = 0; !g.done; steps++) {
      assert.ok(steps < 20000, "game runs too long");
      g = randomMove(g, rng);
      for (const p of g.players) {
        assert.equal(fenceProblem(p, p.fences), "");
        assert.ok(Object.values(p.goods).every(v => v >= 0), JSON.stringify(p.goods));
        if (g.phase === "work" && !g.doing) assert.ok(fits(p));
        assert.ok(p.people <= 5);
      }
    }
    assert.equal(g.round, ROUNDS);
    const res = agricouve.result(g);
    assert.ok(res.winners.length >= 1);
    assert.equal(res.lines.length, n);
    for (const p of g.players) {
      assert.equal(typeof scoreSheet(p).total, "number");
      seen.fences += p.fences.length; seen.cards += p.cards.length; seen.born += p.people - 2;
      seen.begging += p.begging; seen.stone += p.house === "stone"; seen.animals += ANIMALS.reduce((a, k) => a + p.goods[k], 0);
    }
  }
  // The random players got around to everything.
  for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, `no ${k} in any game`);
});

test("every space and card is well formed, and the hub module reads", () => {
  for (const [id, S] of Object.entries(SPACES)) assert.ok(S.name && S.icon, id);
  for (const [id, c] of Object.entries(CARDS)) assert.ok(c.name && c.cost && typeof c.pts === "number", id);
  const g = start(2);
  const ctx = { mine: [0, 1], you: () => false };
  assert.match(agricouve.status(g, ctx), /Round 1\/14/);
  assert.equal(agricouve.result(g), null);
  assert.equal(agricouve.score(g, 0), String(scoreSheet(g.players[0]).total));
});

test("leaving: undoing a visit doesn't bring back who left during it", () => {
  let g = start(3);
  const s = g.turn, gone = (s + 1) % 3;
  g = removePlayer(must(g, s, { type: "take", space: "farmland" }), gone);
  g = must(g, s, { type: "undo" });
  assert.ok(g.players[gone].out);
  assert.equal(g.doing, null);
  assert.equal(g.turn, s);
});

test("leaving: a visit not finished is taken back, space, card and all", () => {
  let g = visit(start(3), "major", { clay: 2 });
  const s = g.turn;
  g = must(g, s, { type: "work", verb: "major", id: "fireplace2" });
  assert.ok(!g.majors.includes("fireplace2"));
  g = removePlayer(g, s);
  assert.ok(g.majors.includes("fireplace2"), "others can still build it");
  assert.equal(g.spaces.major.who, -1);
  assert.equal(g.doing, null);
  assert.equal(g.turn, (s + 1) % 3);
});

test("leaving: the last one everybody waits for at the harvest lets the next round start", () => {
  const g = start(3);
  Object.assign(g, { round: 4, phase: "feed" });
  g.players.forEach((p, i) => { p.fed = i !== 1; });
  const n = removePlayer(g, 1);
  assert.equal(n.phase, "work");
  assert.equal(n.round, 5);
});

test("the well: a food on each of the next five rounds, fewer near the end", () => {
  const dig = round => {
    let g = start(2);
    g.round = round;
    g = visit(g, "major", { wood: 1, stone: 3 });
    const s = g.turn;
    const f = must(g, s, { type: "work", verb: "major", id: "well" }).players[s].future;
    return Object.fromEntries(Object.entries(f).filter(([, n]) => n));
  };
  assert.deepEqual(dig(4), { 5: 1, 6: 1, 7: 1, 8: 1, 9: 1 });
  assert.deepEqual(dig(12), { 13: 1, 14: 1 });
});

test("a child without a room needs its own space, and five in the family is the most", () => {
  const g = start(2), s = g.turn;
  for (const id of ["family", "urgent"]) { g.open.push(id); g.spaces[id] = { acc: {}, who: -1, kid: false }; }
  assert.ok(!canTake(g, s, "family"));
  assert.ok(canTake(g, s, "urgent"));
  const p = must(g, s, { type: "take", space: "urgent" }).players[s];
  assert.equal(p.people, 3);
  assert.equal(p.farm.filter(c => c.t === "room").length, 2);
  g.players[s].people = 5;
  for (const i of [0, 1, 2, 3]) g.players[s].farm[i].t = "room";
  assert.ok(!canTake(g, s, "family") && !canTake(g, s, "urgent"));
});
