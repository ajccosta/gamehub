import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/minigolf/index.js";
import { HOLES, course } from "../src/games/minigolf/holes.js";
import { MAX_PUTT, roll, onFelt } from "../src/games/minigolf/course.js";
import { CAP } from "../src/games/minigolf/rules.js";
import { scope } from "../src/i18n.js";

const { tr } = scope("minigolf");

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (n, settings = {}) => game.newGame(players(n), { holes: 9, cpus: 0, skill: 1, ...settings }, 0);
// A putt from the ball on turn straight at (x, y) at `speed`.
const at = (g, x, y, speed) => { const b = g.balls[g.turn], dx = x - b.x, dy = y - b.y, l = Math.hypot(dx, dy); return { t: "putt", vx: dx / l * speed, vy: dy / l * speed }; };

test("every hole has its tee and cup on the felt, and courses pick distinct holes", () => {
  HOLES.forEach((h, i) => {
    assert.ok(onFelt(i, ...h.tee), `${tr(h.name)}: tee`);
    assert.ok(onFelt(i, ...h.cup), `${tr(h.name)}: cup`);
  });
  assert.equal(new Set(course(3)).size, 3);
  assert.deepEqual(course(9), HOLES.map((_, i) => i));
});

test("computer players sit after the people; the lobby's numbers are kept", () => {
  const g = start(2, { cpus: 2, holes: 3 });
  assert.equal(g.players.length, 4);
  assert.deepEqual(g.players.map(p => !!p.cpu), [false, false, true, true]);
  assert.equal(g.holes.length, 3);
  assert.equal(game.turnOf(g), 0);
});

test("a roll comes out the same every time and stops", () => {
  for (let h = 0; h < HOLES.length; h++) {
    const [x, y] = HOLES[h].tee, a = roll(h, { x, y }, .05, -.2, 1234), b = roll(h, { x, y }, .05, -.2, 1234);
    assert.deepEqual(a, b);
    assert.ok(a.in || onFelt(h, a.x, a.y), `${tr(HOLES[h].name)}: stopped off the felt`);
  }
});

test("putts go in turn; out of turn, too soft or not a number is refused; too hard is capped", () => {
  const g = start(2);
  assert.equal(game.act(g, 1, { t: "putt", vx: 0, vy: -.1 }, 1), null, "not your turn");
  assert.equal(game.act(g, 0, { t: "putt", vx: 0, vy: 0 }, 1), null, "no putt");
  assert.equal(game.act(g, 0, { t: "putt", vx: NaN, vy: -.1 }, 1), null);
  const s = game.act(g, 0, { t: "putt", vx: 0, vy: -.05 }, 1);
  assert.equal(s.balls[0].n, 1);
  assert.equal(game.turnOf(s), 1);
  assert.equal(s.dur > 0, true);
  const hard = game.act(g, 0, { t: "putt", vx: 0, vy: -5 }, 1);
  assert.ok(Math.abs(Math.hypot(hard.replay.vx, hard.replay.vy) - MAX_PUTT) < 1e-12);
});

test("a straight putt on the first hole drops, and the card takes the score once everyone is in", () => {
  let g = start(1);
  const [cx, cy] = HOLES[0].cup;
  g = game.act(g, 0, at(g, cx, cy, .25), 1);
  assert.equal(g.last.type, "in");
  assert.deepEqual(g.cards[0], [1]);
  assert.equal(g.hole, 1);
  assert.deepEqual([g.balls[0].x, g.balls[0].y], HOLES[1].tee);
});

test("water puts the ball back and adds a stroke", () => {
  const h = HOLES.findIndex(o => o.water), g = start(1);
  g.holes[0] = h; g.balls[0] = { x: HOLES[h].tee[0], y: HOLES[h].tee[1], n: 0, done: false, in: false };
  const [wx, wy, ww, wh] = HOLES[h].water[0];
  const s = game.act(g, 0, at(g, wx + ww / 2, wy + wh / 2, .12), 1);
  assert.equal(s.last.type, "wet");
  assert.equal(s.balls[0].n, 2);
  assert.deepEqual([s.balls[0].x, s.balls[0].y], HOLES[h].tee);
});

test("a ball is picked up at the cap", () => {
  let g = start(1), t = 0;
  for (let k = 0; k < CAP; k++) g = game.act(g, 0, { t: "putt", vx: .004, vy: 0 }, t += 1000);
  assert.equal(g.hole, 1, "next hole");
  assert.deepEqual(g.cards[0], [CAP]);
});

test("the computer waits for the roll to be shown, then plays from its seed", () => {
  let g = start(1, { cpus: 1 });
  g = game.act(g, 0, { t: "putt", vx: 0, vy: -.05 }, 1000);
  assert.equal(game.turnOf(g), -1);
  assert.equal(game.tick(g, 1001), null);
  const s = game.tick(g, 1000 + g.dur + 5000);
  assert.ok(s && s.balls[1].n === 1);
  assert.notEqual(s.seed, g.seed);
  assert.deepEqual(game.tick(g, 1000 + g.dur + 5000), s, "every device agrees");
});

test("a player who leaves is passed over; the lowest total wins", () => {
  const g = start(3), s = game.removePlayer(g, 0, 5);
  assert.equal(game.turnOf(s), 1);
  const done = { ...s, done: true, cards: [[9], [3], [4]] };
  const r = game.result(done);
  assert.deepEqual(r.winners, [1]);
  assert.equal(r.lines.length, 2);
});
