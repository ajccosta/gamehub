import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, wordOf } from "../src/games/desenrasca/rules.js";
import { demo } from "../src/games/desenrasca/demo.js";
import { DOODLES } from "../src/games/rabisco/demo.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
function random(seed) {
  return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
}

test("demo plays whole games by actions alone, as the preview has no tick", () => {
  for (const n of [4, 5, 8, 12]) for (const lang of [0, 1]) {
    const rand = random(n * 77 + lang), seen = new Set();
    let g = newGame(players(n), { lang, teams: 4, rounds: 1 }, 5000 + n), now = 5000 + n, moves = 0;
    while (!g.done) {
      assert.ok(++moves < 5000, "never ended");
      const m = demo(g, rand), next = act(g, m.seat, m.action, now += 1000);
      assert.ok(next, `${JSON.stringify(m)} refused in ${g.phase}`);
      if (next.phase === "draw") assert.ok(DOODLES.some(d => d.words[lang] === wordOf(next)));
      if (next.phase === "between") { assert.ok(next.ops.length > 2); seen.add(next.past.word); }
      g = next;
    }
    assert.ok(seen.size > 1);
    assert.ok(g.scores.some(s => s > 0));
    assert.equal(demo(g, rand), null);
  }
});
