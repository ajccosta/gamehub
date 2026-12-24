import { test } from "node:test";
import assert from "node:assert/strict";
import { ai, aimFor, LEVELS } from "../src/games/darts/ai.js";
import { newGame, act } from "../src/games/darts/rules.js";
import { bedAt, nameOf } from "../src/games/darts/board.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
function play(settings, levels, seed) {
  let g = newGame(players(levels.length), settings, seed);
  while (!g.done) {
    assert.ok(g.n < 3000, "never ended");
    const next = act(g, g.turn, ai.decide(g, g.turn, levels[g.turn]));
    assert.ok(next);
    g = next;
  }
  return g;
}
const at = (g, sd) => nameOf(bedAt(...aimFor(g, 0, sd)));

test("every level finishes every game", () => {
  for (const variant of ["301", "501", "cricket", "clock"]) for (const l of LEVELS) play({ variant }, [l, l, l], 77);
});

test("the same game gets the same dart, so every device could work it out", () => {
  const g = newGame(players(2), {}, 5);
  assert.deepEqual(ai.decide(g, 0, LEVELS[1]), ai.decide(JSON.parse(JSON.stringify(g)), 0, LEVELS[1]));
  assert.equal(ai.decide(g, 1, LEVELS[1]), null);
});

test("a steady hand aims at the treble twenty and at its checkouts", () => {
  const g = newGame(players(2), { variant: "501" }, 5);
  assert.equal(at(g, 7), "T20");
  g.sheets[0].left = 40;
  assert.equal(at(g, 7), "D20");
  g.sheets[0].left = 32;
  assert.equal(at(g, 13), "D16");
  const c = newGame(players(2), { variant: "cricket" }, 5);
  assert.equal(at(c, 7), "T20");
  const k = newGame(players(2), { variant: "clock" }, 5);
  assert.equal(bedAt(...aimFor(k, 0, 13)).n, 1);
});

test("each level beats the one below it", () => {
  for (const variant of ["301", "cricket"]) for (let k = 1; k < LEVELS.length; k++) {
    let won = 0;
    for (let i = 0; i < 40; i++) {
      const up = i % 2, g = play({ variant }, up ? [LEVELS[k - 1], LEVELS[k]] : [LEVELS[k], LEVELS[k - 1]], i * 7919 + 3);
      if (g.winner === up) won++;
    }
    assert.ok(won > 24, `${LEVELS[k].name} won ${won} of 40 at ${variant}`);
  }
});
