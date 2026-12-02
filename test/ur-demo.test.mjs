import { test } from "node:test";
import assert from "node:assert/strict";
import ur from "../src/games/ur/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end", () => {
  for (let round = 0; round < 10; round++) {
    let g = ur.newGame(players(2), {}, round * 7919), refused = 0, steps = 0;
    while (!g.done) {
      assert.ok(++steps < 5000, "game never ended");
      const m = ur.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = ur.act(g, m.seat, m.action, steps * 1013);
      if (next) { g = next; refused = 0; }
      else assert.ok(++refused <= 20, "stuck: 20 refusals in a row");
    }
    const res = ur.result(g);
    assert.deepEqual(res.winners, [g.winner]);
    assert.ok(g.pieces[g.winner].every(p => p === 15), "the winner bore off all seven");
    assert.equal(ur.demo(g, Math.random), null);
  }
});
