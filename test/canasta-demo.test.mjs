import { test } from "node:test";
import assert from "node:assert/strict";
import canasta from "../src/games/canasta/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays games to the end, partnerships and head to head", () => {
  for (const [n, settings] of [[4, { target: 1500 }], [3, { target: 1500 }], [2, { table: 2, target: 1500 }], [1, { table: 2, target: 1500 }]]) {
    let g = canasta.newGame(players(n), settings, n * 7919), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 20000, "game never ended");
      const m = canasta.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = canasta.act(g, m.seat, m.action, steps * 1013) || assert.fail("demo move refused");
    }
    assert.ok(Math.max(...g.scores) >= g.target);
    assert.equal(canasta.demo(g, Math.random), null);
    assert.ok(canasta.result(g));
  }
});
