import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/espinho/index.js";
import { TARGETS } from "../src/games/espinho/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a match to the end, alone and between two, with and without bone-breakers", () => {
  for (let round = 0; round < 6; round++) {
    const start = 1000 + round * 7919, target = TARGETS[round % TARGETS.length];
    let g = game.newGame(players(1 + round % 2), { target, traps: +(round < 3) }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 2000, "match never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running match");
      g = game.act(g, mv.seat, mv.action, start + steps * 1000) || g;
    }
    assert.ok(g.robot.every(Boolean));
    assert.equal(Math.max(...g.score), target);
    assert.equal(g.score[g.winner], target);
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
