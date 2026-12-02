import { test } from "node:test";
import assert from "node:assert/strict";
import lissabonne from "../src/games/lissabonne/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A small seeded generator so a failure can be replayed.
const seeded = seed => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

for (const [n, length] of [[2, 72], [5, 40]]) {
  test(`demo plays a ${n}-player game (${length} tiles) to the end`, () => {
    const rand = seeded(n * 7 + 1);
    let g = lissabonne.newGame(players(n), { length }), refused = 0, moves = 0, followers = 0;
    while (!lissabonne.result(g)) {
      const d = lissabonne.demo(g, rand);
      assert.ok(d, "demo gave no move in an unfinished game");
      const next = lissabonne.act(g, d.seat, d.action, Date.now());
      if (!next) { refused++; assert.ok(refused <= 20, "too many refusals in a row"); continue; }
      if (d.action.type === "follow" && d.action.f !== -1) followers++;
      refused = 0; g = next;
      assert.ok(++moves < 1000, "game never ends");
    }
    assert.equal(lissabonne.demo(g, rand), null);
    assert.ok(Object.keys(g.board).length > length / 2, "most tiles were laid");
    assert.ok(followers > 0, "some followers were put down");
  });
}
