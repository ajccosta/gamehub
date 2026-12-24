import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/games/tabletennis/rules.js";
import { demo } from "../src/games/tabletennis/demo.js";

test("the demo plays whole matches at every level, with real rallies", () => {
  for (const { id } of R.LEVELS) {
    let now = 5e5, g = R.newGame([{ name: "A", ai: { level: id } }, { name: "B", ai: { level: id } }], { target: 11 }, now), most = 0, hits = 0;
    for (let i = 0; i < 20000 && !g.done; i++) {
      const d = demo(g);
      now += 100;
      g = R.act(g, d.seat, d.action, now) || g;
      most = Math.max(most, g.rally);
      hits += g.ev.filter(e => e.k === "hit" && e.at > now - 100).length;
    }
    assert.ok(g.done, `${id} ${g.score}`);
    assert.ok(most >= 5, `${id}: longest rally ${most}`);
  }
});

test("alone, the demo hands the human side to the computer first", () => {
  const g = R.newGame([{ name: "A" }], {}, 1000);
  assert.deepEqual(demo(g), { seat: 0, action: { t: "robot" } });
});
