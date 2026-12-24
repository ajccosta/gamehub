import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/penacova/index.js";
import { COURTS } from "../src/games/penacova/courts.js";
import { POINTS } from "../src/games/penacova/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a match and a cup to the end on every court", () => {
  for (const [round, [court, mode]] of COURTS.flatMap((_, i) => [[i, 0], [i, 1]]).entries()) {
    const start = 1000 + round * 7919, n = mode ? 1 : 1 + round % 2, points = POINTS[round % POINTS.length];
    let g = game.newGame(players(n), { court, mode, points }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 3000, "game never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      g = game.act(g, mv.seat, mv.action, start + steps * 1000) || g;
    }
    assert.ok(g.robot.every(Boolean));
    assert.equal(g.court, COURTS[court].id);
    assert.equal(Math.max(...g.score), points);
    assert.ok(g.longest > 1, "somebody hit the shuttle back");
    assert.ok(game.result(g) && game.status(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
