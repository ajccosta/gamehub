import { test } from "node:test";
import assert from "node:assert/strict";
import settlers from "../src/games/settlers/index.js";
import { count } from "../src/games/settlers/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A small seeded rand, so a failure replays the same way.
const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

for (const n of [3, 4])
  for (const seed of [1, 2, 3])
    test(`the demo bot plays a ${n}-player game to the end (seed ${seed})`, () => {
      const rand = seeded(seed);
      let g = settlers.newGame(players(n), { target: 10 }), moves = 0, refusedRun = 0, worstRun = 0;
      for (let step = 0; step < 20000 && g.winner === -1; step++) {
        const d = settlers.demo(g, rand);
        assert.ok(d, `no move in ${g.phase}`);
        const next = settlers.act(g, d.seat, d.action, Date.now());
        if (next) { g = next; moves++; refusedRun = 0; } else worstRun = Math.max(worstRun, ++refusedRun);
      }
      assert.notEqual(g.phase, "setup");
      assert.ok(worstRun <= 20, `refused ${worstRun} in a row`);
      const built = g.players.map((_, i) => count(g, i, "settlement") + count(g, i, "city") + count(g, i, "road"));
      assert.ok(built.reduce((a, b) => a + b) > 4 * n, "things got built");
      assert.notEqual(g.winner, -1, `no winner after ${moves} moves`);
      assert.equal(settlers.demo(g, rand), null);
    });
