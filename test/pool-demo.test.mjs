import { test } from "node:test";
import assert from "node:assert/strict";
import pool from "../src/games/pool/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays every variant to the end", () => {
  for (const variant of ["eight", "nine", "snooker"]) for (let round = 0; round < 3; round++) {
    let g = pool.newGame(players(2), { variant }, round * 7919 + 1), shots = 0;
    while (!g.done) {
      assert.ok(++shots < 600, `${variant} never ended`);
      const m = pool.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = pool.act(g, m.seat, m.action, 0);
      assert.ok(next, `demo's ${JSON.stringify(m.action)} was refused`);
      g = next;
    }
    assert.ok(pool.result(g).winners.length === 1);
    assert.equal(pool.demo(g, Math.random), null);
  }
});
