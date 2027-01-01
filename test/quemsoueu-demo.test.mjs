import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/quemsoueu/rules.js";
import { demo } from "../src/games/quemsoueu/demo.js";

test("demo plays whole games by actions alone, as the preview has no tick", () => {
  for (let n = 2; n <= 12; n++) {
    const g = newGame(Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" })), {}, n);
    const m = demo(g, Math.random), over = act(g, m.seat, m.action, n);
    assert.ok(over.done && over.won.length === 1);
    assert.equal(demo(over, Math.random), null);
  }
});
