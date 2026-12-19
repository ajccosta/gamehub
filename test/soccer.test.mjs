import { test } from "node:test";
import assert from "node:assert/strict";
import soccer from "../src/games/soccer/index.js";
import { W, H } from "../src/games/soccer/pitch.js";
import { PR, BR, KICK_V, advance, discOf } from "../src/games/soccer/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#" + String(i).repeat(6) }));
// A game whose ball is live, sitting at (x, y) moving (vx, vy) at time 0.
function live(x, y, vx = 0, vy = 0, n = 2, size = 3) {
  const g = soccer.newGame(players(n), { size, target: 5 }, 0);
  g.serveAt = -1; g.ball = { x, y, vx, vy };
  return g;
}

test("people take the forward places and the computer the rest, keeper included", () => {
  const g = soccer.newGame(players(3), { size: 3 }, 1000);
  assert.equal(g.discs.length, 6);
  assert.deepEqual(g.discs.map(d => d.seat), [-1, 2, 0, -1, -1, 1]);
  assert.equal(soccer.turnOf(g), -1);
  assert.equal(soccer.newGame(players(9), { size: 2 }, 0).size, 5, "grows to fit everyone");
});

test("every device works out the same ball", () => {
  const g = live(30, 100, .15, -.2);
  const a = advance(g, 3000), b = advance(advance(advance(g, 700), 1234), 3000);
  assert.deepEqual(a.ball, b.ball);
  assert.deepEqual(a.discs, b.discs);
});

test("the ball bounces off the touchline and slows down", () => {
  const s = advance(live(8, 60, -.2, 0, 2, 1), 100);
  assert.ok(s.ball.vx > 0, "bounced");
  assert.ok(Math.hypot(s.ball.vx, s.ball.vy) < .2);
});

test("a ball into the top goal scores for team 0 and goes back to the spot", () => {
  const s = advance(live(W / 2, 6, 0, -.2, 2, 1), 200);
  assert.deepEqual(s.score, [1, 0]);
  assert.equal(s.last.team, 0);
  assert.deepEqual([s.ball.x, s.ball.y], [W / 2, H / 2]);
  assert.ok(s.serveAt > s.t);
});

test("a kick in reach sends the ball away from the player; one out of reach is refused", () => {
  const g = live(50, 75, 0, 0, 2, 1), me = 0;
  const s = soccer.act(g, me, { t: "kick", at: 100, x: 50, y: 75 + PR + BR + 1 }, 200);
  assert.ok(s, "kick allowed");
  assert.ok(Math.abs(s.ball.vy + KICK_V) < 1e-9 && s.ball.vx === 0, "straight up the pitch");
  assert.equal(soccer.act(g, me, { t: "kick", at: 100, x: 50, y: 120 }, 200), null);
  assert.equal(soccer.act(g, 5, { t: "kick", at: 100, x: 50, y: 80 }, 200), null, "no such player");
});

test("a run into the ball pushes it on", () => {
  const g = live(50, 75, 0, 0, 2, 1);
  const s = soccer.act(g, 0, { t: "hit", at: 50, x: 50, y: 75 + PR + BR - .5, vx: 0, vy: -.05 }, 100);
  assert.ok(s && s.ball.vy < 0);
});

test("a player who leaves hands their place to the computer", () => {
  const g = soccer.newGame(players(2), {}, 0), i = discOf(g, 1);
  const s = soccer.removePlayer(g, 1, 500);
  assert.equal(s.discs[i].seat, -1);
  assert.ok(s.players[1].out);
});

test("computer teams score, and the host folds the game in", () => {
  let g = soccer.newGame(players(1), { size: 2, target: 3 }, 0);
  g = soccer.act(g, 0, { t: "robot" }, 0);
  let now = 0;
  while (!g.done && now < 60 * 60000) { now += 1000; g = soccer.tick(g, now) || g; }
  assert.ok(g.done, "someone reached 3");
  assert.equal(Math.max(...g.score), 3);
  assert.ok(soccer.result(g).lines.length === 2);
});
