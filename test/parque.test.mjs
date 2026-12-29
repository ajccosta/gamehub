// Parque das Nações' rules, driving and car parks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, tick, deck, lotAt, carOf, parked, quickest, removePlayer, winners, ranking, MIXED, GRACE_MS, AWAY_MS, NEXT_MS, LIFT_MS } from "../src/games/parque/rules.js";
import { CARS, CAR_KEYS } from "../src/games/parque/cars.js";
import { LOTS, lotOf } from "../src/games/parque/lots.js";
import { drive, spawn, obstacles, hits, inBay, fits, corners, overlap, wheelbase, STALL_S } from "../src/games/parque/physics.js";
import { route, along, angle } from "../src/games/parque/route.js";
import { LEVELS, poseOf } from "../src/games/parque/ai.js";
import game from "../src/games/parque/index.js";

const players = (n, ai) => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000", ...(ai && { ai: { level: ai } }) }));
const start = (n = 2, settings = {}, now = 1000) => newGame(players(n), settings, now);
const full = lot => lot.bays.map(b => ({ type: { S: "mini", M: "saloon", L: "limo" }[b.size], x: b.x, y: b.y, a: b.a }));
// Parks a player's car in bay b (or the first that suits it best) as early as the host allows.
function report(g, seat, more = {}) {
  const p = g.p[seat], lot = lotAt(g, p.f), { type } = carOf(g, p);
  const b = more.b ?? lot.bays.findIndex((bay, i) => !p.bays[i] && bay.size === CARS[type].bay), bay = lot.bays[b];
  return { t: "park", f: p.f, i: p.i, b, x: bay.x, y: bay.y, a: bay.a, bumps: 0, at: Math.ceil(p.from + quickest(lot, b, type, 0)), ...more };
}
const put = (g, seat, more) => { const a = report(g, seat, more); return act(g, seat, a, a.at + 50); };

test("a floor's cars suit its bays exactly, the same for everyone and different by seed", () => {
  for (let lot = 0; lot <= MIXED; lot++) for (let floor = 0; floor < 4; floor++) {
    const g = start(2, { lot }), count = (list, f) => ["S", "M", "L"].map(s => list.filter(x => f(x) === s).length);
    assert.deepEqual(count(deck(g, floor), c => CARS[c.type].bay), count(lotAt(g, floor).bays, b => b.size));
  }
  assert.notDeepEqual(deck(start(2, {}, 1000), 0), deck(start(2, {}, 2000), 0));
});

test("every car fits the size of bay it's meant for and none smaller", () => {
  const sizes = ["S", "M", "L"], bays = lotOf(0).bays;
  for (const k of CAR_KEYS) for (const bay of bays) assert.equal(fits(CARS[k], bay), sizes.indexOf(bay.size) >= sizes.indexOf(CARS[k].bay), k + " in " + bay.size);
});

test("the car parks are drawn sound: nothing overlaps, everything is inside, cars stand clear in full rows", () => {
  for (let i = 0; i < LOTS.length; i++) {
    const lot = lotOf(i), shapes = lot.bays.map(b => corners(b, b, -.02));
    shapes.forEach((s, k) => {
      assert.ok(s.every(([x, y]) => x > 0 && y > 0 && x < lot.w && y < lot.h), lot.id + " bay " + k + " is outside");
      for (let j = 0; j < k; j++) assert.ok(!overlap(s, shapes[j]), `${lot.id} bays ${j} and ${k} overlap`);
    });
    const cars = full(lot);
    cars.forEach((c, k) => assert.ok(!hits(lot, obstacles(lot, cars.map((o, j) => j === k ? null : o)), CARS[c.type], c), `${lot.id} bay ${k} is blocked`));
    for (const k of CAR_KEYS) assert.ok(!hits(lot, obstacles(lot, cars), CARS[k], spawn(lot)), lot.id + "'s entry is blocked for " + k);
  }
});

// Someone at the wheel: steers for a point a little ahead on the computer's route, slowing for the end.
function chauffeur(lot, b, type) {
  const car = CARS[type], cars = full(lot).map((c, i) => i === b ? null : c), blocks = obstacles(lot, cars);
  const r = route(lot, b, type, car), s = spawn(lot), bay = lot.bays[b];
  let bumps = 0, near = 0;
  for (let t = 0; t < 40; t += 1 / 60) {
    const wb = wheelbase(car), bx = s.x - Math.cos(s.a) * wb / 2, by = s.y - Math.sin(s.a) * wb / 2;
    while (near < r.pts.length - 1 && Math.hypot(r.pts[near + 1][0] - bx, r.pts[near + 1][1] - by) <= Math.hypot(r.pts[near][0] - bx, r.pts[near][1] - by)) near++;
    const left = (r.pts.length - 1 - near) * .3, ahead = 1.2, k = near + Math.round(ahead / .3);
    const over = Math.max(0, k - (r.pts.length - 1)) * .3, [ex, ey] = r.pts[Math.min(k, r.pts.length - 1)];
    const px = ex + Math.cos(bay.a) * over, py = ey + Math.sin(bay.a) * over, d = Math.hypot(px - bx, py - by);
    const lock = car.lock * (1 - .4 * Math.min(1, Math.abs(s.v) / 9)), want = Math.atan(2 * wb * Math.sin(angle(Math.atan2(py - by, px - bx) - s.a)) / d);
    const speed = Math.min(2.4, left * 2.5);
    bumps += drive(lot, blocks, car, s, { steer: Math.max(-1, Math.min(1, want / lock)), gas: s.v < speed ? .4 : 0, brake: s.v > speed + .6 ? 1 : 0 }, 1 / 60);
    if (inBay(car, s, bay) && Math.abs(s.v) < .3) return { ok: true, bumps, t };
  }
  return { ok: false, bumps, s };
}
test("every bay can be driven into with every car it's meant for, with all the others taken", () => {
  const bad = [];
  LOTS.forEach((_, i) => { const lot = lotOf(i); lot.bays.forEach((bay, b) => { for (const k of CAR_KEYS) if (CARS[k].bay === bay.size) { const r = chauffeur(lot, b, k); if (!r.ok || r.bumps) bad.push(`${lot.id} ${b}${bay.size}${bay.row.to} ${k} ${r.ok ? "bumped" : "stuck"}`); } }); });
  assert.deepEqual(bad, []);
});

test("driving: gas, brake, reverse, steering both ways, and coasting to a stop", () => {
  const lot = { ...lotOf(0), beds: [], pillars: [], w: 200, h: 200 }, car = CARS.saloon, at = () => ({ x: 100, y: 100, a: 0, v: 0, steer: 0, stall: 0 });
  const run = (s, input, secs) => { for (let t = 0; t < secs; t += 1 / 60) drive(lot, [], car, s, { steer: 0, gas: 0, brake: 0, ...input }, 1 / 60); return s; };
  const s = run(at(), { gas: 1 }, 2);
  assert.ok(Math.abs(s.v - car.top) < .01 && s.x > 108 && Math.abs(s.y - 100) < 1e-9);
  run(s, { brake: 1 }, .6);
  assert.ok(s.v <= 0);
  assert.equal(run(run(at(), { gas: 1 }, 1), {}, 2).v, 0);
  assert.ok(run(at(), { gas: 1, steer: 1 }, 1).a > .5);
  assert.ok(run(at(), { gas: 1, steer: -1 }, 1).a < -.5);
  assert.ok(run(at(), { brake: 1, steer: 1 }, 1).a < -.3, "backing up turns the other way");
});

test("hitting a wall fast is a bump that stops the car a moment; touching it is free", () => {
  const lot = lotOf(0), car = CARS.saloon, hit = v => { const s = { ...spawn(lot), x: 30, y: 11.2, v }; let n = 0; for (let t = 0; t < .5; t += 1 / 60) n += drive(lot, obstacles(lot, []), car, s, { steer: 0, gas: 1, brake: 0 }, 1 / 60); return [n, s]; };
  const [n, s] = hit(8);
  assert.equal(n, 1); assert.ok(s.stall > 0 && s.stall < STALL_S);
  assert.equal(hit(0)[0], 0);
  assert.ok(!hits(lot, obstacles(lot, []), car, s));
});

test("parking counts, and brings the next car", () => {
  let g = start();
  const a = report(g, 0);
  g = act(g, 0, a, a.at + 50);
  assert.equal(g.p[0].n, 1); assert.equal(g.p[0].i, 1); assert.equal(g.p[0].last, a.at); assert.equal(g.p[0].from, a.at + NEXT_MS);
  assert.equal(g.p[1].n, 0);
  assert.equal(act(g, 0, a, a.at + 60), null, "the same car twice");
});

test("the host turns down what can't be", () => {
  const g = start(), a = report(g, 0), no = (more, now) => assert.equal(act(g, 0, { ...a, ...more }, now ?? (more.at ?? a.at) + 50), null, JSON.stringify(more));
  no({ at: g.start + 100 });                   // before it could have got there
  no({ bumps: 9 });                            // with bumps it would have taken longer
  no({ bumps: -1 }); no({ bumps: .5 });
  no({ x: a.x + 1.5 }); no({ a: a.a + .8 }); no({ x: null }); no({ b: 99 }); no({ b: "0" }); no({ i: 1 }); no({ f: 1 });
  no({ at: a.at + 5000 }, a.at);               // ahead of the clock
  no({ at: g.end + 1 });
  no({}, a.at + 60000);
  const lot = lotAt(g, 0), big = lot.bays.findIndex(b => !fits(CARS[carOf(g, g.p[0]).type], b));
  if (big >= 0) assert.equal(put(g, 0, { b: big }), null);
  const h = put(g, 0);
  assert.equal(put(h, 0, { b: a.b }), null, "a bay that's taken");
});

test("a floor filled without waste turns nobody away and leads to the next", () => {
  for (let lot = 0; lot < LOTS.length; lot++) {
    let g = start(2, { lot, secs: 180 });
    for (const _ of deck(g, 0)) { g = put(g, 0); assert.ok(g); }
    assert.equal(g.p[0].f, 1); assert.equal(g.p[0].away, 0); assert.equal(g.p[0].n, lotOf(lot).bays.length); assert.deepEqual(g.p[0].bays, []);
  }
});

test("a small car in a big bay costs a bigger one its place, and time", () => {
  const g = start(), p = g.p[0], lot = lotAt(g, 0), cars = deck(g, 0);
  // Every small car goes into the biggest bay left.
  while (p.f === 0) {
    const car = CARS[cars[p.i].type], free = lot.bays.map((b, i) => i).filter(i => !p.bays[i] && fits(car, lot.bays[i])).sort((x, y) => lot.bays[y].len - lot.bays[x].len);
    const before = { away: p.away, from: p.from }, b = free[0], bay = lot.bays[b];
    parked(g, p, { b, x: bay.x, y: bay.y, a: bay.a, at: before.from, bumps: 0 });
    if (p.f === 0) assert.equal(p.from, before.from + NEXT_MS + (p.away - before.away) * AWAY_MS);
  }
  assert.ok(p.away > 0); assert.equal(p.n + p.away, cars.length);
});

test("computers keep to the rules, and better ones park more", () => {
  const total = id => { let sum = 0; for (let k = 0; k < 12; k++) { let g = newGame(players(3, id), { lot: k % 4 }, 1000 + k * 7777), now = 1000; while (!g.done) { now += 250; g = tick(g, now) || g; } sum += g.p.reduce((n, p) => n + p.n, 0); } return sum / 36; };
  const [easy, medium, hard] = LEVELS.map(l => total(l.id));
  assert.ok(easy >= 5 && easy < medium && medium < hard, [easy, medium, hard].join(" "));
});

test("a computer's drive starts at the entry, ends in the bay and never jumps", () => {
  let g = newGame(players(2, "medium"), {}, 5000);
  g = tick(g, g.start);
  const p = g.p[0], lot = lotAt(g, 0), { type } = carOf(g, p), at = t => poseOf(lot, type, p.plan, "medium", t), bay = lot.bays[p.plan.b];
  assert.ok(Math.hypot(at(g.start).x - lot.entry.x, at(g.start).y - lot.entry.y) < .01);
  const end = at(p.plan.at + p.plan.ms);
  assert.ok(inBay(CARS[type], end, bay, .05));
  for (let t = g.start, was = at(t); t < p.plan.at + p.plan.ms; t += 50) { const n = at(t); assert.ok(Math.hypot(n.x - was.x, n.y - was.y) < .8); was = n; }
});

test("time runs out: a last-moment car still counts, then the most cars win, then the first there", () => {
  let g = start(3);
  g = put(g, 0); g = put(g, 1, { at: report(g, 1).at + 40 });
  assert.equal(g.done, false);
  assert.equal(tick(g, g.end + 10), null);
  const a = { ...report(g, 1), at: g.end };
  const late = act(g, 1, a, g.end + 600);
  assert.equal(late.p[1].n, 2);
  assert.deepEqual(winners(tick(late, g.end + GRACE_MS)), [1]);
  g = tick(g, g.end + GRACE_MS);
  assert.ok(g.done); assert.deepEqual(winners(g), [0]); assert.deepEqual(ranking(g), [0, 1, 2]);
  assert.deepEqual(game.result(g).winners, [0]);
  assert.equal(act(g, 0, a, g.end), null);
});

test("nobody parked: nobody wins; leaving hands the game to the one left", () => {
  let g = start(); g = tick(g, g.end + GRACE_MS);
  assert.deepEqual(game.result(g).winners, []);
  const r = removePlayer(start(), 0);
  assert.ok(r.done); assert.deepEqual(winners(r), [1]);
  const h = removePlayer(start(3), 0);
  assert.ok(!h.done); assert.deepEqual(removePlayer(h, 0), h);
});

test("one player alone meets a computer, and the state is plain JSON", () => {
  const g = start(1);
  assert.equal(g.p.length, 2); assert.deepEqual(g.robot, [false, true]);
  assert.deepEqual(JSON.parse(JSON.stringify(g)), g);
});

test("the last car parked on a floor, with no room for those left: three seconds each, then the lift", () => {
  const g = start(), p = g.p[0], lot = lotAt(g, 0), cars = deck(g, 0);
  // Every bay but the biggest is taken and the last two cars are to come: the smaller one gets the bay.
  const L = lot.bays.findIndex(b => b.size === "L"), van = cars.find(c => CARS[c.type].bay === "L"), small = cars.find(c => CARS[c.type].bay === "S");
  cars.splice(0, cars.length, ...cars.filter(c => c !== van && c !== small), small, van);
  p.bays = lot.bays.map((b, i) => i === L ? null : { type: small.type, x: b.x, y: b.y, a: b.a });
  p.i = cars.length - 2;
  const { x, y, a } = lot.bays[L];
  parked(g, p, { b: L, x, y, a, at: 50000, bumps: 0 });
  assert.deepEqual([p.f, p.i, p.n, p.away, p.bays], [1, 0, 1, 1, []]);
  assert.equal(p.from, 50000 + NEXT_MS + 3000 + LIFT_MS);
});

test("as many cars at the very same moment: both win", () => {
  let g = start(3);
  const a = report(g, 0);
  g = act(g, 0, a, a.at + 50); g = act(g, 2, a, a.at + 60);
  g = tick(g, g.end + GRACE_MS);
  assert.deepEqual(winners(g), [0, 2]);
  assert.deepEqual(ranking(g), [0, 2, 1]);
});

test("whoever left parks no more and comes last, however many cars they had", () => {
  let g = start(3);
  g = put(put(g, 0), 0); g = put(g, 1);
  assert.ok(put(g, 0));
  g = removePlayer(g, 0);
  assert.equal(put(g, 0), null);
  g = tick(g, g.end + GRACE_MS);
  assert.deepEqual(g.p.map(p => p.n), [2, 1, 0]);
  assert.deepEqual(ranking(g), [1, 2, 0]);
  assert.deepEqual(game.result(g).winners, [1]);
});
