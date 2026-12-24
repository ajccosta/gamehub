import test from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/aldeia/rules.js";
import { demo } from "../src/games/aldeia/demo.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("demo plays games of every size to the end, and both sides win some", () => {
  const won = { village: 0, wolves: 0, null: 0 };
  for (let n = 5; n <= 13; n++) for (let round = 0; round < 20; round++) {
    let g = newGame(players(n), { lunatic: round % 2, wolves: round % 4 }, 0, round * 7919 + n), moves = 0;
    while (!g.done) {
      assert.ok(++moves < 5000, "never ended");
      const m = demo(g);
      assert.ok(m, "demo gave no move in a running game");
      const next = act(g, m.seat, m.action, moves * 1000);
      assert.ok(next, `demo's ${JSON.stringify(m)} in ${g.phase} was refused`);
      g = next;
    }
    won[g.winner]++;
    assert.equal(demo(g), null);
  }
  assert.ok(won.village > 10 && won.wolves > 10, JSON.stringify(won));
});
