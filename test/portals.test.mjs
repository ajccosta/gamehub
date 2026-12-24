import test from "node:test";
import assert from "node:assert/strict";
import portals from "../src/games/portals/index.js";
import { CHAMBERS } from "../src/games/portals/chambers.js";
import { track } from "../src/games/portals/solutions.js";
import { DT, PORTAL_HALF, PHW, PHH, atDoor, activeIds, computeLasers, advance, enterChamber, stepTo } from "../src/games/portals/physics.js";
import { onFoot } from "./portals-reach.mjs";

const NAMES = [{ name: "A", color: "#0284c7" }, { name: "B", color: "#f97316" }];
const START = 1600;

// A game standing at the start of one chamber, with everyone settled on the floor.
function at(chamber, count = 1) {
  const g = portals.newGame(NAMES.slice(0, count), { chambers: 8 }, START);
  g.chamber = chamber;
  enterChamber(g);
  return stepTo(g, g.t + 40 * DT);
}
let id = 0;
const does = (g, seat, what, more = {}) => { g.inputs.push({ s: seat, id: ++id, at: g.t + DT, do: what, ...more }); return stepTo(g, g.t + DT); };
const run = (g, steps) => stepTo(g, g.t + steps * DT);
const floorAt = (x, y, panel = 0) => ({ x, y, nx: 0, ny: -1, panel });
const seeded = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test("portals: every chamber's panels are wide enough and nobody starts inside a wall", () => {
  for (const ch of CHAMBERS) {
    assert.ok(ch.panels.length >= 2, `chamber ${ch.id}`);
    for (const p of ch.panels) assert.ok(Math.hypot(p.x2 - p.x1, p.y2 - p.y1) >= PORTAL_HALF * 2, `chamber ${ch.id}`);
    for (const seat of [0, 1]) for (const r of ch.solids) {
      const x = ch.spawn[0] + seat * 14, y = ch.spawn[1];
      assert.ok(!(x + PHW - .1 > r.x && x - PHW + .1 < r.x + r.w && y + PHH - .1 > r.y && y - PHH + .1 < r.y + r.h), `chamber ${ch.id}`);
    }
  }
});

for (const [i, ch] of CHAMBERS.entries()) {
  test(`portals: chamber ${ch.id} can't be finished without portals`, () => {
    const foot = onFoot(ch);
    assert.ok(!foot.exit || foot.missing.length, "the exit is reached on foot, and everything it needs is on");
    // The flood must be generous: people running about at random never get anywhere it calls out of reach.
    const rnd = seeded(ch.id * 97);
    for (let game = 0; game < 3; game++) {
      const g = at(i, 2);
      for (let k = 0; k < 2500; k++) {
        for (const s of [0, 1]) {
          const r = rnd();
          if (r < .03) does(g, s, "move", { m: Math.floor(rnd() * 3) - 1 });
          else if (r < .06) does(g, s, "jump");
          else if (r < .07) does(g, s, "grab");
        }
        run(g, 1);
        assert.equal(g.chamber, i, "left the chamber without portals");
        for (const b of g.bodies) assert.ok(foot.holds(b.x, b.y), `at ${b.x}, ${b.y}, which the flood calls out of reach`);
      }
    }
  });
  for (const count of [1, 2]) test(`portals: chamber ${ch.id} can be solved by ${count}`, () => {
    const t = track(i, count);
    assert.ok(t.solved);
    assert.ok(t.end.shots >= 2);
  });
}

test("portals: running on to the wall behind the door still counts", () => {
  for (const [k, ch] of CHAMBERS.entries()) {
    const g = at(k);
    Object.assign(g.bodies[0], { x: ch.exit.x - 20, y: ch.exit.y - PHH, vx: 0, vy: 0 });
    does(g, 0, "move", { m: 1 });
    run(g, 60);
    if (g.chamber === k && !g.done) assert.ok(ch.exit.req.length && atDoor(ch, g.bodies[0].x, g.bodies[0].y), `chamber ${ch.id}: stands at ${g.bodies[0].x}`);
  }
});

test("portals: white panels take portals, dark steel doesn't", () => {
  const g = does(at(0), 0, "portal", { slot: 0, x: 16, y: 120 });
  assert.equal(g.portals[0][0].nx, 1);
  does(g, 0, "portal", { slot: 1, x: 60, y: 16 });
  assert.equal(g.portals[0][1], null);
  assert.equal(g.shots, 1);
  assert.deepEqual(g.fx.map(e => e.kind), ["open", "fizzle"]);
});

test("portals: a player standing on a floor portal falls in", () => {
  for (const off of [0, 7, -7]) {
    const g = at(1);
    g.bodies[0].x = 150 + off;
    run(g, 5);
    g.portals[0] = [floorAt(150, 148, 2), { x: 16, y: 45, nx: 1, ny: 0, panel: 0 }];
    run(g, 30);
    assert.equal(g.transits, 1, `standing ${off} from its middle`);
    assert.ok(g.bodies[0].y < 80, "came out on the ledge");
  }
});

test("portals: a player walking over a floor portal falls in, and so does a cube", () => {
  const g = at(1);
  g.portals[0] = [floorAt(150, 148, 2), { x: 16, y: 45, nx: 1, ny: 0, panel: 0 }];
  does(g, 0, "move", { m: 1 });
  for (let k = 0; k < 120 && !g.transits; k++) run(g, 1);
  assert.equal(g.transits, 1);
  const h = at(1);
  h.portals[0] = [floorAt(150, 148, 2), { x: 16, y: 120, nx: 1, ny: 0, panel: 1 }];
  Object.assign(h.cubes[0], { x: 150, y: 142 });
  run(h, 60);
  assert.ok(h.cubes[0].x < 90);
});

test("portals: a portal with no partner is just floor", () => {
  const g = at(1);
  g.bodies[0].x = 150;
  g.portals[0][0] = floorAt(150, 148, 2);
  run(g, 60);
  assert.equal(g.transits, 0);
  assert.ok(g.bodies[0].grounded);
});

test("portals: a long fall comes out as a high jump", () => {
  const g = at(2);
  g.portals[0] = [floorAt(124, 164), floorAt(196, 144, 1)];
  Object.assign(g.bodies[0], { x: 124, y: 75, vx: 0, vy: 0 });
  let top = 999;
  for (let k = 0; k < 90; k++) { run(g, 1); if (g.transits) top = Math.min(top, g.bodies[0].y); }
  assert.ok(g.transits >= 1);
  assert.ok(top < 80, `rose to ${top}`);
});

test("portals: out of a wall that faces the same way, the held key keeps walking out", () => {
  const g = at(1);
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
  const ch = CHAMBERS[3], g = at(3);
  assert.equal(activeIds(ch, g).open, false);
  g.portals[0] = [{ x: 144, y: 58, nx: -1, ny: 0, panel: 0 }, floorAt(266, 148, 1)];
  const { beams, lit } = computeLasers(ch, g.portals);
  assert.equal(beams.length, 2);
  assert.ok(lit.has("r1"));
  assert.equal(activeIds(ch, g).open, true);
});

test("portals: a cube holds a button down, and the door waits for both players", () => {
  const g = at(1, 2);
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
  assert.equal(g.chamber, 1, "one of two isn't enough");
  g.bodies[1].x = 284;
  run(g, 5);
  assert.equal(g.chamber, 2);
});

test("portals: a field closes your portals and dissolves the cube you carry", () => {
  const g = at(6);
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
  assert.ok(Math.abs(g.cubes[0].x - CHAMBERS[6].cubes[0].x) < 1, "the cube is back where it began");
});

test("portals: acid puts you back at the start", () => {
  const g = at(0);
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
  const inputs = track(1, 2).inputs.map((a, i) => ({ ...a, id: i + 1, at: START + (a.k + 41) * DT })).map(({ k, ...a }) => a);
  const make = () => { const g = portals.newGame(NAMES, { chambers: 8 }, START); g.chamber = 1; enterChamber(g); return g; };
  const end = START + 9600;
  const whole = advance(make(), end, inputs);
  let bits = make();
  for (let now = START; now < end; now += 208) bits = advance(bits, Math.min(end, now + 208), inputs.filter(a => a.at > bits.t));
  assert.deepEqual(bits, whole);
  assert.ok(whole.chamber > 1);
});

test("portals: leaving, and how the game ends", () => {
  let g = portals.newGame(NAMES, { chambers: 3 }, START);
  g = portals.removePlayer(g, 1, START + 100);
  assert.equal(g.players[1].out, true);
  assert.equal(g.done, false);
  assert.equal(portals.result(g), null);
  g = portals.removePlayer(g, 0, START + 200);
  assert.equal(g.done, true);
  assert.deepEqual(portals.result(g).winners, []);
});
