import { test } from "node:test";
import assert from "node:assert/strict";
import cascais from "../src/games/cascais/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

for (const n of [1, 4]) test(`the demo player finishes a ${n}-player game`, () => {
  let g = cascais.newGame(players(n), {}), refused = 0, moves = 0;
  while (!g.done) {
    const d = cascais.demo(g, Math.random);
    assert.ok(d, "demo gave no move mid-game");
    const next = cascais.act(g, d.seat, d.action, Date.now());
    if (next) { g = next; refused = 0; } else assert.ok(++refused <= 20, `stuck: ${JSON.stringify(d.action)}`);
    assert.ok(++moves < 5000, "game never ended");
  }
  assert.equal(cascais.demo(g, Math.random), null);
  assert.ok(g.players.every(p => Object.keys(p.board).length === 3 + g.turnsEach));
  assert.ok(g.players.some(p => Object.values(p.board).some(c => c.w)), "no wildlife placed");
});
