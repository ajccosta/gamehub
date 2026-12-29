import { test } from "node:test";
import assert from "node:assert/strict";
import { cpu } from "./steady.mjs";
import { newGame, act } from "../src/games/avelar/rules.js";
import { demo } from "../src/games/avelar/demo.js";
import { ai } from "../src/games/avelar/ai.js";
import { determinize, rate } from "../src/games/avelar/plan.js";
import { worlds } from "../src/games/avelar/brain.js";
import { knowledge } from "../src/games/avelar/roles.js";
import { reviewMove } from "../src/ai/review.js";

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

test("a seat's guess at the hidden characters keeps what it knows and nothing it doesn't", () => {
  let g = newGame(players(7), { percival: 1, morgana: 1, lady: 1 }, 99);
  while (g.phase !== "vote") g = act(g, demo(g).seat, demo(g).action);
  g = act(g, 0, { t: "vote", yes: true });
  g = act(g, 3, { t: "vote", yes: false });
  let seed = 1;
  const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let me = 0; me < 7; me++) for (let k = 0; k < 10; k++) {
    const d = determinize(g, me, rand, worlds(g, me));
    assert.equal(d.roles[me], g.roles[me]);
    assert.deepEqual([...d.roles].sort(), [...g.roles].sort());
    assert.deepEqual(knowledge(d, me), knowledge(g, me));
    assert.deepEqual(Object.keys(d.votes).map(Number), me === 0 || me === 3 ? [me] : [], "other seats' votes stay hidden");
  }
});

test("every level plays legal moves, and the review rates them", () => {
  let g = newGame(players(5), { percival: 1, morgana: 1 }, 3), k = 0;
  const history = { start: g, steps: [] }, levels = ["easy", "normal", "hard", "max"];
  while (!g.done) {
    const seat = demo(g).seat, t0 = cpu(), action = ai.decide(g, seat, levels[k++ % 4]);
    assert.ok(cpu() - t0 < 3000, "a move took too long");
    const next = act(g, seat, action);
    assert.ok(next, `${JSON.stringify(action)} in ${g.phase} was refused`);
    history.steps.push({ seat, action, state: next });
    g = next;
  }
  for (const k of [0, 1, history.steps.length - 1]) {
    const e = reviewMove(ai, history, k, {});
    assert.deepEqual(e, rate(history, k));
    assert.ok(e.legal >= 1 && e.loss >= 0 && e.loss <= 1, JSON.stringify(e));
    assert.ok(Math.abs(e.value) <= 1 && e.value >= e.playedValue - 1e-9 && typeof e.playedName === "string");
    // The review names moves again from their numbers, in the reader's language.
    const before = ai.encode(k ? history.steps[k - 1].state : history.start);
    assert.deepEqual([ai.describe(e.played, before), ai.describe(e.best, before)], [e.playedName, e.bestName]);
  }
});
