import { test } from "node:test";
import assert from "node:assert/strict";
import game from "../src/games/mortagua/index.js";
import { MAPS } from "../src/games/mortagua/maps.js";
import { FRAGS, MODE_KEYS } from "../src/games/mortagua/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays a game to the end on every arena, together and against each other", () => {
  for (const [round, [m, mode]] of MAPS.flatMap(m => [[m, "coop"], [m, "versus"]]).entries()) {
    const start = round * 7919, n = mode === "versus" ? 2 + round % 3 : 1 + round % 3;
    let g = game.newGame(players(n), { map: MAPS.indexOf(m), mode: MODE_KEYS.indexOf(mode), frags: FRAGS[round % FRAGS.length] }, start), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 3000, "game never ended");
      const mv = game.demo(g, Math.random);
      assert.ok(mv, "demo gave no move in a running game");
      g = game.act(g, mv.seat, mv.action, start + steps * 1000) || g;
    }
    assert.ok(g.robot.every(Boolean));
    if (mode === "coop") assert.ok(g.wave.n >= 1 && g.kills > 0);
    else assert.ok(g.p.some(p => p.frags >= g.frags), "someone reached the frag target");
    assert.ok(game.result(g));
    assert.equal(game.demo(g, Math.random), null);
  }
});
