import test from "node:test";
import assert from "node:assert/strict";
import { Fade, Track } from "../src/smooth.js";

test("a jump fades out without a step, and a second one adds to what's left", () => {
  const f = new Fade(100);
  assert.deepEqual(f.at(0), { x: 0, y: 0 });
  f.jump(40, -20, 0);
  assert.deepEqual(f.at(0), { x: 40, y: -20 });
  const before = f.at(30).x;
  assert.ok(before < 40 && before > 0);
  f.jump(10, 0, 30);
  assert.ok(Math.abs(f.at(30).x - before - 10) < 1e-9);
  assert.equal(f.at(130).x, 0);
  f.jump(5, 5, 200); f.clear();
  assert.equal(f.at(200).x, 0);
});

// A piece going steadily right, 1 a ms, heard every 16 ms, 40 to 70 ms late, with every seventh lost.
function steady(frame) {
  const t = new Track(0, 0), late = i => 40 + (i * 37 % 31), arrive = [];
  for (let i = 0; i < 120; i++) if (i % 7) arrive.push({ at: i * 16, on: i * 16 + late(i) });
  arrive.sort((a, b) => a.on - b.on);
  const seen = [];
  for (let now = 0; now < 1800; now += frame) {
    while (arrive.length && arrive[0].on <= now) { const m = arrive.shift(); t.add(m.at, m.at, 0, now); }
    seen.push({ now, x: t.at(now).x });
  }
  return seen.filter(s => s.now > 600);
}

test("a steady piece is drawn moving steadily, whatever the frame rate", () => {
  for (const frame of [8, 16]) {
    const seen = steady(frame);
    for (let i = 1; i < seen.length; i++) {
      const step = (seen[i].x - seen[i - 1].x) / frame;
      assert.ok(step > .6 && step < 1.4, `${step.toFixed(2)} at ${seen[i].now}`);
    }
    assert.ok(seen.every(s => s.now - s.x < 120), "and not far behind");
  }
});

test("when messages stop, it goes on a little and ends at the last place heard", () => {
  const t = new Track(0, 0);
  for (let i = 0; i < 20; i++) t.add(i * 16, i * 16, 5, i * 16);
  const last = 19 * 16;
  let most = 0;
  for (let now = last; now < last + 1000; now += 8) most = Math.max(most, t.at(now).x);
  assert.ok(most <= last + 45);
  assert.ok(Math.abs(t.at(last + 1000).x - last) < .5 && Math.abs(t.at(last + 1000).y - 5) < .5);
});

test("a missing or absurd stamp counts as just sent", () => {
  for (const at of [undefined, 1e15, -1e15]) {
    const t = new Track(0, 0);
    t.add(at, 50, 60, 1000);
    const p = t.at(2000);
    assert.ok(Math.abs(p.x - 50) < .5 && Math.abs(p.y - 60) < .5);
  }
});
