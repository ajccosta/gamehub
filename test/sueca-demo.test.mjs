import { test } from "node:test";
import assert from "node:assert/strict";
import sueca from "../src/games/sueca/index.js";
import { TOTAL } from "../src/games/sueca/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays matches to the end", () => {
  for (let round = 0; round < 10; round++) {
    let g = sueca.newGame(players(1 + round % 4), { target: [1, 2, 4, 6][round % 4] }, round * 7919), refused = 0, steps = 0;
    while (!g.done) {
      assert.ok(++steps < 10000, "game never ended");
      const m = sueca.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = sueca.act(g, m.seat, m.action, steps * 1013);
      if (next) {
        if (next.last.handOver) assert.equal(next.lastHand.points[0] + next.lastHand.points[1], TOTAL);
        g = next; refused = 0;
      } else assert.ok(++refused <= 20, "stuck: 20 refusals in a row");
    }
    const res = sueca.result(g);
    assert.deepEqual(res.winners, [g.winner, g.winner + 2]);
    assert.ok(g.games[g.winner] >= g.target);
    assert.equal(sueca.demo(g, Math.random), null);
  }
});
