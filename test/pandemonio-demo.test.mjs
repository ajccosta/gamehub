import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/pandemonio/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays every team size and difficulty to the end", () => {
  for (let n = 1; n <= 4; n++) for (const level of ["intro", "normal", "heroic"]) {
    let g = game.newGame(players(n), { level }, n * 7919 + level.length), moves = 0;
    while (!g.done) {
      assert.ok(++moves < 2000, `${n} players, ${level}: never ended`);
      const m = game.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = game.act(g, m.seat, m.action, 0);
      assert.ok(next, `demo's ${JSON.stringify(m.action)} was refused`);
      g = next;
    }
    const res = game.result(g);
    assert.deepEqual(res.winners, g.won ? [...Array(n).keys()] : []);
    assert.ok(res.title);
    assert.equal(game.demo(g, Math.random), null);
  }
});
