import test from "node:test";
import assert from "node:assert/strict";
import portals from "../src/games/portals/index.js";
import { CHAMBERS, SETS, setOf } from "../src/games/portals/chambers.js";
import { track } from "../src/games/portals/solutions.js";
import { DT, PHH, gateOn, world, atDoor, activeIds, computeLasers, advance, enterChamber, stepTo } from "../src/games/portals/physics.js";
import { SETTINGS } from "../src/games/portals/rules.js";
import { cleared, markCleared } from "../src/games/portals/progress.js";

const NAMES = ["A", "B", "C", "D"].map(name => ({ name, color: "#0284c7" }));
const place = id => CHAMBERS.findIndex(ch => ch.id === id);
const START = 1600;

// A game standing at the start of one chamber, with everyone settled on the floor. It goes on to the first one.
function at(id, count = CHAMBERS[place(id)].players) {
  const g = portals.newGame(NAMES.slice(0, count), {}, START);
  g.chambers = [place(id), 0];
  enterChamber(g);
  return stepTo(g, g.t + 40 * DT);
}
let id = 0;
const does = (g, seat, what, more = {}) => { g.inputs.push({ s: seat, id: ++id, at: g.t + DT, do: what, ...more }); return stepTo(g, g.t + DT); };
const run = (g, steps) => stepTo(g, g.t + steps * DT);
const floorAt = (x, y, panel = 0) => ({ x, y, nx: 0, ny: -1, panel });

test("portals: running on to the wall behind the door still counts", () => {
  for (const ch of SETS[0]) {
    const g = at(ch.id);
    Object.assign(g.bodies[0], { x: ch.exit.x - 20, y: ch.exit.y - PHH, vx: 0, vy: 0 });
    does(g, 0, "move", { m: 1 });
    run(g, 60);
    if (!g.chamber && !ch.gates.length) assert.ok(ch.exit.req.length && atDoor(ch, g.bodies[0].x, g.bodies[0].y), `chamber ${ch.id}: stands at ${g.bodies[0].x}`);
  }
});

test("portals: white panels take portals, dark steel doesn't", () => {
  const g = does(at("1-aperture"), 0, "portal", { slot: 0, x: 16, y: 120 });
  assert.equal(g.portals[0][0].nx, 1);
  does(g, 0, "portal", { slot: 1, x: 60, y: 16 });
  assert.equal(g.portals[0][1], null);
  assert.equal(g.shots, 1);
  assert.deepEqual(g.fx.map(e => e.kind), ["open", "fizzle"]);
});

test("portals: a player standing on a floor portal falls in", () => {
  for (const off of [0, 7, -7]) {
    const g = at("1-cube");
    g.bodies[0].x = 150 + off;
    run(g, 5);
    g.portals[0] = [floorAt(150, 148, 2), { x: 16, y: 45, nx: 1, ny: 0, panel: 0 }];
    run(g, 30);
    assert.equal(g.transits, 1, `standing ${off} from its middle`);
    assert.ok(g.bodies[0].y < 80, "came out on the ledge");
  }
});

test("portals: a player walking over a floor portal falls in, and so does a cube", () => {
  const g = at("1-cube");
  g.portals[0] = [floorAt(150, 148, 2), { x: 16, y: 45, nx: 1, ny: 0, panel: 0 }];
  does(g, 0, "move", { m: 1 });
  for (let k = 0; k < 120 && !g.transits; k++) run(g, 1);
  assert.equal(g.transits, 1);
  const h = at("1-cube");
  h.portals[0] = [floorAt(150, 148, 2), { x: 16, y: 120, nx: 1, ny: 0, panel: 1 }];
  Object.assign(h.cubes[0], { x: 150, y: 142 });
  run(h, 60);
  assert.ok(h.cubes[0].x < 90);
});

test("portals: a portal with no partner is just floor", () => {
  const g = at("1-cube");
  g.bodies[0].x = 150;
  g.portals[0][0] = floorAt(150, 148, 2);
  run(g, 60);
  assert.equal(g.transits, 0);
  assert.ok(g.bodies[0].grounded);
});

test("portals: a long fall comes out as a high jump", () => {
  const g = at("1-fall");
  g.portals[0] = [floorAt(124, 164), floorAt(196, 144, 1)];
  Object.assign(g.bodies[0], { x: 124, y: 75, vx: 0, vy: 0 });
  let top = 999;
  for (let k = 0; k < 90; k++) { run(g, 1); if (g.transits) top = Math.min(top, g.bodies[0].y); }
  assert.ok(g.transits >= 1);
  assert.ok(top < 80, `rose to ${top}`);
});

test("portals: out of a wall that faces the same way, the held key keeps walking out", () => {
  const g = at("1-cube");
  g.portals[0] = [{ x: 16, y: 135, nx: 1, ny: 0, panel: 1 }, { x: 16, y: 45, nx: 1, ny: 0, panel: 0 }];
  does(g, 0, "move", { m: -1 });
  for (let k = 0; k < 200 && !g.transits; k++) run(g, 1);
  assert.equal(g.transits, 1);
  const x = g.bodies[0].x;
  run(g, 12);
  assert.equal(g.transits, 1, "walked straight back in");
  assert.ok(g.bodies[0].x > x);
  does(g, 0, "move", { m: -1 });
  assert.equal(g.bodies[0].flip, false);
});

test("portals: a laser goes through linked portals to its sensor", () => {
  const ch = CHAMBERS[place("1-laser")], g = at("1-laser");
  assert.equal(activeIds(ch, g).open, false);
  g.portals[0] = [{ x: 144, y: 58, nx: -1, ny: 0, panel: 0 }, floorAt(266, 148, 1)];
  const { beams, lit } = computeLasers(ch, g.portals);
  assert.equal(beams.length, 2);
  assert.ok(lit.has("r1"));
  assert.equal(activeIds(ch, g).open, true);
});

test("portals: a cube holds a button down, and the door waits for both players", () => {
  const g = at("1-cube", 2);
  Object.assign(g.bodies[0], { x: 212, y: 139, face: 1 });
  Object.assign(g.cubes[0], { x: 215, y: 142 });
  run(g, 5);
  does(g, 0, "grab");
  assert.equal(g.bodies[0].hold, 0);
  run(g, 5);
  does(g, 0, "grab");
  run(g, 30);
  assert.deepEqual(g.on, ["b1"]);
  g.bodies[0].x = 284;
  run(g, 5);
  assert.equal(g.chamber, 0, "one of two isn't enough");
  g.bodies[1].x = 284;
  run(g, 5);
  assert.equal(g.chamber, 1);
  assert.deepEqual(g.cleared, ["1-cube"]);
});

test("portals: a field closes your portals and dissolves the cube you carry", () => {
  const g = at("1-field");
  Object.assign(g.bodies[0], { x: 80 });
  run(g, 3);
  does(g, 0, "grab");
  assert.equal(g.bodies[0].hold, 0);
  does(g, 0, "portal", { slot: 0, x: 115, y: 148 });
  assert.ok(g.portals[0][0]);
  does(g, 0, "move", { m: 1 });
  run(g, 90);
  assert.ok(g.bodies[0].x > 165);
  assert.equal(g.bodies[0].hold, -1);
  assert.equal(g.portals[0][0], null);
  assert.ok(Math.abs(g.cubes[0].x - CHAMBERS[place("1-field")].cubes[0].x) < 1, "the cube is back where it began");
});

test("portals: acid puts you back at the start", () => {
  const g = at("1-aperture");
  Object.assign(g.bodies[0], { x: 150, y: 130 });
  run(g, 40);
  assert.ok(g.fx.some(e => e.kind === "goo"));
  assert.ok(g.bodies[0].x < 60);
});

test("portals: the host takes each input once, in order and in time", () => {
  let g = portals.newGame(NAMES, {}, START);
  const mv = (n, at, m = 1) => ({ t: "in", do: "move", m, id: n, at });
  const now = START + 400;
  g = portals.act(g, 1, mv(5, START + 200), now);
  assert.equal(g.inputs.length, 1);
  assert.equal(portals.act(g, 1, mv(5, START + 200), now), null, "the same one again");
  assert.equal(portals.act(g, 1, mv(4, START + 300), now), null, "an older one");
  assert.ok(portals.act(g, 0, mv(4, START + 100), now), "another player's numbers are their own");
  assert.equal(portals.act(g, 1, mv(6, now + 5000), now), null, "from the future");
  assert.equal(portals.act(g, 1, mv(6, now - 3000), now), null, "from long ago");
  for (const bad of [null, {}, { t: "in", do: "fly", id: 9, at: now }, { t: "in", do: "constructor", id: 9, at: now }, { t: "in", do: "portal", slot: 0, x: NaN, y: 1, id: 9, at: now }]) assert.equal(portals.act(g, 0, bad, now), null);
  g = portals.tick(g, START + 3000);
  assert.equal(g.t % DT, 0);
  assert.ok(g.bodies[1].x > g.bodies[0].x + 20, "it was played at its own time");
  assert.equal(portals.act(g, 1, mv(5, g.t + DT), g.t + 500), null, "again after it was played");
});

test("portals: folding little by little gives the same chamber as playing it in one go", () => {
  const inputs = track(setOf(2)[0]).inputs.map((a, i) => ({ ...a, id: i + 1, at: START + (a.k + 41) * DT })).map(({ k, ...a }) => a);
  const make = () => portals.newGame(NAMES.slice(0, 2), {}, START);
  const end = START + 24000;
  const whole = advance(make(), end, inputs);
  let bits = make();
  for (let now = START; now < end; now += 208) bits = advance(bits, Math.min(end, now + 208), inputs.filter(a => a.at > bits.t));
  assert.deepEqual(bits, whole);
  assert.equal(whole.chamber, 1);
});

test("portals: when someone leaves, the others go on in a set for as many as they are", () => {
  let g = portals.newGame(NAMES, { start: 5 }, START);
  assert.equal(CHAMBERS[g.chambers[g.chamber]], SETS[3][4]);
  for (const [k, seat] of [2, 0, 3].entries()) {
    g = portals.removePlayer(g, seat, START + 100 * (k + 1));
    assert.equal(g.players[seat].out, true);
    assert.equal(g.done, false);
    assert.equal(CHAMBERS[g.chambers[g.chamber]], SETS[2 - k][4]);
  }
  assert.equal(portals.result(g), null);
  // The one left can finish, wherever they sat.
  Object.assign(g.bodies[1], { x: 0, y: 0 });
  g.chambers = [place("1-aperture")]; g.chamber = 0;
  enterChamber(g);
  Object.assign(g.bodies[1], { x: SETS[0][0].exit.x, y: SETS[0][0].exit.y - PHH });
  run(g, 5);
  assert.ok(g.done);
  assert.deepEqual(portals.result(g).winners, [1]);
  let h = portals.newGame(NAMES.slice(0, 1), {}, START);
  h = portals.removePlayer(h, 0, START + 200);
  assert.equal(h.done, true);
  assert.deepEqual(portals.result(h).winners, []);
});

test("portals: the game starts at the chamber picked, from the set for as many as play", () => {
  for (const n of [1, 2, 3, 4]) {
    assert.deepEqual(SETTINGS[0].options(n).map(o => o[0]), SETS[n - 1].map((_, i) => i + 1));
    const g = portals.newGame(NAMES.slice(0, n), { start: 3 }, START);
    assert.equal(CHAMBERS[g.chambers[g.chamber]], SETS[n - 1][2]);
  }
  assert.equal(portals.newGame(NAMES.slice(0, 2), { start: 20 }, START).chamber, SETS[1].length - 1, "past the end of a smaller set");
});

test("portals: starting over puts everyone back", () => {
  const g = at("1-cube", 2);
  g.bodies[1].x = 200;
  g.portals[0][0] = floorAt(150, 148, 2);
  does(g, 1, "reset");
  assert.equal(g.portals[0][0], null);
  assert.equal(g.bodies[1].x, 104);
});

test("portals: what parts wait for: all, any, not, and two together", () => {
  const has = list => id => list.includes(id);
  const on = (gate, ...list) => gateOn(gate, has(list));
  assert.deepEqual([on({ by: ["a", "b"] }, "a"), on({ by: ["a", "b"] }, "a", "b")], [false, true]);
  assert.deepEqual([on({ by: ["a", "b"], any: true }), on({ by: ["a", "b"], any: true }, "b")], [false, true]);
  assert.deepEqual([on({ by: ["a"], not: true }), on({ by: ["a"], not: true }, "a")], [true, false]);
  assert.deepEqual([on({ by: [["a", "b"], "c"], any: true }, "a"), on({ by: [["a", "b"], "c"], any: true }, "a", "b")], [false, true]);
});

const BASE = CHAMBERS[place("1-aperture")];
// A body in a bare room with the parts given, moved along by hand through a chamber put in for the test.
function room(parts, body, steps, each = () => {}) {
  const ch = { ...BASE, id: "test", solids: [...BASE.solids.slice(0, 4)], panels: [], goo: [], gels: [], pads: [], fizzlers: [], grates: [], gates: [], buttons: [], lasers: [], receivers: [], cubes: [], exit: { x: -500, y: 0, req: [] }, ...parts };
  CHAMBERS.push(ch);
  try {
    const g = portals.newGame(NAMES.slice(0, 1), {}, START);
    g.chambers = [CHAMBERS.length - 1, 0];
    enterChamber(g);
    Object.assign(g.bodies[0], { vx: 0, vy: 0 }, body);
    for (let k = 0; k < steps; k++) { each(g, k); run(g, 1); }
    return g;
  } finally { CHAMBERS.pop(); }
}
const wall = (x, y, w, h) => ({ x, y, w, h });

test("portals: a wall made of two pieces has no foothold where they meet", () => {
  // Bars above a block, flush with each other: pressing against them on the way down must not find its top edge.
  for (let y = 30; y < 60; y++) {
    const g = room({ solids: [...BASE.solids.slice(0, 4), wall(236, 72, 8, 60)], grates: [{ x: 240, y1: 16, y2: 72 }] }, { x: 251, y, input: -1 }, 200);
    assert.ok(g.bodies[0].y > 100, `stood at ${g.bodies[0].y} after a fall from ${y}`);
  }
});

test("portals: a bridge that appears around someone lets them through", () => {
  const gates = [{ kind: "bridge", x: 100, y: 100, w: 60, h: 5, by: ["b"], not: true }];
  const solids = [...BASE.solids.slice(0, 4), wall(16, 148, 288, 16)], buttons = [{ id: "b", x: 280, y: 148 }], cubes = [{ x: 280, y: 142 }];
  const drop = y => { const g = room({ solids, gates, buttons, cubes }, { x: 104, y }, 60, (g, k) => { if (k === 8) g.cubes[0].x = 200; }); return g.bodies[0]; };
  const { x, y } = drop(94);
  assert.deepEqual([x, Math.round(y)], [104, 139]);
  assert.equal(Math.round(drop(60).y), 91, "and holds whoever comes from above");
});

test("portals: levers stay on, timers run out and only players press the plates for them", () => {
  const solids = [...BASE.solids.slice(0, 4), wall(16, 148, 288, 16)], gates = [];
  const pressed = (btn, steps, more = {}) => room({ solids, gates, buttons: [{ id: "b", x: 100, y: 148, ...btn }], ...more }, { x: 100, y: 139 }, steps, (g, k) => { if (k === 5) g.bodies[0].x = 200; }).on;
  assert.deepEqual(pressed({}, 20), []);
  assert.deepEqual(pressed({ kind: "switch" }, 400), ["b"]);
  assert.deepEqual([pressed({ kind: "timer", ms: 1000 }, 40), pressed({ kind: "timer", ms: 1000 }, 100)], [["b"], []]);
  const cubes = [{ x: 100, y: 142 }];
  assert.deepEqual([pressed({}, 30, { cubes }), pressed({ kind: "person" }, 30, { cubes }), pressed({ kind: "person" }, 4)], [["b"], [], ["b"]]);
});

test("portals: shut doors are steel, grilles and bridges only stop what moves", () => {
  const gate = kind => ({ kind, x: 100, y: 16, w: 8, h: 60, by: ["b"] });
  const ch = { ...BASE, gates: [gate("door"), gate("grille"), gate("bridge")] };
  const there = on => { const w = world(ch, on); return [w.solids.length - BASE.solids.length, w.bars.map(b => b.kind)]; };
  assert.deepEqual(there([]), [1, ["grille"]]);
  assert.deepEqual(there(["b"]), [0, ["bridge"]]);
});

test("portals: finished chambers are remembered and ticked where one is picked", () => {
  const had = globalThis.localStorage, kept = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) } });
  try {
    markCleared(["2-after"]);
    markCleared(["2-after", "1-cube"]);
    assert.deepEqual([...cleared()], ["2-after", "1-cube"]);
    assert.deepEqual(SETTINGS[0].options(2).map(o => o[1].startsWith("✓")).filter(Boolean).length, 1);
  } finally { Object.defineProperty(globalThis, "localStorage", { configurable: true, value: had }); }
});

test("portals: whoever left does nothing more, and leaves only once", () => {
  const g = portals.newGame(NAMES.slice(0, 3), {}, START), go = { t: "in", do: "move", m: 1, id: 1, at: START + 200 };
  assert.ok(portals.act(g, 0, go, START + 200));
  const s = portals.removePlayer(g, 0, START + 100);
  assert.equal(portals.act(s, 0, go, START + 200), null);
  assert.ok(portals.act(s, 1, go, START + 200), "the others still do");
  assert.equal(portals.removePlayer(s, 0, START + 300), s);
});

test("portals: when someone leaves, the chamber starts afresh, or the last one of a set that ends sooner", () => {
  const g = portals.newGame(NAMES, { start: SETS[3].length }, START), last = g.chamber;
  // As if the chambers for four went on for longer than those for three.
  g.chambers = [...g.chambers, ...g.chambers.slice(0, SETS[2].length)]; g.chamber = g.chambers.length - 1;
  enterChamber(g); stepTo(g, g.t + 20 * DT);
  assert.ok(g.k > 0 && g.chamber > last);
  g.portals[0][0] = floorAt(150, 148);
  g.inputs = [{ s: 1, id: 1, at: g.t + 100 * DT, do: "jump" }];
  const s = portals.removePlayer(g, 0, g.t);
  assert.equal(CHAMBERS[s.chambers[s.chamber]], SETS[2].at(-1));
  assert.deepEqual([s.k, s.inputs, s.portals[0][0], s.done], [0, [], null, false]);
});
