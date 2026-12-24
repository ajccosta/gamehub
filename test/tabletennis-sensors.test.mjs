import { test } from "node:test";
import assert from "node:assert/strict";
import { Reader, Facing, matrix, column } from "../src/games/tabletennis/sensors.js";
import { replay } from "../src/games/tabletennis/swing.js";
import { readings, angles, STROKES } from "../src/games/tabletennis/simulate.js";

const S = { Reader, Facing };
const run = (strokes, o, tune) => replay({ readings: readings(strokes, o) }, S, tune);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ""}: ${a} should be ${b} ± ${by}`);

test("the angles and the matrix undo each other", () => {
  for (const a of [[10, 20, 30], [200, 88, -40], [350, -60, 80], [40, 130, 20], [90, -170, -50]]) {
    const R = matrix(...a), back = matrix(...angles(R));
    R.forEach((r, i) => r.forEach((v, j) => near(back[i][j], v, 1e-9, a)));
  }
});

test("a phone held still never swings, however noisy", () => {
  assert.equal(run([], { until: 20000, noise: .5 }).swings.length, 0);
});

for (const stroke of Object.keys(STROKES)) test(`a ${stroke} is one swing, at its fastest, whichever phone and way it faces`, () => {
  for (const phone of [{}, { ios: true }, { old: true }, { ios: true, old: true }, { rate: 100 }, { noise: .4 }]) for (const heading of [0, 75, 200]) {
    const { swings } = run([{ at: 1500, stroke }], { ...phone, heading }), what = JSON.stringify({ stroke, phone, heading, swings: swings.map(s => [s.at, s.v]) });
    assert.equal(swings.length, 1, what);
    near(swings[0].at, 1500, 45, "when " + what);
    assert.ok(swings[0].found - swings[0].at < 80, "found late " + what);
    assert.ok(swings[0].v[0] > 1.3 && Math.abs(swings[0].v[1]) < .5, "towards the table " + what);
  }
});

test("a harder swing reads as faster, a topspin rises and a push faces up", () => {
  const one = s => run([{ at: 1500, ...s }]).swings[0];
  const [drive, smash, topspin, push] = ["drive", "smash", "topspin", "push"].map(stroke => one({ stroke }));
  assert.ok(smash.v[0] > drive.v[0] * 1.3, `${smash.v} ${drive.v}`);
  assert.ok(topspin.v[2] > 1 && topspin.n[2] < -.3, `${topspin.v} ${topspin.n}`);
  assert.ok(push.n[2] > .3, `${push.n}`);
  assert.ok(one({ stroke: "drive", turned: 25 }).n[1] > .3, "turned to the right");
});

test("drawing back slowly, and carrying the phone about, are not swings", () => {
  assert.equal(run([{ at: 1500, back: .3, through: .1, time: .9, sweep: 10, rise: 0 }]).swings.length, 0);
});

test("two swings a second apart are both found", () => {
  assert.equal(run([{ at: 1200 }, { at: 2300 }], { until: 4000 }).swings.length, 2);
});

test("the reader works out the gyroscope's axes and gravity's sign", () => {
  for (const o of [{}, { ios: true }, { old: true }]) {
    const reader = new Reader();
    let most = 0;
    for (const r of readings([{ at: 1200 }, { at: 2400 }], { until: 4000, ...o })) { const n = reader.read(r); if (n && r[1] > 2000) most = Math.max(most, Math.abs(n.spin[0])); }
    assert.equal(reader.sign > 0, !o.ios);
    assert.ok(most > 3, `turning about the level axis across: ${most}`);
    near(reader.rate, 60, 2, "rate");
  }
});

test("lying flat it can't tell which way the big screen is", () => {
  const f = new Facing();
  assert.equal(f.set(matrix(0, 0, 0)), false);
  assert.equal(f.set(matrix(0, 80, 0)), true);
  assert.ok(f.see(column(matrix(0, 80, 0), 2))[0] < -.9);
});
