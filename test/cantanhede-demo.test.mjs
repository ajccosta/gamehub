import { test } from "node:test";
import assert from "node:assert/strict";
import cantanhede from "../src/games/cantanhede/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays games to the end with every setting", () => {
  for (let round = 0; round < 9; round++) {
    let g = cantanhede.newGame(players(2 + round % 3), { target: 2 + Math.floor(round / 3) }, round * 7919), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 5000, "game never ended");
      const m = cantanhede.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = cantanhede.act(g, m.seat, m.action, steps * 1013) || assert.fail("demo move refused");
    }
    assert.ok(Object.values(g.claimed).filter(s => s === g.winner).length >= g.target, "the winner claimed enough");
    assert.equal(cantanhede.demo(g, Math.random), null);
    assert.equal(cantanhede.result(g).lines.length, g.players.length);
  }
});
