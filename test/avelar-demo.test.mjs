import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/avelar/rules.js";
import { demo } from "../src/games/avelar/demo.js";
import { ai } from "../src/games/avelar/ai.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const ALL = { percival: 1, morgana: 1, mordred: 1, oberon: 1, lancelot: 1, lunatic: 1, brute: 1, trickster: 1, lady: 1 };

test("demo plays games of every size to the end, and both sides win some", () => {
  const won = { good: 0, evil: 0 };
  for (let n = 5; n <= 10; n++) for (let round = 0; round < 20; round++) {
    let g = newGame(players(n), round % 2 ? ALL : { percival: 1, morgana: 1, lady: 1 }, round * 7919 + n), moves = 0;
    while (!g.done) {
      assert.ok(++moves < 500, "never ended");
      const m = demo(g);
      assert.ok(m, "demo gave no move in a running game");
      const next = act(g, m.seat, m.action);
      assert.ok(next, `demo's ${JSON.stringify(m.action)} in ${g.phase} was refused`);
      g = next;
    }
    won[g.winner]++;
    assert.equal(demo(g), null);
  }
  assert.ok(won.good > 10 && won.evil > 10, JSON.stringify(won));
});

test("the computer's hook plays the seat on turn and answers votes", () => {
  const g = newGame(players(6), {}, 5), p = ai.encode(g);
  assert.deepEqual(ai.moves(p), [0]);
  const after = ai.play(p, 0).g;
  assert.equal(after.phase, "vote");
  assert.deepEqual(ai.moves(ai.encode(after)), []);
  assert.equal(ai.respond(after, 0).t, "vote");
  assert.equal(ai.respond(g, 1), null);
});
