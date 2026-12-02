import { test } from "node:test";
import assert from "node:assert/strict";
import agricouve from "../src/games/agricouve/index.js";
import { ROUNDS } from "../src/games/agricouve/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

for (const n of [1, 3]) test(`the demo player finishes a ${n}-player game`, () => {
  let g = agricouve.newGame(players(n), {}), refused = 0, moves = 0;
  while (!agricouve.result(g)) {
    const d = agricouve.demo(g, Math.random);
    assert.ok(d, "demo gave no move mid-game");
    const next = agricouve.act(g, d.seat, d.action, Date.now());
    if (next) { g = next; refused = 0; } else assert.ok(++refused <= 20, `stuck: ${JSON.stringify(d.action)}`);
    assert.ok(++moves < 20000, "game never ended");
  }
  assert.equal(g.round, ROUNDS);
  assert.equal(agricouve.demo(g, Math.random), null);
  const farms = g.players.flatMap(p => p.farm);
  assert.ok(farms.some(c => c.t === "field"), "no field plowed");
});
