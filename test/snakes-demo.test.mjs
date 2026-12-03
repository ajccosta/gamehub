import { test } from "node:test";
import assert from "node:assert/strict";
import { SIZES } from "../src/games/snakes/rules.js";
import snakes from "../src/games/snakes/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays games to the end with every setting", () => {
  for (let round = 0; round < 12; round++) {
    const st = { size: SIZES[round % 3], dice: 1 + round % 2, tokens: 1 + round % 3, bump: round % 3 ? 1 : 0, exact: round % 2 };
    let g = snakes.newGame(players(2 + round % 5), st, round * 7919), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 20000, "game never ended");
      const m = snakes.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = snakes.act(g, m.seat, m.action, steps * 1013) || assert.fail("demo move refused");
    }
    assert.ok(g.tokens[g.winner].every(x => x === g.size * g.size), "the winner got every counter home");
    assert.equal(snakes.demo(g, Math.random), null);
  }
});
