import { test } from "node:test";
import assert from "node:assert/strict";
import azulem from "../src/games/azulem/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays 2, 3 and 4 players to the end", () => {
  for (const n of [2, 3, 4]) for (let round = 0; round < 3; round++) {
    let g = azulem.newGame(players(n), {}, round * 7919 + n), moves = 0;
    while (!g.done) {
      assert.ok(++moves < 500, `${n} players never ended`);
      const m = azulem.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = azulem.act(g, m.seat, m.action, 0);
      assert.ok(next, `demo's ${JSON.stringify(m.action)} was refused`);
      g = next;
    }
    const r = azulem.result(g);
    assert.ok(r.winners.length >= 1);
    assert.equal(r.lines.length, n);
    assert.equal(azulem.demo(g, Math.random), null);
  }
});
