import { test } from "node:test";
import assert from "node:assert/strict";
import hockey from "../src/games/touchhockey/index.js";
import { W, H, PR, MR, DT, GOAL, LEVELS, advance, stepTo, keepIn, moveMallet, mouth, lead } from "../src/games/touchhockey/rules.js";
import { THEMES, table } from "../src/games/touchhockey/art.js";
import { scope } from "../src/i18n.js";

const { tr } = scope("touchhockey");

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game whose puck is live, sitting at (x, y) moving (vx, vy) at time 0.
function live(x, y, vx = 0, vy = 0, n = 2) {
  const g = hockey.newGame(players(n), {}, 0);
  g.serveAt = -1; g.puck = { x, y, vx, vy };
  return g;
}
const speed = p => Math.hypot(p.vx, p.vy);

test("one player gets an easy computer on the far side, which keeps the original's goal sizes", () => {
  const g = hockey.newGame(players(1), { target: 9, theme: 5 }, 1000);
  assert.deepEqual(g.robot, [false, true]);
  assert.equal(g.level[1], "easy");
  assert.equal(g.target, 9);
  assert.equal(g.theme, "space");
  assert.deepEqual(g.goal, [GOAL, 154]);
  const hard = hockey.newGame([{ name: "a", color: "" }, { name: "c", color: "", ai: { level: "hard" } }], {}, 0);
  assert.deepEqual(hard.goal, [154, 106]);
  assert.deepEqual(mouth(hard, 1), [W / 2 - 53, W / 2 + 53]);
  assert.deepEqual(hockey.ai.levels.map(l => l.id), ["easy", "medium", "hard"]);
});

test("the puck hardly slows on the table but loses a fifth of its speed off the rim", () => {
  const glide = advance(live(W / 2, H / 2, 0, .5), 300);
  assert.ok(speed(glide.puck) > .498 && speed(glide.puck) < .5, String(speed(glide.puck)));
  const s = advance(live(PR + 10, H / 2, -.5, 0), 100);
  assert.ok(s.puck.vx > 0, "bounced");
  assert.ok(Math.abs(speed(s.puck) - .4) < .002, String(speed(s.puck)));
});

test("every device works out the same puck", () => {
  const g = live(90, 300, .71, -1.03);
  const a = advance(g, 2000), b = advance(advance(advance(g, 500), 1234), 2000);
  assert.deepEqual(a.puck, b.puck);
  assert.ok(a.puck.x >= PR && a.puck.x <= W - PR);
});

test("a puck into the top goal scores for side 0 and drifts back towards side 1", () => {
  const s = advance(live(W / 2, 60, 0, -1), 200);
  assert.deepEqual(s.score, [1, 0]);
  assert.ok(s.puck.y < H / 2 && s.puck.vy < 0, "heads to side 1, who let it in");
  assert.ok(s.serveAt > s.t);
});

test("beside the goal the puck bounces off the end rim, and off a post", () => {
  const rim = advance(live(40, 60, 0, -1), 200);
  assert.deepEqual(rim.score, [0, 0]);
  assert.ok(rim.puck.vy > 0);
  const [a] = mouth(live(0, 0), 1);
  const post = advance(live(a + 4, 60, 0, -1), 200);
  assert.deepEqual(post.score, [0, 0]);
  assert.ok(post.puck.vy > 0 && post.puck.vx > 0, "knocked back and inwards");
});

test("a hit bounces the puck back, keeps 90% of its speed and adds 0.6 of the paddle's", () => {
  const g = live(W / 2, 300, 0, .5);
  const s = hockey.act(g, 0, { t: "hit", at: 100, x: W / 2, y: 350 + PR + MR - 1, vx: 0, vy: -1 }, 100);
  assert.ok(s);
  const { vy } = advance(s, 100).puck;
  assert.ok(Math.abs(vy - -(.5 * .9 + .6)) < .01, String(vy));
  const fast = hockey.act(live(W / 2, 300), 0, { t: "hit", at: 100, x: W / 2, y: 300 + PR + MR - 1, vx: 0, vy: -3 }, 100);
  assert.ok(speed(advance(fast, 100).puck) <= 1.5 + 1e-9, "no faster than 1500 points/s");
});

test("a paddle swung fast meets the puck instead of passing through, and stops short of the centre line", () => {
  const p = { x: W / 2, y: 330 }, m = { x: W / 2, y: 440, tx: W / 2, ty: 260 };
  let met = 0;
  for (let i = 0; i < 100; i++) {
    if (moveMallet(m, 0, p)) met++;
    assert.ok(Math.hypot(m.x - p.x, m.y - p.y) >= PR + MR - 1e-9);
  }
  assert.ok(met > 0 && m.y > p.y);
  assert.deepEqual(keepIn(1, W / 2, H), { x: W / 2, y: H / 2 - 10 });
  assert.equal(lead(0, H), 0);
  assert.equal(lead(0, H / 2), 45);
});

test("hits do nothing far from the puck, off your half, before the state or by the computer's side", () => {
  const g = live(W / 2, 330);
  const hit = (x, y, at = 100) => ({ t: "hit", at, x, y, vx: 0, vy: -1 });
  const after = (seat, a) => advance(hockey.act(g, seat, a, 100) || g, 200).puck;
  assert.deepEqual(after(0, hit(W / 2, 470)), advance(g, 200).puck, "too far");
  assert.deepEqual(after(1, hit(W / 2, 380)), advance(g, 200).puck, "side 1 can't reach side 0's half");
  assert.notDeepEqual(after(0, hit(W / 2, 390)), advance(g, 200).puck);
  assert.equal(hockey.act(advance(g, 150), 0, hit(W / 2, 390, 100), 200), null, "before the state");
  assert.equal(hockey.act(live(W / 2, 100, 0, 0, 1), 1, hit(W / 2, 60), 100), null, "computer's side");
});

// Shots like a person's at the top goal, which a computer defends: how many go in.
function beats(level, n = 150) {
  let goals = 0;
  for (let i = 0; i < n; i++) {
    const g = hockey.newGame([{ name: "Ana", color: "" }, { name: "c", color: "", ai: { level } }], { target: 15 }, i * 7919);
    stepTo(g, g.t + 3000);
    const [a, b] = mouth(g, 1), x = 40 + (i * 37) % 240, y = 290 + (i * 23) % 150, gx = a + 10 + (i * 11) % (b - a - 20), bank = i % 3 - 1, v = .8 + (i % 4) * .2;
    const ax = bank < 0 ? 2 * PR - gx : bank > 0 ? 2 * (W - PR) - gx : gx, d = Math.hypot(ax - x, y);
    g.puck = { x, y, vx: (ax - x) / d * v, vy: -y / d * v };
    g.serveAt = g.t - DT;
    goals += stepTo(g, g.t + 1200).score[0];
  }
  return goals / n;
}

test("each level lets in fewer shots than the one below it", () => {
  const rate = LEVELS.map(l => beats(l.id));
  for (let i = 1; i < rate.length; i++) assert.ok(rate[i] < rate[i - 1], `${LEVELS[i].id} ${rate[i]} vs ${rate[i - 1]}`);
  assert.ok(rate[0] > .25, String(rate));
});

test("a hard computer beats an easy one, the same on every device", () => {
  const g = hockey.newGame([{ name: "a", color: "", ai: { level: "easy" } }, { name: "b", color: "", ai: { level: "hard" } }], { target: 5 }, 0);
  const a = stepTo(JSON.parse(JSON.stringify(g)), 10 * 60e3), b = advance(advance(g, 4321), 10 * 60e3);
  assert.deepEqual(a, b);
  assert.ok(a.done && a.winner === 1, JSON.stringify(a.score));
});

test("a computer knocks a dead puck out of the corners by its goal", () => {
  for (const level of LEVELS.map(l => l.id)) for (const x of [PR, W - PR]) {
    const g = hockey.newGame([{ name: "a", color: "" }, { name: "b", color: "", ai: { level } }], {}, 0);
    stepTo(g, 3000);
    g.puck = { x, y: PR, vx: 0, vy: 0 }; g.serveAt = g.t - DT;
    stepTo(g, g.t + 5000);
    assert.ok(Math.hypot(g.puck.x - x, g.puck.y - PR) > 60 || g.score[1], `${level} left the puck at ${g.puck.x},${g.puck.y}`);
  }
});

test("a computer gets to a dead puck anywhere beside its side rims", () => {
  // It used to hover a few points short of some of these for good, so the game never ended.
  const stuck = [];
  for (const level of LEVELS.map(l => l.id)) for (const off of [0, 1, 2, 3, 5, 8]) for (const x of [PR + off, W - PR - off]) for (let y = PR; y < H / 2; y += 12) {
    const g = hockey.newGame([{ name: "a", color: "" }, { name: "b", color: "", ai: { level } }], {}, 0);
    stepTo(g, 3000);
    g.puck = { x, y, vx: 0, vy: 0 }; g.serveAt = g.t - DT;
    const still = () => !g.score[1] && Math.hypot(g.puck.x - x, g.puck.y - y) < 1;
    for (let i = 0; i < 20 && still(); i++) stepTo(g, g.t + 500);
    if (still()) stuck.push(`${level} ${x},${y}`);
  }
  assert.deepEqual(stuck, []);
});

test("computers finish games that used to stall beside a rim", () => {
  for (const at of [1798506320987, 1798501876543, 1798542567901]) {
    const g = hockey.newGame([0, 1].map(i => ({ name: "c" + i, color: "", ai: { level: "easy" } })), { target: 7 }, at);
    assert.ok(stepTo(g, at + 20 * 60e3).done, `${at}: ${g.score}`);
  }
});

test("the last goal ends it; a player who leaves hands their side to the computer", () => {
  const g = live(W / 2, 420, 0, 1, 1);
  g.score = [0, g.target - 1];
  const s = hockey.tick(g, 2000);
  assert.ok(s.done);
  assert.equal(hockey.result(s).title, "The computer wins");
  const left = hockey.removePlayer(live(50, 50), 1, 500);
  assert.deepEqual(left.robot, [false, true]);
  assert.ok(left.players[1].out);
});

test("every theme draws a table, and the lobby offers them all", () => {
  for (const t of THEMES) assert.ok(table({ theme: t.id, goal: [154, 106] }).includes(t.table));
  assert.deepEqual(hockey.settings.find(s => s.key === "theme").options().map(o => o[1]), THEMES.map(t => tr(t.name)));
  assert.equal(hockey.newGame([{ name: "a" }, { name: "b" }], { target: 7, theme: 4 }, 0).theme, "doodle");
});

test("a hit while the puck waits to be served does nothing", () => {
  const g = live(W / 2, 330), waits = { ...g, serveAt: 1000 }, hit = { t: "hit", at: 100, x: W / 2, y: 390, vx: 0, vy: -1 };
  const after = s => advance(hockey.act(s, 0, hit, 100) || s, 200).puck;
  assert.notDeepEqual(after(g), advance(g, 200).puck);
  assert.deepEqual(after(waits), waits.puck);
});

test("a puck into the bottom goal scores for side 1 and drifts back towards side 0", () => {
  const s = advance(live(W / 2, H - 60, 0, 1), 200);
  assert.deepEqual(s.score, [0, 1]);
  assert.equal(s.last.side, 1);
  assert.ok(s.puck.y > H / 2 && s.puck.vy > 0, "heads to side 0, who let it in");
});

test("the computer that takes over from someone who left is easy, and its goal stays the width it was", () => {
  const g = live(50, 50), s = hockey.removePlayer(g, 1, 500);
  assert.deepEqual(g.goal, [GOAL, GOAL]);
  assert.deepEqual(s.goal, [GOAL, GOAL]);
  assert.equal(s.level[1], "easy");
});
