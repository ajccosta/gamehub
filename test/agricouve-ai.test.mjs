import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, turnOf, scoreSheet, SPACES, STAGES } from "../src/games/agricouve/rules.js";
import { ai } from "../src/games/agricouve/ai.js";
import { demo } from "../src/games/agricouve/demo.js";
import { search } from "../src/ai/search.js";
import { reviewMove } from "../src/ai/review.js";
import { searchLevel, LEVELS } from "../src/ai/levels.js";
import { tr } from "../src/i18n.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rng = n => Math.floor(rand() * n);
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
// Every seat's farm and goods: what a plan's clicks must leave as the search expects.
const farms = g => JSON.stringify(g.players);

test("every move's first click is legal and reads back as a move; round cards come by chance", () => {
  for (let round = 0; round < 4; round++) {
    let g = newGame(players(1 + round), {}, rng);
    for (let step = 0; !g.done; step++) {
      assert.ok(step < 2000, "game never ended");
      const p = ai.encode(g), list = ai.moves(p), seat = turnOf(g);
      assert.ok(list.length, "no moves in a running game");
      const m = list[rng(list.length)], first = ai.action(m, p), next = act(g, seat, first);
      assert.ok(next, `refused ${JSON.stringify(first)} (${ai.describe(m, p)})`);
      const back = ai.moveOf(first, p);
      assert.ok(back !== null && JSON.stringify(ai.action(back, p)) === JSON.stringify(first));
      // The round card the rules turn up next must be one the search offers, at odds that add up.
      const outcomes = ai.chance(ai.play(p, m));
      if (outcomes) {
        assert.ok(Math.abs(outcomes.reduce((s, [pr]) => s + pr, 0) - 1) < 1e-9);
        if (next.round > g.round && !next.done)
          assert.ok(outcomes.some(([, o]) => o.g.rounds[g.round] === next.rounds[g.round]), "card not offered");
      }
      g = next;
    }
  }
});

test("a plan played straight through act() gives the farms the search expects", () => {
  for (let round = 0; round < 4; round++) {
    let g = newGame(players(1 + round), {}, rng);
    while (!g.done) {
      const p = ai.encode(g), list = ai.moves(p), seat = turnOf(g), m = list[rng(list.length)];
      const plan = p.plans.get(m);
      let real = g;
      for (const a of plan.acts) { real = act(real, seat, a); assert.ok(real, `refused ${JSON.stringify(a)} in ${ai.describe(m, p)}`); }
      assert.equal(farms(real), farms(ai.play(p, m).g), ai.describe(m, p));
      g = real;
    }
  }
});

test("the computer plays whole games with legal moves at every level", () => {
  for (const level of LEVELS.slice(0, 2)) for (const n of [1, 3]) {
    const o = { ...searchLevel(ai, level.id), ...budget(250) };
    let g = newGame(players(n), {}, rng), steps = 0;
    while (!g.done) {
      assert.ok(++steps < 600, "game never ended");
      const p = ai.encode(g), r = search(ai, p, o), next = act(g, turnOf(g), ai.action(r.move, p));
      assert.ok(next, `${level.id}: refused ${ai.describe(r.move, p)}`);
      g = next;
    }
    for (const q of g.players) assert.ok(q.people > 2 || q.farm.some(c => c.t === "field"), `${level.id}: a farm that never grew`);
  }
});

test("with a spare room and one worker left it has a child", () => {
  // With two workers left the child could wait for the second; with one, now or never this round.
  const g = newGame(players(2), {}, () => 0);
  g.turn = 0;
  g.players[0].left = 1;
  g.open.push("family");
  g.spaces.family = { acc: {}, who: -1, kid: false };
  g.players[0].farm[0].t = "room";
  const p = ai.encode(g);
  assert.equal(ai.describe(search(ai, p, budget(1000)).move, p), tr(SPACES.family.name));
});

test("at full strength the computer beats the demo player", () => {
  let diff = 0;
  for (let k = 0; k < 2; k++) {
    let g = newGame(players(2), {}, rng);
    while (!g.done) {
      let next;
      const s = turnOf(g);
      if (s === k) { const p = ai.encode(g); next = act(g, s, ai.action(search(ai, p, budget(250)).move, p)); }
      else for (let tries = 0; !next && tries < 20; tries++) { const d = demo(g, rand); next = act(g, d.seat, d.action); }
      assert.ok(next);
      g = next;
    }
    diff += scoreSheet(g.players[k]).total - scoreSheet(g.players[1 - k]).total;
  }
  assert.ok(diff > 0, `behind the demo by ${-diff} over two games`);
});

test("review rates the spaces taken", () => {
  let g = newGame(players(2), {}, rng);
  const start = g, steps = [];
  while (!g.done) {
    const d = demo(g, rand), next = act(g, d.seat, d.action);
    if (!next) continue;
    steps.push({ seat: d.seat, action: d.action, state: next });
    g = next;
  }
  let rated = 0, takes = 0;
  for (let k = 0; k < steps.length; k += 3) {
    if (steps[k].action.type !== "take") continue;
    takes++;
    const e = reviewMove(ai, { start, steps }, k, budget(250));
    if (!e) continue;
    rated++;
    assert.ok(e.loss >= 0 && e.playedName && e.bestName);
  }
  assert.ok(rated >= takes / 2, `rated ${rated} of ${takes} takes`);
});

test("the round cards still to come are guessed only from their stage", () => {
  const a = newGame(players(2), {}, () => 0), b = newGame(players(2), {}, n => n - 1);
  assert.deepEqual(ai.encode(a).g.rounds.slice(STAGES[0][1]), ai.encode(b).g.rounds.slice(STAGES[0][1]));
  const r = ai.encode(a).g.rounds;
  STAGES.forEach(([lo, hi], k) => { for (let x = lo; x <= hi; x++) assert.equal(SPACES[r[x - 1]].stage, k + 1); });
});
