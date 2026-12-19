import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, turnOf, ROUTES } from "../src/games/ribatejo/rules.js";
import { demo } from "../src/games/ribatejo/demo.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A small seeded rand, so a failure replays the same way.
const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

for (const n of [2, 3, 4, 5])
  for (const seed of [1, 2])
    test(`the demo bot plays a ${n}-player game to the end (seed ${seed})`, () => {
      const rand = seeded(seed);
      let g = newGame(players(n), { trains: 30 }, seed * 7919), moves = 0, refusedRun = 0, worstRun = 0;
      for (let step = 0; step < 5000 && !g.done; step++) {
        const d = demo(g, rand);
        assert.ok(d, `no move in ${g.phase}`);
        assert.equal(d.seat, turnOf(g));
        const next = act(g, d.seat, d.action, 0);
        if (next) { g = next; moves++; refusedRun = 0; } else worstRun = Math.max(worstRun, ++refusedRun);
        assert.ok(refusedRun <= 20, `refused ${JSON.stringify(d.action)} ${refusedRun} times in a row`);
      }
      assert.ok(g.done, `not over after ${moves} moves`);
      assert.ok(g.winners.length >= 1);
      assert.ok(g.routes.filter(o => o >= 0).length > 3 * n, "routes got claimed");
      assert.ok(g.end.some(e => e.tickets.some(x => x.ok)), "some ticket was made");
      assert.equal(demo(g, rand), null);
    });
