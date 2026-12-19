import { test } from "node:test";
import assert from "node:assert/strict";
import { buttonSoccer as game } from "../src/games/soccer/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end", () => {
  for (let round = 0; round < 3; round++) {
    let now = round * 7919, g = game.newGame(players(round), { target: 3, size: 1 + 2 * round, skill: round }, now), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 3000, "game never ended");
      const m = game.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      now += 1000;
      const s = game.act(g, m.seat, m.action, now);
      if (s) { g = s; now += g.dur; }
    }
    assert.equal(Math.max(...g.score), 3);
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
