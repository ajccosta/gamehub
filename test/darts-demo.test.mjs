import { test } from "node:test";
import assert from "node:assert/strict";
import darts from "../src/games/darts/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays every variant to the end, with any number of players", () => {
  for (const variant of ["501", "301", "cricket", "clock"]) for (const [n, legs] of [[1, 1], [2, 2], [5, 1], [8, 1]]) {
    let g = darts.newGame(players(n), { variant, legs }, n * 7919 + 1), darted = 0;
    while (!g.done) {
      assert.ok(++darted < 4000, `${variant} with ${n} never ended`);
      const m = darts.demo(g, Math.random), next = darts.act(g, m.seat, m.action, 0);
      assert.ok(next, `demo's ${JSON.stringify(m.action)} was refused`);
      g = JSON.parse(JSON.stringify(next));
    }
    assert.equal(darts.result(g).winners.length, 1);
    assert.equal(darts.demo(g, Math.random), null);
  }
});
