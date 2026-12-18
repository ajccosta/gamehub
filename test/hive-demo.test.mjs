import { test } from "node:test";
import assert from "node:assert/strict";
import hive from "../src/games/hive/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

// Hive has no limit on a game's length, and two automatic players can circle each other's queens for
// ever, so most games (not all) must end.
test("demo plays games to the end", () => {
  let ended = 0;
  for (const settings of [{}, { mosquito: 1, ladybug: 1 }]) for (let round = 0; round < 10; round++) {
    let g = hive.newGame(players(2), settings, round * 7919), steps = 0;
    while (!g.done && steps++ < 300) {
      const m = hive.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = hive.act(g, m.seat, m.action, steps);
      assert.ok(next, "demo move refused: " + JSON.stringify(m.action));
      g = next;
    }
    if (!g.done) continue;
    ended++;
    const res = hive.result(g);
    assert.ok(res);
    if (g.winner >= 0) assert.equal(hive.score(g, 1 - g.winner), "queen 6/6");
    assert.equal(hive.demo(g, Math.random), null);
  }
  assert.ok(ended >= 15, `only ${ended} of 20 games ended`);
});
