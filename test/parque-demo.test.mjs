import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/parque/index.js";
import { LOTS } from "../src/games/parque/lots.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000000" }));

test("demo parks cars to the end in every car park, for any number of players", () => {
  for (let round = 0; round < 6; round++) {
    const start = 1000 + round * 7919;
    let g = game.newGame(players(1 + round), { lot: round % (LOTS.length + 1), secs: 60 }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 200, "game never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      g = game.act(g, mv.seat, mv.action, start + steps * 1000);
      assert.ok(g, "the preview's move was refused");
    }
    assert.ok(g.robot.every(Boolean));
    assert.ok(g.p.every(p => p.n > 2), "someone parked next to nothing: " + g.p.map(p => p.n));
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
