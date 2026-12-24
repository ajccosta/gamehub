import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../src/games/tabletennis/physics.js";

const ball = o => ({ x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, ...o });
const DT = .002;
const run = (b, until, dt = DT) => { let t = 0; while (t < 5 && !until(b, t)) { P.step(b, dt); t += dt; } return t; };
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ""}: ${a} should be ${b} ± ${by}`);
const energy = b => P.speedOf(b) ** 2 / 2 + P.spinOf(b) ** 2 * (2 / 3) * P.BALL.R ** 2 / 2;

test("a ball dropped from 30 cm comes back to 23-26 cm, as the rules of the sport ask", () => {
  const b = ball({ x: -.7, z: .3 + P.BALL.R });
  run(b, b => b.vz > 0);
  run(b, b => b.vz <= 0);
  assert.ok(b.z - P.BALL.R > .22 && b.z - P.BALL.R < .26, `came back to ${b.z - P.BALL.R}`);
});

test("a falling ball stops speeding up near 9-10 m/s", () => {
  const b = ball({ z: 200 });
  for (let i = 0; i < 4000; i++) P.fly(b, DT);
  near(-b.vz, 9.4, .6, "terminal speed");
});

test("without spin or air a throw is a parabola: here with little speed, the air hardly shows", () => {
  const b = ball({ z: 1, vx: 1 });
  let t = 0;
  while (b.z > .5) { P.fly(b, DT); t += DT; }
  near(t, Math.sqrt(2 * .5 / P.G), .01, "time to fall half a metre");
});

test("topspin dips, backspin floats, and sidespin curves to its own side", () => {
  const far = w => P.landing(ball({ x: -1.4, z: .3, vx: 8, vz: 1.5, ...w }));
  const flat = far({}), top = far({ wy: 300 }), back = far({ wy: -300 }), side = far({ wz: 300 });
  assert.ok(top.x < flat.x - .3 && back.x > flat.x + .3, `${top.x} ${flat.x} ${back.x}`);
  near(flat.y, 0, 1e-9);
  assert.ok(side.y > .1);
  near(far({ wz: -300 }).y, -side.y, 1e-9, "the other way mirrors it");
});

test("off the table topspin kicks on and backspin holds up", () => {
  const off = (wy, vx = 3) => { const b = ball({ vx, vz: -3, wy }); P.bounce(b, [0, 0, 1], [0, 0, 0], P.TOP); return b; };
  assert.ok(off(400).vx > off(0).vx && off(0).vx > off(-400).vx);
  assert.ok(off(400).vx > 3, "enough topspin speeds it up");
  assert.ok(off(0).vx < 3 && off(0).wy > 0, "a ball without spin slows and starts to roll");
  assert.equal(off(0, 8).vx, off(-400, 8).vx, "when both slip all the way, friction gives them the same");
});

test("a bounce on a surface at rest never makes energy, and rolling balls lose none to friction", () => {
  for (const s of [P.TOP, ...P.RUBBERS]) for (let i = 0; i < 200; i++) {
    const r = k => Math.sin(i * 12.9898 + k * 78.233) * 10;
    const b = ball({ vx: r(1), vy: r(2), vz: -Math.abs(r(3)) - .1, wx: r(4) * 40, wy: r(5) * 40, wz: r(6) * 40 }), was = energy(b);
    P.bounce(b, [0, 0, 1], [0, 0, 0], s);
    assert.ok(energy(b) <= was + 1e-9, `${s.id} ${energy(b)} > ${was}`);
  }
  const b = ball({ vx: 2, vz: -1, wy: 2 / P.BALL.R });
  P.bounce(b, [0, 0, 1], [0, 0, 0], P.TOP);
  near(b.vx, 2, 1e-9); near(b.wy, 2 / P.BALL.R, 1e-9);
});

test("the net stops a low ball and lets a higher one over", () => {
  const cross = z => { const b = ball({ x: -.1, z, vx: 6 }); const met = new Set(); for (let i = 0; i < 30; i++) met.add(P.step(b, DT)); return { b, met }; };
  assert.ok(cross(.08).met.has("net") && cross(.08).b.x < 0);
  assert.ok(!cross(.25).met.has("net") && cross(.25).b.x > 0);
  assert.ok(cross(.165).met.has("cord") && cross(.165).b.x > 0);
});

test("a paddle held still sends the ball back slower; one swung at it, faster", () => {
  const hit = (v, n = [1, 0, 0], r = P.RUBBERS[1]) => { const b = ball({ vx: -5 }); P.strike(b, n, v, r); return b; };
  near(hit([0, 0, 0]).vx, 5 * .78, 1e-9);
  near(hit([4, 0, 0]).vx, 4 + 9 * .78, 1e-9);
  assert.deepEqual(hit([4, 0, 0], [-1, 0, 0]), hit([4, 0, 0]), "either face will do");
  assert.ok(hit([4, 0, 0], P.unit([1, 0, .3])).vz > 1, "an open paddle lifts it");
  assert.ok(hit([4, 0, 0], P.unit([1, .3, 0])).vy > 1, "a paddle turned right sends it right");
});

test("brushing up gives topspin, more of it the grippier the rubber; brushing down gives backspin", () => {
  const brush = (vz, r) => { const b = ball({ vx: -4 }); P.strike(b, [1, 0, 0], [3, 0, vz], r); return b.wy; };
  const [smooth, all, grippy] = P.RUBBERS.map(r => brush(5, r));
  assert.ok(smooth > 0 && all > smooth && grippy > all, `${smooth} ${all} ${grippy}`);
  assert.ok(grippy > 150 && grippy < 1000, `a hard brush gives a real spin: ${grippy} rad/s`);
  near(brush(-5, P.RUBBERS[2]), -grippy, 1e-9);
});

test("incoming topspin climbs off a paddle, backspin drops into the net", () => {
  const block = wy => { const b = ball({ vx: -6, wy }); P.strike(b, [1, 0, 0], [0, 0, 0], P.RUBBERS[2]); return b.vz; };
  assert.ok(block(-300) > .5, "topspin on a ball coming this way is wy < 0");
  assert.ok(block(300) < -.5);
});

test("throwTo lands where it was asked, over the net, with any spin", () => {
  for (const wy of [-200, 0, 300]) for (const y of [-.6, 0, .5]) {
    const p = { x: -1.6, y: .2, z: .15 }, w = [0, wy, 60], v = P.throwTo(p, w, { x: 1, y }, .5);
    const b = ball({ ...p, vx: v[0], vy: v[1], vz: v[2], wy, wz: 60 }), l = P.landing(b);
    near(l.x, 1, .06); near(l.y, y, .04);
    assert.ok(l.net > P.TABLE.NET + P.BALL.R, `crossed at ${l.net}`);
  }
});

test("halving the time step hardly changes a rally shot", () => {
  const end = dt => { const b = ball({ x: -1.5, z: .2, vx: 7, vz: 1.8, wy: 200 }); run(b, (b, t) => t >= .7 - 1e-9, dt); return b; };
  const a = end(.002), b = end(.001);
  near(a.x, b.x, .02); near(a.z, b.z, .02);
});
