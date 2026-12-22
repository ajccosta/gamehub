import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, turnOf, canSettle, canRoad, VERTS, EDGES } from "../src/games/settlers/rules.js";
import { ai } from "../src/games/settlers/ai.js";
import { search } from "../src/ai/search.js";
import { reviewMove } from "../src/ai/review.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
// What a move changes that both copies of the rules must agree on (the deck's order is hidden).
const key = g => JSON.stringify([g.towns, g.roads, g.robber, g.phase, g.turn, g.winner, g.free, g.discard, g.army, g.longest,
  g.players.map(p => [p.hand, p.knights, p.dev.map(d => d.k).sort()]), g.deck.length]);

test("the search copy of the rules plays like rules.js, and its chances cover what happens", () => {
  for (let round = 0; round < 12; round++) {
    let g = newGame(players(2 + (round % 3)), { target: 10 }, round * 1000 + 1);
    for (let step = 0; g.winner === -1 && step < 3000; step++) {
      const p = ai.encode(g), ms = ai.moves(p);
      assert.ok(ms.length, `moves in ${g.phase}`);
      const m = ms[Math.floor(rand() * ms.length)], a = ai.action(m, p);
      assert.equal(ai.moveOf(a, p), m, `round trip of ${JSON.stringify(a)}`);
      const n = act(g, turnOf(g), a, step * 7919);
      assert.ok(n, `rules refused ${JSON.stringify(a)} in ${g.phase}`);
      const q = ai.play(p, m), outs = ai.chance(q);
      if (outs) {
        const sum = outs.reduce((t, [pr]) => t + pr, 0);
        assert.ok(Math.abs(sum - 1) < 1e-9, `chances of ${a.type} add to ${sum}`);
        assert.ok(outs.some(([, o]) => key(o) === key(n)), `what the rules did after ${a.type} is one of the outcomes`);
      } else assert.equal(key(q), key(n), `after ${JSON.stringify(a)}`);
      g = n;
    }
  }
});

test("seeded rules: the same clock gives the same game, so review can replay it", () => {
  const a = newGame(players(3), {}, 12345), b = newGame(players(3), {}, 12345);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.hexes, newGame(players(3), {}, 54321).hexes);
});

test("first settlements go on rich corners, not one-hex coast", () => {
  const g = newGame(players(2), { target: 10 }, 99), p = ai.encode(g);
  const r = search(ai, p, { ...budget(Infinity), maxDepth: 2 }), v = ai.action(r.move, p).v;
  assert.ok(VERTS[v].hexes.length >= 2, `settled on ${v}`);
  assert.ok(canSettle(g, g.turn, v));
});

test("a computer accepts a trade that helps it and declines one that doesn't", () => {
  let g = newGame(players(2), { target: 10 }, 5);
  while (g.phase === "setup") {
    const s = g.turn;
    g = act(g, s, { type: "place", v: VERTS.findIndex((_, v) => canSettle(g, s, v)) });
    g = act(g, s, { type: "road", e: EDGES.findIndex((_, e) => canRoad(g, s, e)) });
  }
  g = { ...g, phase: "main", players: g.players.map(p => ({ ...p, hand: { lumber: 0, brick: 0, wool: 0, grain: 0, ore: 0 } })) };
  const s = g.turn, other = 1 - s;
  // The other player is a grain short of a settlement and has ore to spare.
  g.players[other].hand = { lumber: 1, brick: 1, wool: 1, grain: 0, ore: 3 };
  g.players[s].hand = { lumber: 1, brick: 0, wool: 0, grain: 2, ore: 0 };
  const good = act(g, s, { type: "offer", give: { grain: 1 }, get: { ore: 1 } });
  assert.deepEqual(ai.respond(good, other), { type: "accept" });
  // Its brick for a second lumber sets it back.
  const bad = act(g, s, { type: "offer", give: { lumber: 1 }, get: { brick: 1 } });
  assert.deepEqual(ai.respond(bad, other), { type: "decline" });
  assert.equal(ai.respond(good, s), null, "nobody answers their own offer");
});

test("searching plays legal moves and beats random play", { timeout: 120000 }, () => {
  let won = 0;
  for (let game = 0; game < 4; game++) {
    let p = ai.encode(ai.training.newGame(rand, 2));
    for (let ply = 0; ply < 3000 && ai.turn(p) >= 0; ply++) {
      const outs = ai.chance(p);
      if (outs) { let r = rand(), k = 0; while (k < outs.length - 1 && (r -= outs[k][0]) > 0) k++; p = outs[k][1]; continue; }
      // Each seat sees the position as itself: its own development cards, not the others'.
      const s = ai.turn(p), q = ai.viewAs(p, s), ms = ai.moves(q);
      const m = s === game % 2 ? search(ai, q, budget(300)).move : ms[Math.floor(rand() * ms.length)];
      assert.ok(ms.includes(m));
      p = ai.play(q, m);
    }
    if (p.winner === game % 2) won++;
  }
  assert.ok(won >= 3, `won ${won} of 4`);
});

test("review replays a recorded game from its actions and rates the moves", () => {
  // As the host records it: the start, then each action with the clock it was played at.
  const start = newGame(players(3), { target: 10 }, 4242), steps = [];
  let g = start;
  for (let k = 0; k < 120 && g.winner === -1; k++) {
    const p = ai.encode(g), ms = ai.moves(p), a = ai.action(ms[Math.floor(rand() * ms.length)], p), at = 1e12 + k * 997;
    steps.push({ seat: turnOf(g), action: a, at, state: (g = act(g, turnOf(g), a, at)) });
  }
  let r = start;
  for (const s of steps) { r = act(r, s.seat, s.action, s.at); assert.deepEqual(r, s.state); }
  const history = { start, steps };
  let rated = 0;
  for (let k = 0; k < steps.length; k += 10) {
    const e = reviewMove(ai, history, k, budget(1000));
    if (!e) continue;
    rated++;
    assert.ok(e.loss >= 0 && e.playedName && e.bestName);
  }
  assert.ok(rated >= 10, `rated ${rated}`);
});
