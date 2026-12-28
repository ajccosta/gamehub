import test from "node:test";
import assert from "node:assert/strict";
import { HostClock } from "../src/clock.js";

// A repeatable random number in [0, 1).
const dice = (s = 1) => () => (s = s * 16807 % 2147483647) / 2147483647;

// Pings every 3 s and a message every 400 ms, over a link that takes `ms`, up to `ms + jitter`, each way.
function run(clock, { from = 1e6, seconds = 30, ahead = 5000, ms = 60, jitter = 60, seed = 1 } = {}) {
  const rnd = dice(seed), wait = () => ms + rnd() * jitter, inbox = [], worst = { off: 0, step: 0 };
  let last = null;
  for (let t = from; t < from + seconds * 1000; t += 10) {
    if ((t - from) % 3000 === 0) { const up = wait(); inbox.push({ at: t + up + wait(), sent: t, now: t + up + ahead }); }
    if ((t - from) % 400 === 0) inbox.push({ at: t + wait(), now: t + ahead });
    for (const m of inbox.filter(m => m.at <= t)) {
      if (m.sent === undefined) clock.heard(m.now, t); else clock.round(m.sent, m.now, t);
      inbox.splice(inbox.indexOf(m), 1);
    }
    const now = clock.now(t);
    if (t > from + 5000) {
      worst.off = Math.max(worst.off, Math.abs(now - t - ahead));
      worst.step = Math.max(worst.step, Math.abs(now - last - 10));
    }
    last = now;
  }
  return worst;
}

test("a jittery link doesn't move the host's clock about", () => {
  const { off, step } = run(new HostClock());
  assert.ok(off <= 30, `off by ${off} ms`);
  assert.ok(step <= 2, `a step of ${step} ms`);
});

test("before the first ping is answered, it goes by what the messages say", () => {
  const c = new HostClock();
  c.heard(6000, 1050);
  assert.equal(c.now(1050), 6000);
  c.round(1000, 6040, 1100);
  assert.ok(Math.abs(c.now(1100) - 6090) <= 1);
});

test("another host, or a device's clock being changed, moves it there at once", () => {
  for (const ahead of [-7000, 90000]) for (const relink of [true, false]) {
    const c = new HostClock();
    run(c);
    if (relink) c.relink();
    const { off } = run(c, { from: 1e6 + 30000, ahead });
    assert.ok(off <= 30, `off by ${off} ms`);
  }
});

test("numbers that make no sense are left out", () => {
  const c = new HostClock();
  c.round(1000, 6000, 1000);
  c.heard(NaN, 1000); c.round(1000, undefined, 1010); c.round(2000, 1, 1000);
  assert.equal(c.now(1000), 6000);
});

test("it knows how long a message takes there and back", () => {
  const c = new HostClock();
  assert.equal(c.trip, null);
  c.heard(6000, 1000);
  assert.equal(c.trip, null, "a message alone doesn't say");
  for (const [i, ms] of [20, 30, 200, 24, 26].entries()) c.round(2000 + i * 3000, 7000 + ms / 2 + i * 3000, 2000 + ms + i * 3000);
  assert.deepEqual(c.trip, { usual: 26, worst: 200 });
});
