// The home screen's preview of Corroios plays whole games to their end by itself.
import test from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/corroios/index.js";

const start = 1766500000000;
const players = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: "#123456" }));

for (const n of [1, 2, 3]) test(`the demo finishes a game for ${n}`, () => {
  let g = game.newGame(players(n), { wins: 0 }, start), steps = 0;
  while (!g.done && steps < 3000) {
    const mv = game.demo(g, Math.random);
    g = game.act(g, mv.seat, mv.action, start + ++steps * 1000) || g;
  }
  assert.ok(g.done, `not over after ${steps} steps`);
  assert.ok(g.robot.every(Boolean));
  assert.ok(game.result(g));
  assert.equal(game.demo(g), null);
});
