import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, offCount, HOME, PIECES } from "../src/games/ur/rules.js";
import { ai } from "../src/games/ur/ai.js";
import { demo } from "../src/games/ur/demo.js";
import { search } from "../src/ai/search.js";
import { reviewMove } from "../src/ai/review.js";
import { searchLevel, LEVELS } from "../src/ai/levels.js";

const players = () => [{ name: "A", color: "#000" }, { name: "B", color: "#fff" }];
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
let clock = 1;
const now = () => (clock = clock * 48271 % 2147483647);
const same = (p, q) => JSON.stringify([Array.from(p.p), p.turn, p.roll, p.done, p.winner]) === JSON.stringify([Array.from(q.p), q.turn, q.roll, q.done, q.winner]);

test("the search copy of the rules plays like rules.js, and a roll is one of the chances it offers", () => {
  for (let round = 0; round < 20; round++) {
    let g = newGame(players(), {}, now());
    for (let step = 0; !g.done; step++) {
      assert.ok(step < 2000, "game never ended");
      const p = ai.encode(g), list = ai.moves(p);
      assert.ok(list.length, "no moves in a running game");
      const m = list[Math.floor(rand() * list.length)], a = ai.action(m, p), next = act(g, g.turn, a, now());
      assert.ok(next, `refused ${JSON.stringify(a)} (${ai.describe(m, p)})`);
      assert.equal(ai.moveOf(a, p), m);
      const mine = ai.play(p, m), theirs = ai.encode(next);
      if (a.type === "roll") {
        const rolls = ai.chance(mine);
        assert.ok(Math.abs(rolls.reduce((s, [pr]) => s + pr, 0) - 1) < 1e-9);
        assert.ok(rolls.some(([, q]) => same(q, theirs)), `roll ${next.last.roll} not offered`);
      } else {
        assert.ok(same(mine, theirs), ai.describe(m, p));
        assert.deepEqual(ai.hash(mine), ai.hash(theirs));
      }
      g = next;
    }
  }
});

test("the computer plays whole games with legal moves at every level", () => {
  for (const level of LEVELS.slice(0, 2)) {
    const o = { ...searchLevel(ai, level.id), ...budget(1000) };
    let g = newGame(players(), {}, now()), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 2000, "game never ended");
      const p = ai.encode(g), r = search(ai, p, o), next = act(g, g.turn, ai.action(r.move, p), now());
      assert.ok(next, `${level.id}: refused ${ai.describe(r.move, p)}`);
      g = next;
    }
    assert.ok(g.winner >= 0);
  }
});

test("it takes a piece rather than run another", () => {
  // Seat 0 rolled 1: its piece on 6 can take the enemy on 7, or the one on 1 can step to 2.
  const g = newGame(players(), {}, 0);
  g.pieces = [[6, 1, HOME, HOME, HOME, HOME, HOME], [7, HOME, HOME, HOME, HOME, HOME, HOME]];
  g.turn = 0; g.roll = 1;
  const p = ai.encode(g);
  assert.equal(ai.describe(search(ai, p, budget(5000)).move, p), "6 to 7, taking");
});

test("at full strength the computer beats the demo player", () => {
  let wins = 0, played = 0;
  for (let k = 0; k < 6; k++) {
    let g = newGame(players(), {}, now());
    while (!g.done) {
      let next;
      if (g.turn === k % 2) { const p = ai.encode(g); next = act(g, g.turn, ai.action(search(ai, p, budget(4000)).move, p), now()); }
      else next = act(g, g.turn, demo(g, rand).action, now());
      assert.ok(next);
      g = next;
    }
    played++;
    if (g.winner === k % 2) wins++;
  }
  assert.ok(wins * 2 > played, `won ${wins} of ${played}`);
});

test("review rates moves, not rolls", () => {
  let g = newGame(players(), {}, now());
  const start = g, steps = [];
  while (!g.done) {
    const d = demo(g, rand), next = act(g, d.seat, d.action, now());
    steps.push({ seat: d.seat, action: d.action, state: next });
    g = next;
  }
  let rated = 0;
  for (let k = 0; k < steps.length; k += 5) {
    if (steps[k].action.type !== "move") continue;
    const e = reviewMove(ai, { start, steps }, k, budget(1000));
    if (!e) continue;
    rated++;
    assert.ok(e.loss >= 0 && e.playedName && e.bestName);
  }
  assert.ok(rated > 5, `rated ${rated}`);
  assert.equal(offCount(g, g.winner), PIECES);
});
