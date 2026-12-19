import { test } from "node:test";
import assert from "node:assert/strict";
import hockey from "../src/games/airhockey/index.js";
import { W, H, PR, MR, DT, advance, keepIn, moveMallet } from "../src/games/airhockey/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game whose puck is live, sitting at (x, y) moving (vx, vy) at time t.
function live(x, y, vx = 0, vy = 0, n = 2) {
  const g = hockey.newGame(players(n), {}, 0);
  g.serveAt = -1; g.puck = { x, y, vx, vy };
  return g;
}

test("one player gets the computer on the far side", () => {
  const g = hockey.newGame(players(1), { skill: 2, target: 5 }, 1000);
  assert.equal(g.players.length, 2);
  assert.deepEqual(g.robot, [false, true]);
  assert.equal(g.target, 5);
  assert.equal(hockey.turnOf(g), -1);
});

test("every device works out the same puck", () => {
  const g = live(30, 100, .21, -.33);
  const a = advance(g, 2000), b = advance(advance(advance(g, 500), 1234), 2000);
  assert.deepEqual(a.puck, b.puck);
  assert.ok(a.puck.x >= PR && a.puck.x <= W - PR, "stays inside the rim");
});

test("the puck bounces off the side rim and slows down", () => {
  const s = advance(live(10, 100, -.3, 0), 200);
  assert.ok(s.puck.vx > 0, "bounced");
  assert.ok(Math.hypot(s.puck.vx, s.puck.vy) < .3);
});

test("a puck into the top goal scores for side 0 and waits on side 1's half", () => {
  const s = advance(live(W / 2, 20, 0, -.3), 200);
  assert.deepEqual(s.score, [1, 0]);
  assert.equal(s.last.side, 0);
  assert.ok(s.puck.y < H / 2 && s.puck.vy === 0);
  assert.ok(s.serveAt > s.t);
});

test("a puck at the top rim beside the goal bounces", () => {
  const s = advance(live(10, 20, 0, -.3), 200);
  assert.deepEqual(s.score, [0, 0]);
  assert.ok(s.puck.vy > 0);
});

test("a hit sends the puck away from the mallet", () => {
  const g = live(50, 120);
  const s = hockey.act(g, 0, { t: "hit", at: 100, x: 50, y: 120 + PR + MR - 1, vx: 0, vy: -.3 }, 100);
  assert.ok(s && s.puck.vy < -.3);
  assert.equal(s.t, 100);
});

test("a mallet swung fast at the puck meets it and stops at its edge instead of passing through", () => {
  const p = { x: 50, y: 120 }, m = { x: 50, y: 155, tx: 50, ty: 85 };
  let met = 0;
  for (let i = 0; i < 100; i++) {
    if (moveMallet(m, 0, p)) met++;
    assert.ok(Math.hypot(m.x - p.x, m.y - p.y) >= PR + MR - 1e-9);
  }
  assert.ok(met > 0 && m.y > p.y);
  assert.ok(m.vy < 0);
});

test("hits are refused off your half, far from the puck, in the past or by the computer's side", () => {
  const g = live(50, 120);
  const hit = (x, y, at = 100) => ({ t: "hit", at, x, y, vx: 0, vy: -.3 });
  assert.equal(hockey.act(g, 0, hit(50, 150), 100), null, "too far");
  assert.equal(hockey.act(g, 1, hit(50, 130), 100), null, "side 1 can't reach side 0's half");
  const after = hockey.act(g, 0, hit(50, 130, 200), 200);
  assert.equal(hockey.act(after, 0, hit(50, 130, 100), 200), null, "before the last hit");
  assert.equal(hockey.act(live(50, 40, 0, 0, 1), 1, hit(50, 30), 100), null, "computer's side");
  assert.deepEqual(keepIn(1, 50, 130), { x: 50, y: H / 2 });
});

test("the host folds in a goal a second later, and long quiet stretches", () => {
  const g = live(W / 2, 20, 0, -.3);
  assert.equal(hockey.tick(g, 900), null);
  const s = hockey.tick(g, 1300);
  assert.deepEqual(s.score, [1, 0]);
  assert.equal(s.t % DT, 0);
  assert.equal(hockey.tick(live(50, 50), 2000), null);
  assert.ok(hockey.tick(live(50, 50), 4100));
});

test("the last goal ends it; a computer win has no human winner", () => {
  const g = live(W / 2, 140, 0, .3, 1);
  g.score = [0, g.target - 1];
  const s = hockey.tick(g, 2000);
  assert.ok(s.done);
  assert.deepEqual(hockey.result(s).winners, []);
  assert.equal(hockey.result(s).title, "The computer wins");
});

test("a player who leaves hands their side to the computer", () => {
  const s = hockey.removePlayer(live(50, 50), 1, 500);
  assert.deepEqual(s.robot, [false, true]);
  assert.ok(s.players[1].out);
  assert.equal(s.t, 500);
});
