import { test } from "node:test";
import assert from "node:assert/strict";
import soccer from "../src/games/soccer/index.js";
import { W, H, spot } from "../src/games/soccer/pitch.js";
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

test("after a goal everyone lines up again; the last goal ends the game", () => {
  const g = live(W / 2, 6, 0, -.2, 4, 2);
  for (const d of g.discs) Object.assign(d, { x: 20, y: H / 2 + 20 * d.team + 9 * d.slot });
  const s = advance(g, 200);
  assert.deepEqual(s.score, [1, 0]);
  assert.deepEqual(s.discs.map(d => [d.x, d.y]), s.discs.map(d => { const p = spot(d.team, 2, d.slot); return [p.x, p.y]; }));
  assert.ok(!s.done);
  const last = advance({ ...g, score: [4, 4] }, 200);
  assert.deepEqual([last.done, last.winner, last.score], [true, 0, [5, 4]]);
  assert.deepEqual(soccer.result(last).winners, [0, 2]);
});

test("no kick while the ball waits on the spot, nor from a player the computer has taken over", () => {
  const g = live(50, 75, 0, 0, 2, 1), kick = { t: "kick", at: 100, x: 50, y: 75 + PR + BR + 1 };
  assert.ok(soccer.act(g, 0, kick, 200));
  assert.equal(soccer.act({ ...g, serveAt: 1000 }, 0, kick, 200), null, "waiting");
  assert.equal(soccer.act(soccer.act(g, 0, { t: "robot" }, 0), 0, kick, 200), null, "the computer's");
});

test("a team whose only person left wins as the computer", () => {
  const g = Object.assign(live(W / 2, H - 6, 0, .2, 2, 1), { score: [0, 4] });
  const s = advance({ ...g, players: soccer.removePlayer(g, 1, 0).players, discs: soccer.removePlayer(g, 1, 0).discs }, 200);
  assert.deepEqual([s.done, s.winner], [true, 1]);
  assert.deepEqual(soccer.result(s).winners, []);
  assert.equal(soccer.result(s).title, "The computer wins");
  assert.deepEqual(soccer.result(advance(g, 200)).winners, [1], "had they stayed");
});
