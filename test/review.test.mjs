// The review of finished games: every game with a computer player to search for it names, rates and suggests
// moves, pool's freely aimed shots included.
import test from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { reviewMove, topMoves, classify } from "../src/ai/review.js";
import { act, newGame, tick, VARIANTS } from "../src/games/pool/rules.js";
import { ai, shots } from "../src/games/pool/ai.js";

const BUDGET = budget(250);
const start = (variant, n = 2) => newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#" + i })), { variant }, 12345);
// A frame's first shots, none of them on the computer's list: each aimed a little off one that is.
function played(variant, count) {
  let g = start(variant);
  const history = { start: g, steps: [] };
  while (history.steps.length < count && !g.done) {
    const seat = g.turn, a = { ...shots(g)[0] };
    a.dy += .003; a.power = Math.min(1, a.power + .013);
    g = act(g, seat, a, 1000);
    history.steps.push({ seat, action: a, state: g });
  }
  return history;
}

for (const variant of Object.keys(VARIANTS)) test(`${variant}: every shot played is rated and named`, () => {
  const h = played(variant, 3);
  h.steps.forEach((s, k) => {
    const e = reviewMove(ai, h, k, BUDGET);
    if (k === 0 && variant !== "snooker") return assert.equal(e, null, "the break is luck");
    assert.ok(e, `shot ${k} has a rating`);
    assert.equal(e.seat, s.seat);
    assert.ok(Number.isInteger(e.played) && Number.isInteger(e.best), "moves are numbers, which a shared game keeps");
    assert.ok(e.loss >= 0 && e.loss <= 1 && classify(e));
    for (const name of [e.playedName, e.bestName]) assert.match(name, /\d%/);
  });
});

test("the computer's picks are shots that play, with names", () => {
  for (const variant of Object.keys(VARIANTS)) {
    const g = played(variant, 1).steps[0].state, pos = ai.encode(g), top = topMoves(ai, pos, { ...BUDGET, n: 3 });
    assert.ok(top.length > 0);
    for (const { move } of top) {
      const a = ai.action(move, pos), fresh = ai.encode(g);
      assert.ok(act(g, g.turn, a, 0));
      // As the review names it: from the action alone.
      assert.match(ai.describe(ai.moveOf(a, fresh), fresh), /\d%/);
      assert.equal(ai.describe(ai.moveOf(a, fresh), fresh), ai.describe(move, pos));
    }
  }
});

test("a shot is named by the ball and where it goes", () => {
  const g = { ...start("nine"), shots: 3, inHand: null, balls: [{ id: 0, x: 60, y: 60 }, { id: 1, x: 30, y: 30 }, { id: 9, x: 200, y: 100 }] };
  const name = a => { const p = ai.encode(g); return ai.describe(ai.moveOf({ t: "shot", power: .5, spin: 0, side: 0, ...a }, p), p); };
  assert.equal(name({ dx: -1, dy: -1 }), "the 1 into a corner pocket, 50%");
  assert.equal(name({ dx: -1, dy: -1, spin: -.7 }), "the 1 into a corner pocket, 50%, backspin");
  assert.match(name({ dx: 1, dy: 0, power: .2 }), /^off the cushion/);
  assert.match(name({ dx: 140, dy: 40, power: .3 }), /^a hit on the 9/);
});

test("giving up and the clock running out have no rating", () => {
  const g = start("eight"), late = tick(g, g.until + 5000);
  const h = { start: g, steps: [{ seat: -1, action: null, state: late }, { seat: 0, action: { t: "concede" }, state: act(late, 0, { t: "concede" }, 0) }] };
  assert.equal(reviewMove(ai, h, 0, BUDGET), null);
  assert.equal(reviewMove(ai, h, 1, BUDGET), null);
});

test("a player whose ball is in the open isn't told to hit one behind another", () => {
  const g = { ...start("eight"), shots: 5, inHand: null, groups: ["solids", "stripes"], turn: 1, balls: [{ id: 0, x: 60, y: 60 }, { id: 8, x: 80, y: 60 }, { id: 10, x: 100, y: 60 }, { id: 11, x: 120, y: 90 }, { id: 1, x: 200, y: 20 }] };
  const p = ai.encode(g);
  for (const m of ai.moves(p)) assert.doesNotMatch(ai.describe(m, p), /a hit on the 8/);
});

test("a team game's shots are rated and named too, pockets called and all", () => {
  let g = { ...newGame(Array.from({ length: 3 }, (_, i) => ({ name: "P" + i, color: "#" + i })), { variant: "eight", call: "all" }, 12345) };
  const h = { start: g, steps: [] };
  while (h.steps.length < 4 && !g.done) {
    const seat = g.turn, action = shots(g)[0];
    g = act(g, seat, action, 1000);
    h.steps.push({ seat, action, state: g });
  }
  h.steps.forEach((s, k) => {
    if (!k) return;
    const e = reviewMove(ai, h, k, BUDGET);
    assert.equal(e.seat, s.seat);
    assert.match(e.playedName, /\d%/); assert.match(e.bestName, /\d%/);
  });
});
