import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/minigolf/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a round to the end", () => {
  for (let round = 0; round < 3; round++) {
    let now = round * 7919, g = game.newGame(players(round + 1), { holes: round ? 9 : 3, cpus: round, skill: round }, now), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 2000, "round never ended");
      const m = game.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running round");
      now += 1000;
      const s = game.act(g, m.seat, m.action, now);
      if (s) { g = s; now += g.dur; }
    }
    const r = game.result(g);
    assert.ok(r && r.lines.length === round * 2 + 1);
    assert.equal(game.demo(g, Math.random), null);
    g.cards.forEach(c => assert.equal(c.length, g.holes.length));
  }
});
