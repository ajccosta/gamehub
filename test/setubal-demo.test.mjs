import { test } from "node:test";
import assert from "node:assert/strict";
import setubal from "../src/games/setubal/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays games to the end for every number of players", () => {
  for (let n = 2; n <= 8; n++) {
    let g = setubal.newGame(players(n), { target: [100, 150, 200, 300][n % 4] }, n * 7919), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 5000, "game never ended");
      const m = setubal.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = setubal.act(g, m.seat, m.action, steps * 1013) || assert.fail("demo move refused");
    }
    const top = Math.max(...g.totals);
    assert.ok(top >= g.target);
    assert.deepEqual(g.winners, [g.totals.indexOf(top)]);
    assert.equal(setubal.demo(g, Math.random), null);
    assert.equal(setubal.result(g).lines.length, n);
  }
});
