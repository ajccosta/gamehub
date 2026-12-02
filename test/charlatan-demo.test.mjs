import { test } from "node:test";
import assert from "node:assert/strict";
import charlatan from "../src/games/charlatan/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const defaults = Object.fromEntries(charlatan.settings.map(s => [s.key, s.def]));

for (const n of [2, 4]) test(`demo plays a ${n}-player game to the end`, () => {
  for (let round = 0; round < 5; round++) {
    let g = charlatan.newGame(players(n), defaults), refused = 0, steps = 0, built = 0;
    while (!g.done) {
      assert.ok(++steps < 5000, "game never ended");
      const m = charlatan.demo(g, Math.random);
      assert.ok(m, "demo gave no move in a running game");
      const next = charlatan.act(g, m.seat, m.action, steps * 1000);
      if (next) { if (m.action.type === "build") built++; g = next; refused = 0; }
      else assert.ok(++refused <= 20, "stuck: 20 refusals in a row");
    }
    assert.ok(charlatan.result(g), "a result");
    assert.ok(built >= n * 5, `only ${built} pieces built`);
    assert.equal(charlatan.demo(g, Math.random), null);
  }
});
