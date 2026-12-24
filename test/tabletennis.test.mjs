import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/games/tabletennis/rules.js";
import { TABLE, RUBBERS, landing, step as move } from "../src/games/tabletennis/physics.js";

const NOW = 1e6, me = { name: "Ana" }, bo = { name: "Bo" };
const fresh = (o = {}, players = [me]) => ({ ...R.newGame(players, o, NOW), ready: [true, true] });
const NONE = R.HELPS.find(h => h.id === "none");
const FLAT = { v: [2.5, 0, .6], n: [1, 0, .1] };
// Runs g on, swinging for `seats` so that the paddle meets the ball `late` ms after the top of its bounce.
function play(g, { seats = [0], swing = FLAT, late = 0, until = s => s.done, max = 600000 } = {}) {
  let s = g;
  const swungAt = {};
  while (!until(s) && s.t < g.t + max) {
    s = R.advance(s, s.t + 10);
    for (const i of seats) {
      if (s.by === i || s.dead || s.serve || s.up !== 1 || s.log) continue;
      if (swungAt[i] === s.rally + s.score[0] * 1000 + s.score[1] * 1e6) continue;
      const at = s.t + s.ball.vz / 9.81 * 1000 - R.FOLLOW + late;
      const next = R.act(s, i, R.swung(swing, Math.max(at, s.t + 4)), s.t);
      if (next) { s = next; swungAt[i] = s.rally + s.score[0] * 1000 + s.score[1] * 1e6; }
    }
  }
  return s;
}

test("alone, the computer takes the other side; two play each other", () => {
  assert.deepEqual(fresh().robot, [false, true]);
  assert.deepEqual(fresh({}, [me, bo]).robot, [false, false]);
  assert.deepEqual(fresh({}, [me, { name: "C", ai: { level: "pro" } }]).level, ["gentle", "pro"]);
});

test("a serve bounces on both sides, whoever serves, and a ball nobody meets is the server's point", () => {
  for (let n = 0; n < 4; n++) {
    const g = fresh({}, [me, bo]);
    g.score = [n * 2, 0]; g.target = 21; g.by = R.server(g); g.ball.x = -R.dirOf(g.by) * 1.55;
    const s = R.advance(g, NOW + 6000), tables = s.ev.filter(e => e.k === "table").map(e => e.seat);
    assert.deepEqual(tables.slice(0, 2), [g.by, 1 - g.by]);
    assert.equal(s.score[g.by], g.score[g.by] + 1, JSON.stringify(s.ev));
    assert.equal(s.tally[1 - g.by].none, 1);
  }
});

test("a swing at the ball sends it back on to the table with help, at any sensible angle and timing", () => {
  let n = 0;
  for (const seat of [0, 1]) for (const late of [-60, 0, 120]) for (const up of [-.4, 0, .4]) for (const right of [-.4, 0, .4]) for (const v of [1.4, 3, 6]) {
    const players = seat ? [bo, me] : [me, bo], g = fresh({ help: "lots" }, players);
    g.score = [seat ? 0 : 2, 0]; g.target = 21; g.by = 1 - seat; g.ball.x = -R.dirOf(g.by) * 1.55;
    const s = play(g, { seats: [seat], late, swing: { v: [v, 0, .3], n: [Math.sqrt(1 - up * up - right * right), right, up] }, until: s => s.tally[seat].hit && s.up === 1 || s.dead });
    assert.ok(!s.dead && s.by === seat, JSON.stringify([seat, late, up, right, v, s.ev]));
    n++;
  }
  assert.equal(n, 162);
});

test("without help the angle decides: a flat face goes in, one that looks at the sky goes long", () => {
  const ball = { x: -1.5, y: 0, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, rubber = RUBBERS[1];
  const from = up => landing(R.returned(ball, 0, { v: [1.5, 0, 1.2], n: [Math.sqrt(1 - up * up), 0, up] }, rubber, NONE));
  const good = from(.12);
  assert.ok(good.x > 0 && good.x < TABLE.L / 2 && good.net > TABLE.NET, JSON.stringify(good));
  assert.ok(from(.6).x > TABLE.L / 2, JSON.stringify(from(.6)));
  assert.ok(landing(R.returned(ball, 0, { v: [1.5, 0, 1.2], n: [.92, .38, .1] }, rubber, NONE)).y > .3, "turned right, it goes right");
});

test("with lots of help even the hardest swing leaves the other player time to answer", () => {
  for (const v of [3, 6, 10, 16]) {
    const b = R.returned({ x: -1.4, y: .1, z: .25, vx: -3, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 }, 0, { v: [v, 0, v * .4], n: [.97, 0, -.2] }, RUBBERS.find(r => r.def), R.HELPS.find(h => h.def));
    let ms = 0, up = false;
    while (ms < 2000 && !(up && b.vz <= 0)) { ms += R.DT; if (move(b, R.DT / 1000) === "table") { assert.ok(b.x > 0 && !up); up = true; } }
    assert.ok(up && ms > 800 && ms < 1300, `${v} m/s: ${ms} ms`);
  }
});

test("a swing with no ball coming is counted as such, one too early as a miss, and both change nothing else", () => {
  const g = fresh({}, [bo, me]);
  const idle = R.advance(R.act(g, 0, R.swung(FLAT, NOW + 500), NOW + 500), NOW + 1500);
  assert.equal(idle.tally[0].idle, 1);
  const served = R.advance(g, g.serveAt + 100), whiff = R.advance(R.act(served, 1, R.swung(FLAT, served.t + 4), served.t), served.t + 320);
  assert.equal(whiff.tally[1].whiff, 1);
  assert.deepEqual(whiff.ball, R.advance(g, whiff.t).ball);
});

test("swings make the same game whichever order they arrive in", () => {
  const g = fresh({}, [me, bo]), a = R.swung(FLAT, g.serveAt + 700), b = R.swung(FLAT, g.serveAt + 420), now = g.serveAt + 900;
  const one = R.act(R.act(g, 0, a, now), 1, b, now), two = R.act(R.act(g, 1, b, now), 0, a, now);
  assert.deepEqual(R.advance(one, now + 4000), R.advance(two, now + 4000));
  assert.deepEqual(R.advance(one, now + 4000), R.advance(R.advance(one, now + 301), now + 4000), "nor does stopping on the way");
});

test("a match ends at the target, two points clear, and the host's folding changes nothing", () => {
  const s = play(fresh({ target: 5 }));
  assert.ok(s.done && s.score[s.winner] >= 5 && s.score[s.winner] - s.score[1 - s.winner] >= 2, JSON.stringify(s.score));
  assert.ok(s.tally[0].hit > 3);
  const g = fresh();
  let folded = g;
  for (let t = NOW; t < NOW + 20000; t += 700) folded = R.tick(folded, t) || folded;
  assert.ok(folded.t > g.t);
  assert.deepEqual(R.advance(folded, NOW + 22000), R.advance(g, NOW + 22000));
});

test("a player who leaves is played on by the computer", () => {
  const s = R.removePlayer(fresh({}, [me, bo]), 0, NOW + 3000);
  assert.ok(s.robot[0] && s.players[0].out);
});

test("state stays plain JSON, and bad actions do nothing", () => {
  const s = R.advance(fresh(), NOW + 9000);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  for (const a of [null, {}, { t: "hit" }, { t: "hit", at: NOW, vf: "x" }, { ...R.swung(FLAT, NOW - 9000) }]) assert.equal(R.act(s, 0, a, NOW + 9000), null);
});

test("the first serve waits until every player's phone is ready", () => {
  let g = R.newGame([me, { name: "B" }], {}, NOW);
  assert.equal(R.act(g, 0, { t: "ready" }, NOW + 5000).ready.join(), "true,false");
  g = R.act(g, 0, { t: "ready" }, NOW + 5000);
  assert.equal(R.act(g, 0, { t: "ready" }, NOW + 6000), null);
  g = R.advance(R.act(g, 0, R.swung({ v: [5, 0, 1], n: [1, 0, 0] }, NOW + 9000), NOW + 9050), NOW + 60000);
  assert.deepEqual([g.score, g.tally[0].idle, g.ev.length], [[0, 0], 0, 0], "swings before that are only practice");
  g = R.act(g, 1, { t: "ready" }, NOW + 60000);
  assert.ok(g.serveAt > g.t && g.serveAt < g.t + 4000);
  assert.equal(R.advance(g, g.serveAt + 10).ev[0].k, "serve");
});
