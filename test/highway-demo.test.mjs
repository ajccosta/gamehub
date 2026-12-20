import { test } from "node:test";
import assert from "node:assert/strict";
import highway from "../src/games/highway/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a race to the end", () => {
  for (let n = 1; n <= highway.maxPlayers; n++) {
    let g = highway.newGame(players(n), {}, n * 7919), steps = 0;
    while (!highway.result(g)) {
      assert.ok(++steps < 10, "race never ended");
      const m = highway.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running race");
      g = highway.act(g, m.seat, m.action, steps) || g;
    }
    assert.equal(highway.result(g).winners.length, 1);
    assert.equal(highway.demo(g, Math.random), null);
  }
});
