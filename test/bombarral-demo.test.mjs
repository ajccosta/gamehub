import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/bombarral/index.js";
import { MAPS } from "../src/games/bombarral/maps.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a match to the end in every arena, for any number of players", () => {
  for (let round = 0; round < 6; round++) {
    const start = round * 7919;
    let g = game.newGame(players(1 + round), { map: round % MAPS.length, rounds: 1 + round % 2, secs: 60 }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 2000, "match never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      g = game.act(g, mv.seat, mv.action, start + steps * 1000) || g;
    }
    assert.ok(g.robot.every(Boolean));
    assert.equal(g.wins[g.winner], g.rounds);
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
