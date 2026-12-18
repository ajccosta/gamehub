import { test } from "node:test";
import assert from "node:assert/strict";
import hockey from "../src/games/airhockey/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end", () => {
  for (let round = 0; round < 4; round++) {
    const start = round * 7919;
    let g = hockey.newGame(players(1 + round % 2), { target: 5, skill: round % 3 }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 5000, "game never ended");
      const m = hockey.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = hockey.act(g, m.seat, m.action, start + steps * 1013) || g;
    }
    assert.deepEqual(g.robot, [true, true]);
    assert.equal(Math.max(...g.score), 5);
    assert.ok(hockey.result(g));
    assert.equal(hockey.demo(g, Math.random), null);
  }
});
