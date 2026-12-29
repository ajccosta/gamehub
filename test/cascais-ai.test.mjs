import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act as play, scores, ANIMAL, HAB, TILES } from "../src/games/cascais/rules.js";
import { ai } from "../src/games/cascais/ai.js";
import { demo } from "../src/games/cascais/demo.js";
import { search } from "../src/ai/search.js";
import { reviewMove } from "../src/ai/review.js";
import { searchLevel, LEVELS } from "../src/ai/levels.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rng = n => Math.floor(rand() * n);
// The rules with their draws from the bag seeded too.
const act = (g, seat, a) => play(g, seat, a, 0, rng);
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
// What a move changes that both copies of the rules must agree on, refills aside.
const key = p => JSON.stringify([p.boards.map(b => [b.h1, b.h2]), p.nature, p.turns, p.turn, p.phase, p.culled, p.hold, p.done, p.final]);

test("the fast scoring agrees with the rules", () => {
  for (let round = 0; round < 6; round++) {
    let g = newGame(players(1 + round % 4), { cards: round % 3 }, rng);
    while (!g.done) {
      const p = ai.encode(g), list = ai.moves(p);
      g = act(g, g.turn, ai.action(list[rng(list.length)], p));
      const sc = scores(g);
      g.players.forEach((_, s) => {
        const mine = ai.scoreBoard(g, s);
        assert.deepEqual(mine.cards, ANIMAL.map(w => sc[s].animals[w]));
        assert.deepEqual(mine.corridors, HAB.map(h => sc[s].habitats[h]));
        assert.equal(mine.totals[s], sc[s].total);
      });
    }
  }
});

test("the search copy of the rules plays like rules.js, and offers every draw the bag can make", () => {
  for (let round = 0; round < 8; round++) {
    let g = newGame(players(1 + round % 4), { cards: round % 3, turns: 12 }, rng);
    for (let step = 0; !g.done; step++) {
      assert.ok(step < 400, "game never ended");
      const p = ai.encode(g), list = ai.moves(p);
      assert.ok(list.length, "no moves in a running game");
      // Mostly takes and tokens, with a swap now and then.
      const swaps = list.filter(m => ai.action(m, p).type !== "take"), m = p.phase === 0 && swaps.length && rand() < 0.15 ? swaps[rng(swaps.length)] : list[rng(list.length)];
      const a = ai.action(m, p), next = act(g, g.turn, a);
      assert.ok(next, `refused ${JSON.stringify(a)} (${ai.describe(m, p)})`);
      assert.equal(ai.moveOf(a, p), m);
      const mine = ai.play(p, m), theirs = ai.encode(next);
      assert.equal(key(mine), key(theirs), ai.describe(m, p));
      const draws = ai.chance(mine);
      if (draws) {
        assert.ok(Math.abs(draws.reduce((s, [pr]) => s + pr, 0) - 1) < 1e-9);
        // One token to draw is offered every way; the rules' draw must be among them.
        if (p.mk.filter(x => x < 0).length === 0 && a.type === "token" && !next.done && draws.length > 1 && !theirs.mk.every(x => x === theirs.mk[0]))
          assert.ok(draws.some(([, q]) => q.mk.join() === theirs.mk.join()), `draw ${theirs.mk} not offered`);
        for (const [, q] of draws) assert.ok(!q.pend && q.mk.every(x => x >= 0));
      } else if (!next.done) assert.deepEqual(ai.hash(mine), ai.hash(theirs), ai.describe(m, p));
      g = next;
    }
  }
});

test("the computer plays whole games with legal moves at every level", () => {
  for (const level of LEVELS.slice(0, 2)) for (const n of [1, 3]) {
    const o = { ...searchLevel(ai, level.id), ...budget(250) };
    let g = newGame(players(n), { turns: 12 }, rng), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 400, "game never ended");
      const p = ai.encode(g), r = search(ai, p, o), next = act(g, g.turn, ai.action(r.move, p));
      assert.ok(next, `${level.id}: refused ${ai.describe(r.move, p)}`);
      g = next;
    }
    for (const t of g.final) assert.ok(t >= 10, `${level.id}: a seat scored only ${t}`);
  }
});

test("it puts a bear beside a lone bear, making a pair", () => {
  // Bear pairs: two homes for the bear, one beside the bear already out (4 points) and one far off.
  const bearTile = TILES.findIndex(t => !t.key && t.w.includes("bear") && !t.w.includes("fox"));
  const g0 = newGame(players(2), { cards: 0 }, () => 0);
  const board = { "0,0": { t: bearTile, rot: 0, w: "bear" }, "1,0": { t: bearTile, rot: 0, w: null }, "-1,0": { t: bearTile, rot: 0, w: "elk" }, "-2,0": { t: bearTile, rot: 0, w: null } };
  const g = { ...g0, turn: 0, phase: "token", hold: "bear", players: g0.players.map((p, s) => s ? p : { ...p, board }) };
  const p = ai.encode(g);
  assert.equal(ai.describe(search(ai, p, budget(4000)).move, p), "bear on 1,0");
});

test("at full strength the computer beats the demo player", () => {
  let diff = 0;
  for (let k = 0; k < 2; k++) {
    let g = newGame(players(2), { turns: 12 }, rng);
    while (!g.done) {
      let next;
      if (g.turn === k) { const p = ai.encode(g); next = act(g, g.turn, ai.action(search(ai, p, budget(1000)).move, p)); }
      else for (let tries = 0; !next && tries < 20; tries++) next = act(g, g.turn, demo(g, rand).action);
      assert.ok(next);
      g = next;
    }
    diff += g.final[k] - g.final[1 - k];
  }
  assert.ok(diff > 0, `behind the demo by ${-diff} over two games`);
});

test("review rates picks and tokens", () => {
  let g = newGame(players(2), { turns: 12 }, rng);
  const start = g, steps = [];
  while (!g.done) {
    const d = demo(g, rand), next = act(g, d.seat, d.action);
    if (!next) continue;
    steps.push({ seat: d.seat, action: d.action, state: next });
    g = next;
  }
  const kinds = new Set();
  let rated = 0;
  // Picks and tokens alternate until someone swaps, so an even stride could meet only picks.
  for (let k = 0; k < steps.length; k += 3) {
    const e = reviewMove(ai, { start, steps }, k, budget(1000));
    if (!e) continue;
    rated++;
    assert.ok(e.loss >= 0 && e.playedName && e.bestName);
    kinds.add(steps[k].action.type);
  }
  assert.ok(rated >= steps.length / 9, `rated ${rated} of ${steps.length / 3}`);
  assert.ok(kinds.has("take") && kinds.has("token"), [...kinds].join());
});
