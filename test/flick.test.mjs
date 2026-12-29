import { test } from "node:test";
import assert from "node:assert/strict";
import { buttonSoccer as game } from "../src/games/soccer/index.js";
import { W, H } from "../src/games/soccer/pitch.js";
import { FR, BR, MAX_FLICK, roll } from "../src/games/soccer/flick.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (n, turn = 0, size = 1) => { const g = game.newGame(players(n), { size, target: 3 }, turn); return g; };

test("teams take turns, their people in rotation; alone you play the computer", () => {
  const g = start(4, 0);
  assert.deepEqual(g.members, [[0, 2], [1, 3]]);
  assert.equal(game.turnOf(g), 0);
  assert.equal(game.turnOf(start(1, 1)), -1, "the computer's kick-off");
});

test("a roll comes out the same every time and stops", () => {
  const g = start(2, 0, 5);
  const a = roll(g.discs, g.ball, 3, .1, -.25), b = roll(g.discs, g.ball, 3, .1, -.25);
  assert.deepEqual(a, b);
  assert.ok(a.ms < 20000);
});

test("hitting the ball keeps the turn, up to three flicks", () => {
  let g = start(2, 0);
  const shot = g => {
    const d = g.discs.findIndex(o => o.team === g.turn), o = g.discs[d], dx = g.ball.x - o.x, dy = g.ball.y - o.y, e = Math.hypot(dx, dy);
    return { t: "flick", d, vx: dx / e * .15, vy: dy / e * .15 };
  };
  for (let k = 1; k < 3; k++) {
    g = game.act(g, 0, shot(g), k * 10000);
    assert.equal(g.last.type, "again");
    assert.equal(game.turnOf(g), 0);
  }
  g = game.act(g, 0, shot(g), 40000);
  assert.ok(["limit", "goal"].includes(g.last.type));
  if (g.last.type === "limit") assert.equal(game.turnOf(g), 1);
});

test("a miss passes the turn; flicks out of turn or of the other team's discs are refused", () => {
  const g = start(2, 0);
  assert.equal(game.act(g, 1, { t: "flick", d: 1, vx: .1, vy: 0 }, 1), null, "not your turn");
  assert.equal(game.act(g, 0, { t: "flick", d: 1, vx: .1, vy: 0 }, 1), null, "not your disc");
  const s = game.act(g, 0, { t: "flick", d: 0, vx: .1, vy: 0 }, 1);
  assert.equal(s.last.type, "miss");
  assert.equal(game.turnOf(s), 1);
  const fast = game.act(g, 0, { t: "flick", d: 0, vx: 5, vy: 0 }, 1);
  assert.ok(Math.abs(Math.hypot(fast.replay.vx, fast.replay.vy) - MAX_FLICK) < 1e-12, "capped");
});

test("a ball rolled into the top goal scores for team 0 and the other team kicks off", () => {
  const g = start(2, 0);
  g.ball = { x: W / 2, y: 20 };
  g.discs[0] = { ...g.discs[0], x: W / 2, y: 20 + FR + BR + 4 };
  const s = game.act(g, 0, { t: "flick", d: 0, vx: 0, vy: -.3 }, 1);
  assert.deepEqual(s.score, [1, 0]);
  assert.equal(s.turn, 1);
  assert.deepEqual(s.ball, { x: W / 2, y: H / 2 });
});

test("the computer waits for the roll to be shown, then plays", () => {
  let g = start(1, 0);
  g = game.act(g, 0, { t: "flick", d: 0, vx: .1, vy: 0 }, 1000);
  assert.equal(game.turnOf(g), -1);
  assert.equal(game.tick(g, 1001), null);
  const s = game.tick(g, 1000 + g.dur + 5000);
  assert.ok(s && s.at > g.at);
  assert.notEqual(s.seed, g.seed);
});

test("a team whose people all leave goes to the computer", () => {
  const g = start(2, 0), s = game.removePlayer(g, 0, 50);
  assert.deepEqual(s.members[0], []);
  assert.equal(game.turnOf(s), -1);
  assert.ok(game.tick(s, 5000));
});

// Seat 0's side about to knock the ball into its own goal, at the bottom.
const ownGoal = g => {
  g.ball = { x: W / 2, y: H - 20 };
  g.discs[0] = { ...g.discs[0], x: W / 2, y: H - 20 - FR - BR - 4 };
  return game.act(g, 0, { t: "flick", d: 0, vx: 0, vy: .3 }, 1);
};

test("an own goal counts for the other team, and the side that let it in kicks off", () => {
  const s = ownGoal(start(4, 0));
  assert.deepEqual(s.score, [0, 1]);
  assert.equal(s.last.own, true);
  assert.equal(s.done, false);
  assert.equal(game.turnOf(s), 2, "the next of the team's people");
});

test("the goal that reaches the target ends it, and the whole team wins, or the computer", () => {
  let g = start(4, 0); g.score = [0, 2];
  let s = ownGoal(g);
  assert.ok(s.done);
  assert.deepEqual(game.result(s).winners, [1, 3]);
  assert.equal(game.act(s, 0, { t: "flick", d: 0, vx: .1, vy: 0 }, 99999), null);
  g = game.removePlayer(start(2, 0), 1, 0); g.score = [0, 2];
  s = ownGoal(g);
  assert.deepEqual([game.result(s).winners, game.result(s).title], [[], "The computer wins"]);
});

test("somebody leaving keeps the turn with whoever has it; on their own turn it goes to a teammate", () => {
  const g = start(5, 0);
  g.rot[0] = 2;
  assert.equal(game.turnOf(g), 4);
  const s = game.removePlayer(g, 0, 50);
  assert.equal(game.turnOf(s), 4);
  assert.equal(game.turnOf(game.removePlayer(s, 4, 60)), 2);
});

test("a flick without a speed is refused", () => {
  for (const v of [{ vx: 0, vy: 0 }, { vx: "1", vy: 0 }, { vx: NaN, vy: .1 }, { vx: .1 }]) assert.equal(game.act(start(2, 0), 0, { t: "flick", d: 0, ...v }, 1), null, JSON.stringify(v));
});
