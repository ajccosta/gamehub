import { test } from "node:test";
import assert from "node:assert/strict";
import { Reader, Facing, matrix, column } from "../src/games/tabletennis/sensors.js";
import { replay } from "../src/games/tabletennis/hand.js";
import { readings, motionOf, angles } from "../src/games/tabletennis/simulate.js";

const S = { Reader, Facing };
const size = v => Math.hypot(...v), nearest = (path, t) => path.reduce((a, h) => Math.abs(h.t - t) < Math.abs(a.t - t) ? h : a);
// The hand as followed and as it was at `t`, for strokes on a made-up phone.
function follow(strokes, o, t) {
  const { readings, truth } = motionOf(strokes, o), out = replay({ readings }, S);
  return { ...out, is: nearest(out.path, t), was: truth.reduce((a, r) => Math.abs(r[0] - t) < Math.abs(a[0] - t) ? r : a).slice(1), fast: out.path.reduce((a, h) => h.v[0] > a[0] ? h.v : a, [0, 0, 0]) };
}
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ""}: ${a} should be ${b} ± ${by}`);

test("the angles and the matrix undo each other", () => {
  for (const a of [[10, 20, 30], [200, 88, -40], [350, -60, 80], [40, 130, 20], [90, -170, -50]]) {
    const R = matrix(...a), back = matrix(...angles(R));
    R.forEach((r, i) => r.forEach((v, j) => near(back[i][j], v, 1e-9, a)));
  }
});

test("a hand held still stays put, however noisy or wrong about the floor the phone is", () => {
  for (const o of [{}, { noise: .3 }, { tilt: 3 }, { tilt: 2, noise: .2, ios: true }]) {
    const { path } = replay({ readings: readings([], { until: 15000, ...o }) }, S), far = Math.max(...path.map(h => size(h.p)));
    assert.ok(far < .1, `${JSON.stringify(o)}: ${far} m`);
  }
});

test("the paddle goes where the hand goes: aside, up and down, whichever phone and way it faces", () => {
  for (const phone of [{}, { ios: true }, { old: true }, { ios: true, old: true }, { rate: 100 }, { noise: .2, tilt: 2 }]) for (const heading of [0, 75, 200]) for (const [side, up] of [[.4, 0], [-.4, .2], [0, -.2], [.2, .3]]) {
    const { is, was } = follow([{ at: 2500, stroke: "drive", side, up }], { until: 4000, heading, ...phone }, 2500), what = JSON.stringify({ phone, heading, side, up, is: is.p, was });
    assert.ok(Math.hypot(is.p[1] - was[1], is.p[2] - was[2]) < .12, what);
    near(is.p[0], was[0], .15, "forward " + what);
  }
});

test("only the arm gives speed: a flick of the wrist has little, a smash more than a drive", () => {
  const of = stroke => follow([{ at: 2000, stroke }], {}, 2000).fast[0];
  const [flick, block, drive, smash] = ["flick", "block", "drive", "smash"].map(of);
  assert.ok(flick < 1.2 && block < .5, `${flick} ${block}`);
  assert.ok(drive > flick * 2.5 && smash > drive * 1.3, `${flick} ${drive} ${smash}`);
});

test("a topspin rises, a push faces up, and a turned face looks aside", () => {
  const at = s => follow([{ at: 2000, ...s }], {}, 2000).is;
  const topspin = at({ stroke: "topspin" }), push = at({ stroke: "push" });
  assert.ok(topspin.v[2] > 1 && topspin.n[2] < -.3, JSON.stringify(topspin));
  assert.ok(push.n[2] > .3, JSON.stringify(push));
  assert.ok(at({ stroke: "drive", turned: 25 }).n[1] > .3);
});

// Half of the strokes are met within `half` metres of where the hand really is, and every one within `all`.
const RALLIES = {
  "with a rest between strokes": { every: 1600, half: .13, all: .25 },
  "with hardly a rest": { every: 1300, half: .2, all: .3 },
  "with a hand that sways as it waits": { every: 1700, sway: .08, half: .15, all: .3 },
  "without any rest": { every: 1100, sway: .03, half: .3, all: .6 },
};
for (const [name, { every, sway = 0, half, all }] of Object.entries(RALLIES)) test(`after many strokes the hand is still about where it is, ${name}`, () => {
  const strokes = Array.from({ length: 30 }, (_, i) => ({ at: 2000 + i * every, stroke: ["drive", "topspin", "push"][i % 3], side: [-.4, .3, 0][i % 3], up: [.1, -.1, .2][i % 3] }));
  for (const tilt of [0, 2]) {
    const { readings, truth } = motionOf(strokes, { until: 2000 + 30 * every, tilt, sway, noise: .15 }), { path } = replay({ readings }, S);
    const off = strokes.map(s => { const a = nearest(path, s.at), b = truth.reduce((x, r) => Math.abs(r[0] - s.at) < Math.abs(x[0] - s.at) ? r : x); return Math.hypot(a.p[1] - b[2], a.p[2] - b[3]); }).sort((x, y) => x - y);
    assert.ok(off[15] < half && off[29] < all, `tilt ${tilt}: ${off.map(v => v.toFixed(2))}`);
  }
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

test("a sharp lift from rest throws the ball up, once, on every phone; holding, blocking, driving and carrying don't", () => {
  const lifts = (strokes, o) => replay({ readings: readings(strokes, { until: 5000, ...o }) }, S).lifts;
  for (const o of [{}, { ios: true }, { old: true }, { rate: 100 }, { noise: .3, tilt: 2 }, { heading: 130, sway: .05 }]) {
    const what = JSON.stringify(o), up = lifts([{ at: 2500, stroke: "lift" }], o);
    assert.ok(up.length === 1 && Math.abs(up[0] - 2500) < 100, `${what}: ${up}`);
    for (const s of [[], [{ stroke: "block" }], [{ stroke: "drive" }], [{ stroke: "flick" }], [{ stroke: "block", side: .4, up: .1 }]]) assert.deepEqual(lifts(s.map(k => ({ at: 2500, ...k })), o), [], what + JSON.stringify(s));
  }
  // The serve that follows is still a swing.
  const both = replay({ readings: readings([{ at: 2500, stroke: "lift" }, { at: 3160, stroke: "drive", back: .2 }], { until: 5000 }) }, S);
  assert.equal(both.lifts.length, 1);
  assert.ok(Math.max(...both.path.filter(h => h.t > 3000 && h.t < 3300).map(h => h.v[0])) > 2);
});
