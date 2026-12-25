import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/cabeceiras/index.js";
import { PITCHES } from "../src/games/cabeceiras/pitches.js";
import { MODES, LENGTHS, RATES } from "../src/games/cabeceiras/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end on every pitch, matches and championships, alone and against each other", () => {
  for (const [round, [pitch, mode]] of PITCHES.flatMap((_, p) => MODES.map((_, m) => [p, m])).entries()) {
    const start = round * 7919, n = 1 + round % 2;
    let g = game.newGame(players(n), { pitch, mode, len: round % LENGTHS.length, powers: round % RATES.length }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 8000, "game never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      g = game.act(g, mv.seat, mv.action, start + steps * 1000) || g;
    }
    assert.ok(g.robot.every(Boolean));
    assert.ok(g.winners.length);
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
