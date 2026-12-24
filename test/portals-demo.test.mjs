import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/portals/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays every test track to the end, alone and with two", () => {
  for (const count of [1, 2]) for (const chambers of [3, 5, 8]) {
    let now = 5000, g = game.newGame(players(count), { chambers }, now), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 400, "the track never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      now += 1000;
      g = game.act(g, mv.seat, mv.action, now) || g;
    }
    assert.equal(g.chamber, chambers);
    assert.deepEqual(game.result(g).winners, count === 1 ? [0] : [0, 1]);
    assert.equal(game.demo(g, Math.random), null);
  }
});
