import { test } from "node:test";
import assert from "node:assert/strict";
import cinfaes from "../src/games/cinfaes/index.js";
import { boxesOf } from "../src/games/cinfaes/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays games to the end with every setting", () => {
  for (let round = 0; round < 12; round++) {
    let g = cinfaes.newGame(players(1 + round % 6), { joker: round % 2, boxes: round % 4 > 1 ? 1 : 0 }, round * 7919), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 1000, "game never ended");
      const m = cinfaes.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = cinfaes.act(g, m.seat, m.action, steps * 1013) || assert.fail("demo move refused");
    }
    assert.ok(g.sheets.every(s => Object.keys(s).length === boxesOf(g).length), "every box is filled");
    assert.equal(cinfaes.demo(g, Math.random), null);
    assert.equal(cinfaes.result(g).lines.length, g.players.length);
  }
});
