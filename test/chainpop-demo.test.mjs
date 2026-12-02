import { test } from "node:test";
import assert from "node:assert/strict";
import chainpop from "../src/games/chainpop/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

for (const n of [2, 4]) test(`demo plays a ${n}-player game to a winner`, () => {
  for (let round = 0; round < 5; round++) {
    let g = chainpop.newGame(players(n), {}, 0), refused = 0, steps = 0;
    while (g.winner === -1) {
      assert.ok(++steps < 5000, "game never ended");
      const m = chainpop.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = chainpop.act(g, m.seat, m.action, steps * 1000);
      if (next) { g = next; refused = 0; } else assert.ok(++refused <= 20, "stuck: 20 refusals in a row");
    }
    assert.ok(g.winner >= 0, "a winner");
    assert.equal(chainpop.demo(g, Math.random), null);
  }
});
