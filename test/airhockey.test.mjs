import { test } from "node:test";
import assert from "node:assert/strict";
import hockey from "../src/games/airhockey/index.js";
import { W, H, PR, MR, DT, LEVELS, MAL_V, advance, stepTo, keepIn, moveMallet } from "../src/games/airhockey/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game whose puck is live, sitting at (x, y) moving (vx, vy) at time t.
function live(x, y, vx = 0, vy = 0, n = 2) {
  const g = hockey.newGame(players(n), {}, 0);
  g.serveAt = -1; g.puck = { x, y, vx, vy };
  return g;
}

test("one player gets the computer on the far side, at the usual level", () => {
  const g = hockey.newGame(players(1), { target: 5 }, 1000);
  assert.equal(g.players.length, 2);
  assert.deepEqual(g.robot, [false, true]);
  assert.equal(g.level[1], LEVELS.find(l => l.def).id);
  assert.equal(g.target, 5);
  assert.equal(hockey.turnOf(g), -1);
});

test("computer seats from the lobby play their side at the level picked", () => {
  assert.deepEqual(hockey.ai.levels.map(l => l.id), LEVELS.map(l => l.id));
  const g = hockey.newGame([{ name: "Ana", color: "#000" }, { name: "Inês", color: "#111", ai: { level: "pro" } }], {}, 0);
  assert.deepEqual(g.robot, [false, true]);
  assert.equal(g.level[1], "pro");
  const both = hockey.newGame(LEVELS.slice(0, 2).map(l => ({ name: l.name, color: "", ai: { level: l.id } })), {}, 0);
  assert.deepEqual(both.robot, [true, true]);
  assert.deepEqual(both.level, ["beginner", "gentle"]);
});

// Shots like a person's at the top goal, which a computer defends: how many go in.
function beats(level, n = 200) {
  let goals = 0;
  for (let i = 0; i < n; i++) {
    const g = hockey.newGame([{ name: "Ana", color: "" }, { name: "c", color: "", ai: { level } }], { target: 10 }, i * 7919);
    stepTo(g, g.t + 3000);
    const x = 10 + (i * 37) % 80, y = 90 + (i * 23) % 50, gx = 38 + (i * 11) % 24, bank = i % 3 - 1, v = .3 + (i % 4) * .05;
    const ax = bank < 0 ? 2 * PR - gx : bank > 0 ? 2 * (W - PR) - gx : gx, d = Math.hypot(ax - x, y);
    g.puck = { x, y, vx: (ax - x) / d * v, vy: -y / d * v };
    g.serveAt = g.t - DT;
    goals += stepTo(g, g.t + 1500).score[0];
  }
  return goals / n;
}

test("each level lets in fewer shots than the one below it, and Pro hardly any", () => {
  const rate = LEVELS.map(l => beats(l.id));
  for (let i = 1; i < rate.length; i++) assert.ok(rate[i] < rate[i - 1], `${LEVELS[i].id} ${rate[i]} vs ${rate[i - 1]}`);
  assert.ok(rate[0] > .3 && rate[rate.length - 1] < .1, String(rate));
});

test("a stronger computer beats a weaker one, and both play the same on every device", () => {
  const g = hockey.newGame([{ name: "a", color: "", ai: { level: "beginner" } }, { name: "b", color: "", ai: { level: "sharp" } }], { target: 5 }, 0);
  const a = stepTo(JSON.parse(JSON.stringify(g)), 10 * 60e3), b = advance(advance(g, 4321), 10 * 60e3);
  assert.deepEqual(a, b);
  assert.ok(a.done && a.winner === 1, JSON.stringify(a.score));
});

test("a computer knocks a dead puck out of the corner by its goal", () => {
  for (const level of LEVELS.map(l => l.id)) for (const x of [PR, W - PR]) {
    const g = hockey.newGame([{ name: "a", color: "" }, { name: "b", color: "", ai: { level } }], {}, 0);
    stepTo(g, 3000);
    g.puck = { x, y: PR, vx: 0, vy: 0 }; g.serveAt = g.t - DT;
    stepTo(g, g.t + 5000);
    assert.ok(g.puck.y > 20 || g.score[1], `${level} left the puck at ${g.puck.x},${g.puck.y}`);
  }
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
  assert.ok(s && advance(s, 100).puck.vy < -.3);
  assert.equal(advance(s, 98).puck.vy, 0, "not before its time");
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

test("hits do nothing off your half, far from the puck, before the state or by the computer's side", () => {
  const g = live(50, 120);
  const hit = (x, y, at = 100) => ({ t: "hit", at, x, y, vx: 0, vy: -.3 });
  const after = (seat, a) => advance(hockey.act(g, seat, a, 100) || g, 200).puck;
  assert.deepEqual(after(0, hit(50, 150)), advance(g, 200).puck, "too far");
  assert.deepEqual(after(1, hit(50, 130)), advance(g, 200).puck, "side 1 can't reach side 0's half");
  assert.notDeepEqual(after(0, hit(50, 130)), advance(g, 200).puck);
  assert.equal(hockey.act(advance(g, 150), 0, hit(50, 130, 100), 200), null, "before the state");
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
  assert.equal(s.level[1], LEVELS.find(l => l.def).id);
  assert.ok(s.players[1].out);
  assert.equal(s.t, 500);
});

test("hits do nothing while the puck waits to be served", () => {
  const hit = at => {
    const g = hockey.newGame(players(2), {}, 0);
    g.serveAt = 1500; g.puck = { x: 50, y: 120, vx: 0, vy: 0 };
    return advance(hockey.act(g, 0, { t: "hit", at, x: 50, y: 130, vx: 0, vy: -.3 }, at), at + 100).puck;
  };
  assert.deepEqual(hit(1000), { x: 50, y: 120, vx: 0, vy: 0 });
  assert.ok(hit(1600).vy < 0, "and once it's served they count");
});

test("a mallet said to move faster than one can hits no harder", () => {
  // Mostly sideways, so that the puck stays well under its own top speed.
  const after = v => advance(hockey.act(live(50, 120), 0, { t: "hit", at: 100, x: 50, y: 130, vx: v * .96, vy: v * -.28 }, 100), 102).puck;
  assert.ok(Math.abs(after(3).vy - after(MAL_V).vy) < 1e-3, `${after(3).vy} vs ${after(MAL_V).vy}`);
  assert.ok(after(MAL_V).vy < after(.2).vy && after(.2).vy < 0, "a slower one hits softer");
});

test("a side is handed to the computer once, and an unknown target is the usual 7", () => {
  const g = hockey.act(live(50, 50), 0, { t: "robot" }, 100);
  assert.deepEqual(g.robot, [true, false]);
  assert.equal(hockey.act(g, 0, { t: "robot" }, 200), null);
  assert.equal(hockey.act(g, 0, { t: "hit", at: 200, x: 50, y: 130, vx: 0, vy: -.3 }, 200), null, "their hits no longer count");
  assert.equal(hockey.newGame(players(2), { target: 99 }, 0).target, 7);
  assert.equal(hockey.newGame(players(2), { target: 10 }, 0).target, 10);
});
