import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import game from "../src/games/espinho/index.js";
import { COURT, BUTTON, DT, SERVE, TOUCHES, LEVELS, HOME, J, PARTS, advance, lacks, stepTo } from "../src/games/espinho/rules.js";
import { SOUNDS } from "../src/games/espinho/sounds.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const same = x => JSON.parse(JSON.stringify(x));
const start = (n = 2, settings = { traps: 0 }, now = 1000) => game.newGame(players(n), settings, now);
// The ball in flight and nobody near it.
function flying(g, ball, by = 0) {
  const s = same(g);
  s.ph = "play"; s.ball = { x: 0, y: 0, vx: 0, vy: 0, held: -1, by, off: 0, ...ball };
  return s;
}
let id = 1;
const input = (g, seat, at, more) => game.act(g, seat, { t: "in", at, id: ++id, d: 0, u: false, k: false, f: false, ...more }, at);

test("the same state runs on the same on every device, all at once or bit by bit", () => {
  let g = start(2, { traps: 1 }, 777);
  g.robot = [true, true];
  const a = advance(g, g.t + 40000), b = stepTo(same(advance(g, g.t + 11000)), g.t + 40000);
  assert.deepEqual(same(a), same(b));
  assert.ok(JSON.stringify(g).length < 3000, "small enough to send");
});

test("bodies stay together, in their own half and off the floor's underside", () => {
  const s = start(2, { traps: 1 }, 5);
  s.robot = [true, true]; s.level = ["l5", "l3"];
  for (let i = 0; i < 6000 && !s.done; i++) {
    stepTo(s, s.t + DT);
    s.p.forEach((p, seat) => {
      for (const [x, y] of p.q) assert.ok(Number.isFinite(x) && x > COURT.left - 40 && x < COURT.right + 40 && y < COURT.floor + 12, `joint at ${x}, ${y}`);
      const head = p.q[J.head][0];
      assert.ok(seat ? head > COURT.net : head < COURT.net, "head in its own half");
      for (const { a, b, len } of PARTS) if (len) assert.ok(Math.hypot(p.q[a][0] - p.q[b][0], p.q[a][1] - p.q[b][1]) < len * 3 + 20, "limbs give, but not that much");
    });
  }
});

test("a serve goes over the spear, and too long without one gives the point away", () => {
  const g = input(start(), 0, 1500, { f: true }), s = advance(g, 1700);
  assert.equal(s.ph, "play");
  assert.ok(s.ball.held === -1 && s.ball.vx > 0);
  assert.equal(input(start(), 1, 1500, { f: true }) && advance(input(start(), 1, 1500, { f: true }), 1700).ph, "serve", "only the server serves");
  const late = advance(start(), 1000 + SERVE.clock + 100);
  assert.deepEqual([late.won, late.why, late.score], [1, "clock", [0, 1]]);
});

test("the ball landing gives the point to the other side, who serves next", () => {
  for (const seat of [0, 1]) {
    const s = advance(flying(start(), { x: seat ? 780 : -150, y: 300, vy: 200 }, seat), 1600);
    assert.deepEqual([s.won, s.why, s.score[1 - seat]], [1 - seat, "floor", 1]);
    const next = advance(s, 5000);
    assert.equal(next.server, 1 - seat);
    assert.equal(next.p[0].q[J.head][0] < COURT.net, true);
  }
});

test("a fourth touch gives the point away, and a crossing starts the count again", () => {
  const over = { x: HOME[0], y: 215, vy: 150 };
  const third = flying(start(), over); third.n = [TOUCHES - 1, 2];
  const ok = advance(third, 1400);
  assert.equal(ok.n[0], TOUCHES);
  assert.equal(ok.won, -1);
  assert.equal(ok.n[1], 0, "the other side starts from nothing");
  const fourth = flying(start(), over); fourth.n = [TOUCHES, 0];
  const s = advance(fourth, 1400);
  assert.deepEqual([s.won, s.why], [1, "touches"]);
});

test("the ball on a button lets a bone-breaker out after the player on that side, once in a while", () => {
  const y = (BUTTON.top + BUTTON.bottom) / 2;
  for (const [seat, x, vx] of [[0, COURT.left + 40, -300], [1, COURT.right - 40, 300]]) {
    const g = flying(start(2, { traps: 1 }), { x, y, vx }), s = advance(g, 1300);
    assert.equal(s.traps.length, 1);
    assert.equal(s.traps[0].v, seat);
    assert.ok(s.lockTo > s.t);
    assert.equal(advance(flying(start(2, { traps: 0 }), { x, y, vx }), 1300).traps.length, 0, "not when they're off");
  }
});

test("the computer's levels: harder ones win more, and points are worth more", () => {
  assert.deepEqual(LEVELS.map(l => l.worth), [1, 2, 3, 4, 5]);
  let easy = 0, hard = 0;
  for (let k = 0; k < 6; k++) {
    let g = game.newGame([{ name: "a", ai: { level: k % 2 ? "l5" : "l1" } }, { name: "b", ai: { level: k % 2 ? "l1" : "l5" } }], { traps: 0 }, 1000 + k * 7919);
    g = advance(g, g.t + 3e6);
    assert.ok(g.done);
    hard += g.score[k % 2 ? 0 : 1]; easy += g.score[k % 2 ? 1 : 0];
  }
  assert.ok(hard > easy * 1.5, `${hard} against ${easy}`);
  const g = game.newGame([{ name: "a" }, { name: "b", ai: { level: "l3" } }], { traps: 0 }, 1000);
  assert.equal(advance(flying(g, { x: 780, y: 300, vy: 200 }, 1), 1600).pts[0], 300);
  assert.equal(advance(flying(g, { x: -150, y: 300, vy: 200 }, 0), 1600).pts[0], -75);
});

test("control changes: old, wrong and repeated ones are turned down, late ones still count", () => {
  const g = start(), a = { t: "in", at: 1200, id: 500, d: 1, u: false, k: false, f: false };
  const one = game.act(g, 0, a, 1300);
  assert.equal(one.inputs.length, 1);
  assert.equal(game.act(one, 0, a, 1300), null);
  assert.equal(game.act(g, 0, { ...a, d: 7 }, 1300), null);
  assert.equal(game.act(g, 0, { ...a, at: "x" }, 1300), null);
  assert.ok(lacks(g, { ...a, s: 0 }) && !lacks(one, { ...a, s: 0 }));
  assert.ok(advance(one, 2000).p[0].q[J.hip][0] > HOME[0] + 20, "runs right");
  assert.deepEqual(same(advance(g, 2000, [{ s: 0, id: 500, at: 1200, d: 1, u: false, k: false, f: false }]).p), same(advance(one, 2000).p), "the view's guess is what the host works out");
});

test("a match ends at the target, and who leaves is played on by the computer", () => {
  let g = start(); g.score = [9, 3];
  const s = advance(flying(g, { x: 780, y: 300, vy: 200 }, 1), 9000);
  assert.ok(s.done);
  assert.equal(s.winner, 0);
  assert.deepEqual(game.result(s).winners, [0]);
  const left = game.removePlayer(start(), 1, 1000);
  assert.ok(left.robot[1] && left.players[1].out);
  const solo = start(1); solo.done = true; solo.winner = 1;
  assert.deepEqual(game.result(solo).winners, [], "the computer's win is nobody's");
});

test("every mark the rules leave has a sound, once for each", () => {
  const s = start(2, { traps: 1 }, 77), heard = {};
  s.robot = [true, true];
  while (!s.done) { stepTo(s, s.t + 100); for (const [k, { each }] of Object.entries(SOUNDS)) for (const [i] of each(s)) (heard[k] ||= new Set()).add(i); for (const e of s.fx) assert.ok(SOUNDS[e.k], e.k); }
  assert.ok(heard.hit.size > 10 && heard.point.size >= 10 && heard.serve.size >= 10);
});

test("over a bad connection nothing jumps about on either screen, and no control is refused", () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("../tools/netplay.mjs", import.meta.url)),
    "--game", "espinho", "--net", "bad", "--seconds", "30", "--seeds", "1"], { encoding: "utf8" });
  assert.match(out, /refused 0\.0/);
  const snaps = [...out.matchAll(/self\s+([\d.]+) .*?other\s+([\d.]+) .*?ball\s+([\d.]+) /g)];
  assert.equal(snaps.length, 2, out);
  for (const [, self, other, ball] of snaps) assert.ok(+self <= 6 && +other <= 6 && +ball <= 12, out);
});

test("whoever served can't be the first to touch the ball", () => {
  const g = advance(input(start(), 0, 1500, { f: true }), 1700);
  assert.equal(g.ph, "play");
  const s = same(g);
  s.ball = { ...s.ball, x: HOME[0], y: 215, vx: 0, vy: 150, off: 0 };
  const t = advance(s, 2300);
  assert.deepEqual([t.won, t.why], [1, "touches"]);
  assert.equal(advance({ ...s, n: [0, 0] }, 2300).won, -1, "the same touch is fine later in the rally");
});

test("a button that was just hit lets nothing out again for a while", () => {
  const ball = { x: COURT.left + 40, y: (BUTTON.top + BUTTON.bottom) / 2, vx: -300 };
  let g = advance(flying(start(2, { traps: 1 }), ball), 1300);
  const lock = g.lockTo;
  assert.equal(g.traps.length, 1);
  g = advance(flying(g, ball), g.t + 300);
  assert.ok(g.t < lock);
  assert.deepEqual([g.traps.length, g.lockTo], [1, lock], "hit again too soon");
  g = flying(g, ball); g.t = lock + DT; g.traps = [];
  g = advance(g, g.t + 300);
  assert.equal(g.traps.length, 1, "and later it works again");
});

test("handing over to the computer happens once, and then one's own controls don't count", () => {
  const g = start(), s = game.act(g, 0, { t: "robot" }, 1100);
  assert.deepEqual(s.robot, [true, false]);
  assert.equal(game.act(s, 0, { t: "robot" }, 1200), null);
  assert.equal(input(s, 0, 1200, { d: 1 }), null);
  assert.ok(input(s, 1, 1200, { d: 1 }));
});
