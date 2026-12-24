// Pool's physics against the textbook: what the balls should do, in numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { start, step, run, geometry, pockets, speedOf, firstBall, MAX_SPEED, DT } from "../src/games/pool/physics.js";
import { newGame, tableOf } from "../src/games/pool/rules.js";

const T = tableOf({ variant: "eight" }), R = T.R;
const BIG = { L: 4000, W: 4000, R, corner: 8.6, middle: 7 };       // cushions far out of the way
const G = 0.000981;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b} ± ${tol}`);
const speed = b => Math.sqrt(b.vx * b.vx + b.vy * b.vy);
const deg = (dx, dy) => Math.atan2(dy, dx) * 180 / Math.PI;
const ballOf = (sim, id) => sim.balls.find(b => b.id === id);
const energy = sim => sim.balls.reduce((e, b) => e + b.vx * b.vx + b.vy * b.vy + .4 * (b.X * b.X + b.Y * b.Y + b.Z * b.Z), 0);
const shot = (power, spin = 0, side = 0, dx = 1, dy = 0) => ({ dx, dy, power, spin, side });
const rolling = b => Math.hypot(b.vx - b.Y, b.vy + b.X) < 1e-9;
const until = (sim, done) => { while (!done(sim) && step(sim)); return sim; };
// A white already moving at (vx, vy) with spin (X, Y, Z).
function moving(t, balls, v, cue) { const s = start(t, balls, shot(.5)); Object.assign(s.balls[0], { X: 0, Y: 0, Z: 0, ...v }, cue); return s; }

test("a ball struck dead centre slides, then rolls at 5/7 of its speed", () => {
  const sim = start(BIG, [{ id: 0, x: 1000, y: 2000 }], shot(.6)), v0 = speedOf(.6), b = sim.balls[0];
  until(sim, () => rolling(b));
  near(speed(b) / v0, 5 / 7, .003, "speed once rolling");
  near(sim.steps * DT, 2 * v0 / (7 * .2 * G), DT, "ms until it rolls, 2v/7μg");
  near(b.x - 1000, 12 * v0 * v0 / (49 * .2 * G), 1, "cm it slid, 12v²/49μg");
});

test("a rolling ball runs v²/2μg and stops", () => {
  const v = .1, sim = run(moving(BIG, [{ id: 0, x: 1000, y: 2000 }], { vx: v, vy: 0, Y: v }));
  near(sim.balls[0].x - 1000, v * v / (2 * .013 * G), 1, "cm rolled");
  assert.equal(sim.balls[0].y, 2000);
});

test("full on: a stun stops dead, follow runs on, draw comes back", () => {
  const go = spin => { const s = run(start(BIG, [{ id: 0, x: 1000, y: 2000 }, { id: 1, x: 1020, y: 2000 }], shot(.6, spin))); return ballOf(s, 0).x - (1020 - 2 * R); };
  // The cloth takes a little of the draw on the way there, so a stop shot is hit a touch low.
  near(go(-.08), 0, 6, "a stop shot");
  assert.ok(go(.8) > 40, `follow ran ${go(.8)}`);
  assert.ok(go(-.8) < -40, `draw came back ${go(-.8)}`);
  // and right after the hit the white keeps (1 - e)/2 of its speed, the object ball the rest
  const s = moving(BIG, [{ id: 0, x: 1000, y: 2000 }, { id: 1, x: 1000 + 2 * R + .05, y: 2000 }], { vx: .2, vy: 0 });
  step(s);
  near(ballOf(s, 0).vx, .025 * .2, .002, "the white after a full stun");
  near(ballOf(s, 1).vx, .975 * .2, .002, "the object ball");
});

test("the 90° rule: a stunned white leaves along the tangent line", () => {
  for (const cut of [20, 30, 45, 60]) {
    const a = cut * Math.PI / 180;
    const s = moving(BIG, [{ id: 0, x: 1000, y: 2000 }, { id: 1, x: 1000.05 + 2 * R * Math.cos(a), y: 2000 + 2 * R * Math.sin(a) }], { vx: .3, vy: 0 });
    step(s);
    const w = ballOf(s, 0), o = ballOf(s, 1), between = deg(o.vx, o.vy) - deg(w.vx, w.vy);
    near(between, 90, cut < 25 ? 9 : 6, `degrees between the balls at a ${cut}° cut`);
    // Friction throws the object ball a little towards the white's way: some degrees at most.
    const thrown = cut - deg(o.vx, o.vy);
    assert.ok(thrown > 0 && thrown < 6, `thrown by ${thrown}° at a ${cut}° cut`);
  }
});

test("a rolling white is bent about 30° off its line by a half-ball hit", () => {
  const s = moving(BIG, [{ id: 0, x: 1000, y: 2000 }, { id: 1, x: 1000.05 + 2 * R * Math.cos(Math.PI / 6), y: 2000 + R }], { vx: .15, vy: 0, Y: .15 });
  step(s);
  until(s, () => rolling(ballOf(s, 0)));
  near(-deg(ballOf(s, 0).vx, ballOf(s, 0).vy), 34, 4, "degrees off its line");
});

test("side spin throws the object ball, and outside spin cancels a cut's throw", () => {
  const angle = Z => { const s = moving(BIG, [{ id: 0, x: 1000, y: 2000 }, { id: 1, x: 1000.05 + 2 * R, y: 2000 }], { vx: .1, vy: 0, Y: .1, Z }); step(s); const o = ballOf(s, 1); return deg(o.vx, o.vy); };
  near(angle(0), 0, 1e-9, "no side, no throw");
  assert.ok(angle(.05) > .5 && angle(.05) < 6, `thrown ${angle(.05)}°`);
  near(angle(-.05), -angle(.05), 1e-9, "the same the other way");
});

test("a cushion: head on it comes straight back slower, and a harder hit loses more", () => {
  const back = v => { const s = moving(T, [{ id: 0, x: 60, y: R + .02 }], { vx: 0, vy: -v, X: v }); step(s); const b = s.balls[0]; near(b.vx, 0, 1e-12, "straight back"); return b.vy / v; };
  assert.ok(back(.05) > .6 && back(.05) < .85, `soft: ${back(.05)}`);
  assert.ok(back(.4) > .4 && back(.4) < back(.05), `hard: ${back(.4)}`);
});

test("a cushion's angles: the mirror's near enough, running side opens them, check side closes them a little", () => {
  // Into the rail at 45°, rolling, with side Z: the angle from the rail's normal as it leaves, and once it rolls again.
  const leave = Z => {
    const v = .15 * Math.SQRT1_2, s = moving(T, [{ id: 0, x: 60, y: 12 }], { vx: v, vy: -v, X: v, Y: v, Z }), b = s.balls[0], angle = () => deg(b.vy, b.vx);
    until(s, () => b.vy > 0);
    const off = angle();
    until(s, () => rolling(b));
    return [off, angle()];
  };
  const [plain, later] = leave(0), [running] = leave(-.15), [check] = leave(.15);
  near(plain, 45, 2, "off the cushion");
  assert.ok(later > plain + 5 && later < 64, `the roll it kept carries it longer: ${later}`);
  assert.ok(running > plain + 5, `running side: ${running}`);
  // Friction is already nearly all it can be without side, so check side has less left to add.
  assert.ok(check < plain - 1, `check side: ${check}`);
});

test("the tip's right is the shooter's right: right side goes right off the cushion ahead", () => {
  // Shooting up the screen (y falling), the shooter's right is x growing.
  const s = start(T, [{ id: 0, x: 60, y: 60 }], shot(.4, 0, 1, 0, -1));
  until(s, () => s.balls[0].vy > 0);
  assert.ok(s.balls[0].vx > .01, `went ${s.balls[0].vx}`);
});

test("side spin dies on the cloth at about 10 rad/s²", () => {
  const s = moving(BIG, [{ id: 0, x: 1000, y: 2000 }], { vx: .1, vy: 0, Y: .1, Z: .1 });
  for (let i = 0; i < 500 / DT; i++) step(s);
  near((.1 - s.balls[0].Z) / R * 1000, 10 * .5, .01, "rad/s lost in half a second");
});

const HEAD = { snooker: 15 };
test("energy never grows, balls never overlap or leave the table, on hard breaks of every rack", () => {
  for (const variant of ["eight", "nine", "snooker"]) for (const [seed, dy] of [[1, 0], [2, .01], [3, -.02], [4, .03]]) {
    const g = newGame([{}, {}], { variant }, seed), t = tableOf(g), w = g.balls[0], head = g.balls.find(b => b.id === HEAD[variant]) || g.balls[1];
    if (variant === "snooker") w.y += 15;             // past the blue and the pink, onto the pack's corner red
    const len = Math.hypot(head.x - w.x, head.y - w.y);
    const s = start(t, g.balls, shot(1, seed % 2 ? .5 : -.5, .4, (head.x - w.x) / len, (head.y - w.y) / len + dy));
    let e = energy(s);
    while (step(s)) {
      const now = energy(s);
      assert.ok(now <= e * (1 + 1e-12), `${variant}: energy grew ${e} -> ${now} at ${s.steps}`);
      e = now;
      for (let i = 0; i < s.balls.length; i++) {
        const a = s.balls[i];
        assert.ok(a.x > -3 * t.R && a.x < t.L + 3 * t.R && a.y > -3 * t.R && a.y < t.W + 3 * t.R, `${variant}: ball ${a.id} got out`);
        for (let j = 0; j < i; j++) assert.ok(Math.hypot(a.x - s.balls[j].x, a.y - s.balls[j].y) > 2 * t.R - 1e-4, `${variant}: ${a.id} into ${s.balls[j].id}`);
      }
    }
    for (const a of s.balls) assert.ok(a.x > 0 && a.x < t.L && a.y > 0 && a.y < t.W || pockets(t).some(p => Math.hypot(p.x - a.x, p.y - a.y) < 14), `${variant}: ball ${a.id} stopped at ${a.x}, ${a.y}`);
    assert.equal(s.balls.length + s.potted.length, g.balls.length);
    if (variant !== "snooker") assert.ok(s.rails.length >= 4, `${variant}: a hard break sends balls to the cushions`);
  }
});

test("nothing passes through a ball or a cushion at any speed", () => {
  const s = moving(BIG, [{ id: 0, x: 1000, y: 2000 }, { id: 1, x: 1100, y: 2000 + 2 * R - .01 }], { vx: 10 * MAX_SPEED, vy: 0 });
  until(s, () => s.steps > 20);
  assert.equal(s.first, 1, "even a grazing hit at ten times the speed is seen");
  const c = moving(T, [{ id: 0, x: 60, y: 60 }], { vx: 0, vy: -10 * MAX_SPEED });
  for (let i = 0; i < 40; i++) { step(c); assert.ok(c.balls[0].y > R - 1e-6 && c.balls[0].y < T.W - R + 1e-6); }
});

test("pockets: the middle of the mouth drops, the jaws throw a ball out, the rails are whole", () => {
  const roll = (x, y, dx, dy, v) => { const l = Math.hypot(dx, dy); dx *= v / l; dy *= v / l; return run(moving(T, [{ id: 0, x, y }], { vx: dx, vy: dy, X: -dy, Y: dx })); };
  for (const v of [.08, .2]) {
    assert.equal(roll(40, 40, -1, -1, v).potted.length, 1, "into the corner");
    assert.equal(roll(T.L / 2, 40, 0, -1, v).potted[0].pocket, 4, "into the middle");
  }
  assert.equal(roll(60, R + .001, -1, 0, .1).potted.length, 1, "a ball rolling along the rail drops in the corner");
  assert.equal(roll(80, R + .001, 1, 0, .12).potted.filter(p => p.pocket === 4).length, 0, "and runs past the middle");
  // The jaws: off the line by more, fewer go in; hit hard, fewer than soft.
  const count = v => { let n = 0; for (let off = -8; off <= 8; off += .25) n += roll(60 + off / Math.SQRT2, 60 - off / Math.SQRT2, -1, -1, v).potted.some(p => p.pocket === 0); return n * .25; };
  const soft = count(.12), hard = count(.45);
  assert.ok(soft > 5 && soft < 11, `a soft ball has ${soft} cm of pocket`);
  assert.ok(hard > 4 && hard <= soft, `a hard one ${hard}`);
});

test("the cushions' lines meet at the noses and every pocket has a mouth", () => {
  const g = geometry(T);
  assert.equal(g.pockets.length, 6);
  assert.equal(g.segs.filter(s => !s.jaw).length, 6);
  assert.equal(g.segs.filter(s => s.jaw).length, 12);
  for (const s of g.segs) if (!s.jaw) assert.ok((T.L / 2 - s.ax) * s.nx + (T.W / 2 - s.ay) * s.ny > 0, "cushions face the table");
});

test("the same shot gives the same balls to the last bit, straight or stepped", () => {
  const g = newGame([{}, {}], { variant: "eight" }, 11), a = { dx: .9998, dy: Math.sqrt(1 - .9998 * .9998), power: 1, spin: .3, side: -.4 };
  const one = run(start(T, g.balls, a)), two = start(T, JSON.parse(JSON.stringify(g.balls)), a, []);
  while (step(two));
  assert.deepEqual(one.balls, two.balls);
  assert.deepEqual(one.potted, two.potted);
  assert.ok(two.hits.length > 15);
});

test("the guide finds the ball a straight shot meets", () => {
  const hit = firstBall(T, [{ id: 0, x: 40, y: 60 }, { id: 5, x: 100, y: 62 }, { id: 6, x: 140, y: 60 }], 40, 60, 1, 0);
  assert.equal(hit.id, 5);
  near(hit.t, 60 - Math.sqrt(4 * R * R - 4), 1e-9, "distance");
});
