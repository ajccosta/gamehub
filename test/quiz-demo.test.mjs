import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/quiz/rules.js";
import { demo } from "../src/games/quiz/demo.js";
import { TYPES } from "../src/games/quiz/types.js";

function random(seed) {
  return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
}

test("demo plays whole games by actions alone, as the preview has no tick", () => {
  const types = new Set();
  for (const n of [2, 3, 6, 12]) for (const questions of [5, 30]) {
    const rand = random(n * 77 + questions);
    let now = 1e12 + n * 1e8, g = newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" })), { questions, secs: 45 }, now), moves = 0;
    while (!g.done) {
      assert.ok(++moves < questions * (2 * n + 1) + 1, "never ended");
      const m = demo(g, rand), next = m && act(g, m.seat, m.action, now += 200);
      assert.ok(next, `${JSON.stringify(m)} refused in ${g.phase}`);
      g = next;
      types.add(g.type);
    }
    assert.ok(Math.max(...g.scores) > 0);
    assert.equal(demo(g, rand), null);
  }
  assert.equal(types.size, TYPES.filter(x => x.items.length).length);
});
