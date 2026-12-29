import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/lissabonne/rules.js";
import { ai } from "../src/games/lissabonne/ai.js";
import { demo } from "../src/games/lissabonne/demo.js";
import { search } from "../src/ai/search.js";
import { reviewMove } from "../src/ai/review.js";
import { searchLevel, LEVELS } from "../src/ai/levels.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
const rng = n => Math.floor(rand() * n);
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWX";
// What a move changes that both copies of the rules must agree on (the rules hand every follower
// back when the game ends; the copy needn't).
const key = p => JSON.stringify([Array.from(p.score), p.done ? 0 : Array.from(p.left), p.turn, p.phase, p.done]);

test("the search copy of the rules plays like rules.js, and offers every draw the pile can make", () => {
  for (let round = 0; round < 12; round++) {
    let g = newGame(players(2 + round % 4), { farmers: round % 3 ? 1 : 0, length: round % 2 ? 40 : 72 }, rng);
    for (let step = 0; !g.done; step++) {
      assert.ok(step < 400, "game never ended");
      const p = ai.encode(g), list = ai.moves(p);
      assert.ok(list.length, "no moves in a running game");
      const m = list[Math.floor(rand() * list.length)], a = ai.action(m, p), next = act(g, g.turn, a);
      assert.ok(next, `refused ${JSON.stringify(a)} (${ai.describe(m, p)})`);
      assert.equal(ai.moveOf(a, p), m);
      const mine = ai.play(p, m), theirs = ai.encode(next);
      // The rules draw at once; the copy waits for the draw, which must be one it offers.
      if (!mine.done && mine.tile < 0 && mine.phase === 0) {
        const draws = ai.chance(mine);
        assert.ok(Math.abs(draws.reduce((s, [pr]) => s + pr, 0) - 1) < 1e-9);
        if (!next.done) assert.ok(draws.some(([, q]) => q.tile === LETTERS.indexOf(next.tile)), `draw ${next.tile} not offered`);
      } else if (!next.done) assert.deepEqual(ai.hash(mine), ai.hash(theirs), ai.describe(m, p));
      // Tiles put aside at the end can finish the game in the rules before the copy sees it.
      if (!(next.done && !mine.done)) assert.equal(key(mine), key(theirs), ai.describe(m, p));
      g = next;
    }
  }
});

test("the computer plays whole games with legal moves at every level", () => {
  for (const level of LEVELS.slice(0, 2)) for (const n of [2, 4]) {
    const o = { ...searchLevel(ai, level.id), ...budget(1000) };
    let g = newGame(players(n), { length: 40 }, rng), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 400, "game never ended");
      const p = ai.encode(g), r = search(ai, p, o), next = act(g, g.turn, ai.action(r.move, p));
      assert.ok(next, `${level.id}: refused ${ai.describe(r.move, p)}`);
      g = next;
    }
    for (const q of g.players) assert.ok(q.score > 0, `${level.id}: a seat scored nothing`);
  }
});

test("it finishes a city that is one tile from done, and claims it first", () => {
  // The start tile's city faces north: an E tile turned upside down above it closes a two-tile city.
  const g0 = newGame(players(2), { length: 72 }, () => 0);
  const g = { ...g0, turn: 0, tile: "E", board: { "0,0": { k: "D", r: 0, m: { f: 0, s: 0 } } },
    players: g0.players.map((p, i) => ({ ...p, left: i ? p.left : p.left - 1 })) };
  const p = ai.encode(g), r = search(ai, p, budget(5000));
  assert.equal(ai.describe(r.move, p), "tile E at 0,-1, turned 180°");
});

test("at full strength the computer beats the demo player", () => {
  let diff = 0;
  for (let k = 0; k < 2; k++) {
    let g = newGame(players(2), { length: 40 }, rng);
    while (!g.done) {
      let next;
      if (g.turn === k) { const p = ai.encode(g); next = act(g, g.turn, ai.action(search(ai, p, budget(2000)).move, p)); }
      else next = act(g, g.turn, demo(g, rand).action);
      assert.ok(next);
      g = next;
    }
    diff += g.players[k].score - g.players[1 - k].score;
  }
  assert.ok(diff > 0, `behind the demo by ${-diff} over two games`);
});

test("review rates placements and followers", () => {
  let g = newGame(players(2), { length: 40 }, rng);
  const start = g, steps = [];
  while (!g.done) {
    const d = demo(g, rand), next = act(g, d.seat, d.action);
    if (!next) continue;
    steps.push({ seat: d.seat, action: d.action, state: next });
    g = next;
  }
  const kinds = new Set();
  for (let k = 0; k < steps.length; k += 3) {
    const e = reviewMove(ai, { start, steps }, k, budget(1000));
    assert.ok(e, `step ${k} (${steps[k].action.type}) not rated`);
    assert.ok(e.loss >= 0 && e.playedName && e.bestName);
    kinds.add(steps[k].action.type);
  }
  assert.equal(kinds.size, 2);
});
