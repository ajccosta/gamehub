import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/minhocas/index.js";
import { THEMES } from "../src/games/minhocas/themes.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end on every landscape", () => {
  for (const land of THEMES.keys()) {
    const start = 1 + land * 7919;
    let g = game.newGame(players(2 + land % 3), { worms: 1 + land % 2, health: 50, land }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 600, "game never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      const next = game.act(g, mv.seat, mv.action, start + steps * 1000);
      assert.ok(next, "demo's move was refused: " + JSON.stringify(mv.action));
      g = next;
    }
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
