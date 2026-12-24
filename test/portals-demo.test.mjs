import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/portals/index.js";
import { SETS } from "../src/games/portals/chambers.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays every set to the end, with one to four", () => {
  for (const count of [1, 2, 3, 4]) {
    let now = 5000, g = game.newGame(players(count), {}, now), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 1500, "the track never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      now += 1000;
      g = game.act(g, mv.seat, mv.action, now) || g;
    }
    assert.equal(g.cleared.length, SETS[count - 1].length);
    assert.deepEqual(game.result(g).winners, players(count).map((_, i) => i));
    assert.equal(game.demo(g, Math.random), null);
  }
});
