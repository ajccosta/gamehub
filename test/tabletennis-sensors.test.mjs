import { test } from "node:test";
import assert from "node:assert/strict";
import { Reader, Facing, Clock, rounded, matrix, column } from "../src/games/tabletennis/sensors.js";
import { replay, Follow } from "../src/games/tabletennis/hand.js";
import { sightOf } from "../src/games/tabletennis/record.js";
import { BUZZ } from "../src/games/tabletennis/buzz.js";
import { Camera } from "../src/games/tabletennis/camera.js";
import { readings, motionOf, angles, STROKES } from "../src/games/tabletennis/simulate.js";

const size = v => Math.hypot(...v), nearest = (path, t) => path.reduce((a, h) => Math.abs(h.t - t) < Math.abs(a.t - t) ? h : a);
// The hand as followed and as it was at `t`, for strokes on a made-up phone.
function follow(strokes, o, t) {
  const { readings, truth } = motionOf(strokes, o), out = replay({ readings });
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
    const { path } = replay({ readings: readings([], { until: 15000, ...o }) }), far = Math.max(...path.map(h => size(h.p)));
    assert.ok(far < .2 && size(path[path.length - 1].p) < .05, `${JSON.stringify(o)}: ${far} m`);
  }
});

test("the paddle goes where the hand goes: aside, up and down, whichever phone and way it faces", () => {
  for (const phone of [{}, { ios: true }, { old: true }, { ios: true, old: true }, { rate: 100 }, { noise: .2, tilt: 2 }]) for (const heading of [0, 75, 200]) for (const [side, up] of [[.4, 0], [-.4, .2], [0, -.2], [.2, .3]]) {
    const { is, was } = follow([{ at: 2500, stroke: "drive", side, up }], { until: 4000, heading, ...phone }, 2500), what = JSON.stringify({ phone, heading, side, up, is: is.p, was });
    // Motion alone falls short of a long reach, but goes the same way and more than a third of it.
    const far = Math.hypot(was[1], was[2]), along = (is.p[1] * was[1] + is.p[2] * was[2]) / far, across = Math.abs(is.p[1] * was[2] - is.p[2] * was[1]) / far;
    assert.ok(along > far * .35 && along < far + .1 && across < .12, what);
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

// A slow, even move is nearly as steady as a rest: taken for one, it would stop the paddle on its way.
test("a slow move goes on for as long as the hand does, the way the hand goes", () => {
  for (const o of [{}, { tilt: 2 }, { noise: .1 }, { ios: true, tilt: 1 }]) {
    const { readings, truth } = motionOf([], { until: 30000, sway: .12, ...o }), { path } = replay({ readings });
    let same = 0, all = 0;
    for (let i = 5; i < truth.length - 5; i++) {
      const [a, b] = [truth[i - 5], truth[i + 5]], was = [2, 3].map(k => (b[k] - a[k]) / (b[0] - a[0]) * 1000), from = nearest(path, a[0]).p, to = nearest(path, b[0]).p;
      if (a[0] < 4000 || Math.hypot(...was) < .15) continue;
      all++; same += was[0] * (to[1] - from[1]) + was[1] * (to[2] - from[2]) > 0;
    }
    assert.ok(all > 300 && same / all > .65, `${JSON.stringify(o)}: ${same} of ${all}`);
  }
});

// Motion alone is rough, but it never gets lost: as good after many strokes as at first, and better than a paddle
// that stays in the middle.
const RALLIES = { "with a rest between strokes": { every: 1600 }, "with hardly a rest": { every: 1300 }, "with a hand that sways as it waits": { every: 1700, sway: .08 }, "without any rest": { every: 1100, sway: .03 } };
for (const [name, { every, sway = 0 }] of Object.entries(RALLIES)) test(`after many strokes the hand is still about where it is, ${name}`, () => {
  const strokes = Array.from({ length: 60 }, (_, i) => ({ at: 2000 + i * every, stroke: ["drive", "topspin", "push"][i % 3], side: [-.4, .3, 0][i % 3], up: [.1, -.1, .2][i % 3] })), mean = l => l.reduce((a, v) => a + v, 0) / l.length;
  for (const tilt of [0, 2]) {
    const { readings, truth } = motionOf(strokes, { until: 2000 + 60 * every, tilt, sway, noise: .15 }), { path } = replay({ readings });
    const at = strokes.map(s => [nearest(path, s.at).p, truth.reduce((x, r) => Math.abs(r[0] - s.at) < Math.abs(x[0] - s.at) ? r : x)]);
    const off = at.map(([p, b]) => Math.hypot(p[1] - b[2], p[2] - b[3])), still = at.map(([, b]) => Math.hypot(b[2], b[3])), what = `tilt ${tilt}: ${mean(off.slice(0, 30))} ${mean(off.slice(30))} ${mean(still)} ${Math.max(...off)}`;
    assert.ok(mean(off.slice(30)) < mean(off.slice(0, 30)) + .07 && mean(off) < mean(still) * .92 && Math.max(...off) < .55, what);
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
  const lifts = (strokes, o) => replay({ readings: readings(strokes, { until: 5000, ...o }) }).lifts;
  for (const o of [{}, { ios: true }, { old: true }, { rate: 100 }, { noise: .3, tilt: 2 }, { heading: 130, sway: .05 }]) {
    const what = JSON.stringify(o), up = lifts([{ at: 2500, stroke: "lift" }], o);
    assert.ok(up.length === 1 && Math.abs(up[0] - 2500) < 100, `${what}: ${up}`);
    for (const s of [[], [{ stroke: "block" }], [{ stroke: "drive" }], [{ stroke: "flick" }], [{ stroke: "block", side: .4, up: .1 }]]) assert.deepEqual(lifts(s.map(k => ({ at: 2500, ...k })), o), [], what + JSON.stringify(s));
  }
  // The serve that follows is still a swing.
  const both = replay({ readings: readings([{ at: 2500, stroke: "lift" }, { at: 3160, stroke: "drive", back: .2 }], { until: 5000 }) });
  assert.equal(both.lifts.length, 1);
  assert.ok(Math.max(...both.path.filter(h => h.t > 3000 && h.t < 3300).map(h => h.v[0])) > 2);
});

// Without the steady pull to the middle, to see how right the camera's part is on its own.
const UNDRAWN = { drawn: [1e9, 1e9], unsure: [1e9, 1e9] };
// How far off the hand is at each of many strokes without a rest in between, [across, deep], from the nearest up.
function rally(eye, o = {}, tune = UNDRAWN) {
  const strokes = Array.from({ length: 24 }, (_, i) => ({ at: 2000 + i * 1100, stroke: ["drive", "topspin", "push"][i % 3], side: [-.4, .3, 0][i % 3], up: [.1, -.1, .2][i % 3] }));
  const { readings, truth } = motionOf(strokes, { until: 29000, tilt: 2, sway: .03, noise: .15, eye }), { path } = replay({ readings }, tune, o);
  const off = strokes.map(s => { const is = nearest(path, s.at), was = truth.reduce((a, r) => Math.abs(r[0] - s.at) < Math.abs(a[0] - s.at) ? r : a); return [Math.hypot(is.p[1] - was[2], is.p[2] - was[3]), Math.abs(is.p[0] - was[1])]; });
  return [0, 1].map(k => off.map(o => o[k]).sort((a, b) => a - b));
}
const middle = l => l[l.length >> 1], most = l => l[l.length - 1];

test("a phone that sees its place doesn't wander, however late, rough or turned that place is", () => {
  assert.ok(middle(rally(null)[0]) > .1, "motion alone wanders");
  for (const eye of [{}, { late: 20 }, { late: 100 }, { north: 200 }, { north: -90, noise: .01 }, { every: 16 }, { fast: 2 }, { fast: 1 }]) {
    const [across, deep] = rally(eye);
    assert.ok(middle(across) < .03 && most(across) < .08 && middle(deep) < .06, `${JSON.stringify(eye)}: ${middle(across)} ${most(across)} ${middle(deep)}`);
  }
});

test("out of sight for a while it goes by motion, and is right again once it sees", () => {
  const eye = { lost: [[10000, 13000]] }, { readings, truth } = motionOf([], { until: 20000, sway: .05, eye }), { path } = replay({ readings }, UNDRAWN);
  const is = path[path.length - 1], was = truth[truth.length - 1].slice(1);
  assert.ok(size(is.p.map((v, i) => v - was[i])) < .04);
  assert.ok(path.every(h => h.p.every(Number.isFinite)));
});

test("what the camera was putting right in the stroke it lost sight in is not kept", () => {
  const { readings } = motionOf([], { until: 8000, sway: .02, eye: { lost: [[4000, 9000]] } }), f = new Follow(); let far = 0, set = false;
  for (const r of readings) {
    if (!f.facing.f && r[1] > 600) f.take(f.centre(r[1]));
    f.take(r);
    if (!set && r[1] > 4000) { set = true; f.hand.bias = [-.6, .5, -.5]; }
    if (set) far = Math.max(far, size(f.hand.p));
  }
  assert.ok(far < .053, String(far));
});

test("when the camera's idea of the room jumps, the hand doesn't", () => {
  // Turned and moved, and back again; and moved only. One in mid-stroke costs a few centimetres.
  for (const jumps of [[[10010, 85, [.5, .1, -.5]], [18010, 0, [0, 0, 0]]], [[7710, -50, [0, 0, .9]]], [[7710, 0, [.4, 0, .3]]]]) {
    const [across, deep] = rally({ jumps });
    assert.ok(middle(across) < .08 && middle(deep) < .08 && most(across) < .15, `${JSON.stringify(jumps)}: ${middle(across)} ${most(across)} ${middle(deep)}`);
    const { made } = replay({ readings: motionOf([], { until: 20000, sway: .02, eye: { jumps } }).readings });
    assert.equal(made.filter(m => m[2] === 3).length, jumps.length);
    assert.ok(made.every(m => size(m.slice(7)) < .06), "a hand at rest stays where it is");
  }
});

test("the paddle follows a rally with the steady pull to the middle too", () => {
  const [across, deep] = rally({}, {}, {});
  assert.ok(middle(across) < .08 && most(across) < .12 && middle(deep) < .06, `${middle(across)} ${most(across)} ${middle(deep)}`);
});

// A Follow that has heard `readings`, whose hand was put `by` off at 4000, by a jump of the room the camera noticed or by
// something nothing tells of; tells(m from the middle, ms since then, place) of each after.
function put(by, noticed, readings, tells) {
  const f = new Follow(); let moved = false;
  for (const r of readings) {
    if (!f.facing.f && r[1] > 600) f.take(f.centre(r[1]));
    const { at } = f.take(r);
    if (moved && at) tells(size(f.hand.p), r[1] - 4000, f.hand.p);
    if (!moved && r[1] > 4000) { moved = true; f.hand.shift(by); if (noticed) f.hand.eye.from = f.hand.eye.from.map(v => v + .5); }
  }
}

// ms by which it is gone: while the hand waits, and in play.
for (const [what, noticed, waiting, playing] of [["a jump of the room", true, 1300, 3000], ["what nothing tells of", false, 3000, 5000]])
  test(`whatever ${what} leaves the hand off by is gone within ${waiting / 1000} s of waiting or ${playing / 1000} of playing, any way the phone is held`, () => {
    const strokes = Array.from({ length: 8 }, (_, i) => ({ at: 4300 + i * 1100, stroke: "drive" }));
    for (const by of [[0, .8, 0], [.3, -.8, .2], [0, 0, -.7]]) for (const angle of [0, 60, 85]) {
      const { readings } = motionOf([], { until: 9000, eye: {}, held: angle });
      put(by, noticed, readings, (off, ms) => assert.ok(ms < waiting || off < .1, `${by} at ${angle}: ${off} m off after ${ms} ms`));
    }
    for (const by of [[0, .8, 0], [0, -.8, .2]]) {
      const { readings, truth } = motionOf(strokes, { until: 13000, eye: {} });
      put(by, noticed, readings, (_, ms, p) => {
        const was = truth.reduce((a, r) => Math.abs(r[0] - ms - 4000) < Math.abs(a[0] - ms - 4000) ? r : a), off = Math.hypot(p[1] - was[2], p[2] - was[3]);
        assert.ok(ms < playing || off < .2, `${by} in play: ${off} m off after ${ms} ms`);
      });
    }
  });

test("a paddle in doubt goes back firmly, one that isn't stays out longer, and a recording carries the doubt on", () => {
  const { readings } = motionOf([], { until: 6000, eye: {} }), left = noticed => {
    let is; put([0, .5, 0], noticed, readings, (off, ms) => { if (ms < 500) is = off; });
    return is;
  };
  assert.ok(left(false) > .28 && left(true) < .22, `${left(false)} ${left(true)}`);
  const f = new Follow();
  for (const r of readings) { if (!f.facing.f && r[1] > 600) f.take(f.centre(r[1])); f.take(r); }
  f.hand.doubt = .3;
  const other = new Follow(), old = f.state(6000);
  other.restore(old); assert.equal(other.hand.doubt, .3);
  // One from before there was any doubt.
  delete old[2].hand.doubt;
  const third = new Follow(); third.restore(old); assert.equal(third.hand.doubt, 0);
});

test("the pull to the middle takes little of a quick reach, and nothing of a stroke's speed or moment", () => {
  for (const side of [-.5, .5]) for (const stroke of ["block", "drive"]) {
    const { readings, truth } = motionOf([{ at: 4000, stroke, side }], { until: 6000, eye: {} });
    const [drawn, free] = [{}, UNDRAWN].map(tune => replay({ readings }, tune).path), was = truth.reduce((a, r) => Math.abs(r[0] - 4000) < Math.abs(a[0] - 4000) ? r : a);
    assert.ok(nearest(drawn, 4000).p[1] / was[2] > .8, `${stroke} ${side}: ${nearest(drawn, 4000).p[1]} of ${was[2]}`);
    const top = l => l.filter(h => h.t > 3700 && h.t < 4300).reduce((a, h) => h.v[0] > a.v[0] ? h : a), [a, b] = [top(drawn), top(free)];
    assert.ok(Math.abs(a.t - b.t) <= 20 && Math.abs(a.v[0] - b.v[0]) < .15 + .05 * b.v[0], `${stroke} ${side}: ${a.v[0]} at ${a.t}, was ${b.v[0]} at ${b.t}`);
  }
});

test("a room that drifts away takes the paddle no further than an arm", () => {
  const { readings } = motionOf([], { until: 9000, sway: .02, eye: {} });
  // It drifts away at a metre a second, too evenly for a jump.
  const { path } = replay({ readings: readings.map(r => r[0] === "p" && r[1] > 4000 ? r.with(2, r[2] + (r[1] - 4000) / 1000) : r) });
  assert.ok(path.every(h => h.p.every(v => Math.abs(v) < 1)));
});

test("left far aside by a jump, a move past an arm's reach doesn't let the hand run away", () => {
  // The room jumps in mid-game and leaves the hand a metre ahead of where it is, and the next stroke goes on from
  // there, past what an arm reaches. The motion alone is a little off all the while, as it is in a real phone.
  const { readings } = motionOf([{ at: 6000, ...STROKES.smash }], { until: 14000, sway: .02, tilt: 4, eye: {} });
  const f = new Follow(), made = []; let far = 0, fast = 0, moved = false;
  for (const r of readings) {
    if (!f.facing.f && r[1] > 600) f.take(f.centre(r[1]));
    const got = f.take(r);
    if (got.made && r[1] > 5700) made.push(got.made);
    if (!moved && r[1] > 5700 && r[0] === "p") {
      moved = true;
      f.hand.shift([1, .3, -.55]); f.hand.eye.hold(f.hand.p); f.hand.bias = [-.6, -.3, 0];
    }
    if (moved) { far = Math.max(far, size(f.hand.p)); fast = Math.max(fast, size(f.hand.v)); }
  }
  assert.ok(far < 1.8 && fast < 9, `${far} m away at ${fast} m/s`);
  assert.ok(size(f.hand.p) < .1, `waiting in the middle it is taken back there: ${size(f.hand.p)}`);
  assert.ok(made.length && made.every(m => m[2] !== 3), "every place is used");
});

test("places can be left out of a recording, and one without them is followed as ever", () => {
  assert.deepEqual(rally({}, { blind: true }), rally(null));
});

test("the camera gives places while it is sure, no picture, and says when it is turned off", async () => {
  const said = [], asked = [], heard = {}; let next = null, at = null, off = 0;
  const session = { updateRenderState() {}, requestReferenceSpace: async () => "room", requestAnimationFrame: f => { next = f; }, addEventListener: (k, f) => { heard[k] = f; }, end: async () => heard.end() };
  const was = ["navigator", "document", "XRWebGLLayer", "isSecureContext"].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  try {
    put("isSecureContext", true); put("XRWebGLLayer", class {});
    put("document", { body: {}, createElement: () => ({ getContext: () => ({ bindFramebuffer() {}, clearColor() {}, clear() {} }) }) });
    put("navigator", {});
    assert.equal(await new Camera().able(), false);
    put("navigator", { xr: { isSessionSupported: async () => true, requestSession: async (kind, o) => { asked.push(kind, ...o.requiredFeatures, ...o.optionalFeatures || []); return session; } } });
    const camera = new Camera(); let frames = 0;
    camera.to(r => said.push(r)); camera.onend = () => off++; camera.onframe = () => frames++;
    assert.equal(await camera.able(), true);
    assert.equal(await camera.start(), true);
    assert.ok(!asked.includes("camera-access"));
    const pose = emulatedPosition => ({ emulatedPosition, transform: { position: { x: 1, y: 2, z: 3 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } });
    for (at of [null, pose(true), pose(false)]) next(0, { getViewerPose: () => at });
    assert.equal(frames, 3);
    assert.deepEqual(said.filter(r => r[0] === "c").map(r => r[2]), ["ready", "starting", "on"]);
    // Every frame is told of, the ones without a sure place too, each with how old its picture was.
    assert.deepEqual(said.filter(r => r[0] !== "c").map(([k, , ...v]) => [k, ...v.slice(0, -1)]), [["n"], ["g", 1, 2, 3, 0, 0, 0, 1], ["p", 1, 2, 3, 0, 0, 0, 1]]);
    assert.ok(said.every(([k, t, ...v]) => k === "c" || v.at(-1) === t));
    camera.stop();
    assert.equal(off, 1); assert.equal(camera.on, false); assert.equal(said.at(-1)[2], "off");
    navigator.xr.requestSession = async () => { throw new Error("refused"); };
    assert.equal(await camera.start(), false);
  } finally { for (const [k, d] of was) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
});

test("a hit is long enough to feel, light, and longer the harder it is", () => {
  const ms = [0, 3, 6, 9, 30].map(BUZZ.hit);
  assert.ok(ms.every((v, i) => v >= 40 && v <= 80 && (!i || v > ms[i - 1])), String(ms));
});

test("a recording begun midway replays as the phone had it, places and all", () => {
  // As paddle.js keeps them: each reading, what was made of it, and now and then how the following stands.
  const strokes = Array.from({ length: 8 }, (_, i) => ({ at: 2500 + i * 1100, stroke: i % 2 ? "drive" : "topspin", side: i % 3 * .2 }));
  const { readings } = motionOf(strokes, { until: 12000, tilt: 2, noise: .15, eye: { late: 40, lost: [[6000, 7000]] } });
  const live = new Follow(), log = [], path = []; let stated = -Infinity;
  const keep = r => log.push(JSON.parse(JSON.stringify(r)));
  live.take(["c", 0, "starting", ""]); live.take(["c", 0, "on", ""]);
  for (const raw of readings) {
    const r = rounded(raw); keep(r);
    const { at, made } = live.take(r);
    if (at) path.push(at);
    if (made) keep(rounded(made));
    if (!live.facing.f && r[1] > 600) { const z = rounded(live.centre(r[1])); keep(z); live.take(z); }
    if (r[1] - stated > 3000) { stated = r[1]; keep(live.state(stated)); }
  }
  for (const from of [0, 4000, 6500]) {
    const part = log.filter(r => r[1] >= from), again = replay({ readings: part, facing: [9, 9, 9] });
    assert.ok(again.path.length > 100 && again.was.length > 50 && again.was.length === again.made.length, `from ${from}: ${[again.path, again.was, again.made].map(l => l.length)}`);
    const then = new Map(path.map(h => [h.t, h]));
    const worst = Math.max(...again.path.map(h => size(h.p.map((v, i) => v - then.get(h.t).p[i]))));
    assert.ok(worst < .002, `from ${from}: ${worst} m`);
  }
  const seen = sightOf(log);
  assert.ok(seen.sure > 100 && seen.gaps.some(([, ms]) => ms > 900) && seen.off[0] < .1, JSON.stringify(seen));
  assert.equal(sightOf(readings.filter(r => r[0] !== "p")), null);
});

test("readings on another clock are put on the page's, each kind by the same shift", () => {
  const c = new Clock();
  assert.deepEqual(c.put(["m", 1.7e12, 1], 500), ["m", 500, 1]);
  assert.deepEqual(c.put(["m", 1.7e12 + 16, 1], 530), ["m", 516, 1]);
  assert.deepEqual(c.put(["p", 498, 2], 500), ["p", 498, 2]);
});
