import { test } from "node:test";
import assert from "node:assert/strict";
import soccer from "../src/games/soccer/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end", () => {
  for (let round = 0; round < 3; round++) {
    const start = round * 7919;
    let g = soccer.newGame(players(1 + round * 2), { target: 3, size: 1 + round, skill: round }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 20000, "game never ended");
      const m = soccer.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      g = soccer.act(g, m.seat, m.action, start + steps * 1013) || g;
    }
    assert.ok(g.discs.every(d => d.seat < 0));
    assert.equal(Math.max(...g.score), 3);
    assert.ok(soccer.result(g));
    assert.equal(soccer.demo(g, Math.random), null);
  }
});
