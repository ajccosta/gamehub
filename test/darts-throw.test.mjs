import { test } from "node:test";
import assert from "node:assert/strict";
import { PUSH } from "../src/games/darts/rules.js";
import { flick, needle, needlePush, sway, verdict } from "../src/games/darts/throw.js";

const mark = { x: 100, y: 100 };
// A straight flick from (x, 500) at `v` px/ms, leaning `lean` px to the right for each px up.
const samples = (v, lean = 0, x = 100) => [0, 16, 32, 48, 64, 80].map(t => ({ x: x + v * t * lean, y: 500 - v * t, t }));

test("a flick at the right speed, straight at the mark, is a perfect throw", () => {
  assert.deepEqual(flick(samples(1.9), mark, "mouse", 1), { push: 1, side: 0 });
  assert.deepEqual(flick(samples(1.5), mark, "touch", 1), { push: 1, side: 0 });
  assert.deepEqual(verdict({ push: 1, side: 0 }), { hard: 0, right: 0 });
});

test("harder is more push, crooked goes to its side, and an easier feel forgives more", () => {
  const hard = flick(samples(3.5), mark, "mouse", 1), soft = flick(samples(.9), mark, "mouse", 1);
  assert.ok(hard.push > 1 && soft.push < 1);
  assert.ok(flick(samples(1.9, .1), mark, "mouse", 1).side > 0 && flick(samples(1.9, -.1), mark, "mouse", 1).side < 0);
  assert.ok(flick(samples(3.5), mark, "mouse", .45).push < hard.push);
  assert.ok(flick(samples(1.9, .1), mark, "mouse", .45).side < flick(samples(1.9, .1), mark, "mouse", 1).side);
});

test("from beside the mark, straight up and straight at it are both right", () => {
  assert.equal(flick(samples(1.9, .25, 0), mark, "mouse", 1).side, 0);
  assert.equal(flick(samples(1.9, 0, 0), mark, "mouse", 1).side, 0);
  assert.ok(flick(samples(1.9, .5, 0), mark, "mouse", 1).side > 0 && flick(samples(1.9, -.1, 0), mark, "mouse", 1).side < 0);
});

test("the line is taken from where the dart was pulled back to, however far up it's let go", () => {
  const pulled = [{ x: 140, y: 460, t: 0 }, { x: 140, y: 500, t: 400 }, ...[20, 40, 60, 80, 100, 120, 140, 160].map(t => ({ x: 140, y: 500 - 1.9 * t, t: 400 + t }))];
  assert.equal(flick(pulled, mark, "mouse", 1).side, 0);
  const at = pulled.map(s => ({ ...s, x: s.t > 400 ? 140 - 1.9 * (s.t - 400) * .1 : 140 }));
  assert.equal(flick(at, mark, "mouse", 1).side, 0);
});

test("a dart put back down, or a drag that isn't upwards, is no throw", () => {
  assert.equal(flick(samples(.1), mark, "mouse", 1), null);
  assert.equal(flick(samples(1.9).map(s => ({ ...s, y: 1000 - s.y })), mark, "mouse", 1), null);
  assert.equal(flick(samples(1.9).slice(0, 1), mark, "mouse", 1), null);
});

test("whatever the hand does, the throw is one the rules take", () => {
  for (const v of [.4, 1, 30, 500]) for (const lean of [-.5, 0, .5]) {
    const f = flick(samples(v, lean), mark, "mouse", 1.4);
    assert.ok(f.push >= PUSH[0] && f.push <= PUSH[1] && Math.abs(f.side) <= 300);
  }
});

test("the keyboard's needle swings and is right in the middle; the hand steadies, then shakes", () => {
  assert.equal(needle(0), -1);
  assert.ok(Math.abs(needle(520) - 1) < 1e-9);
  assert.equal(needlePush(needle(260), 1), 1);
  assert.ok(needlePush(1, 1) > 1 && needlePush(-1, 1) < 1);
  const most = (a, b) => { let m = 0; for (let t = a; t < b; t += 10) m = Math.max(m, Math.hypot(...sway(t, 1))); return m; };
  assert.ok(most(1000, 2200) < most(0, 400) && most(4500, 6000) > most(1000, 2200));
});
