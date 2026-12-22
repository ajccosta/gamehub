import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, total, RES } from "../src/games/charlatan/rules.js";
import { ai } from "../src/games/charlatan/ai.js";
import { demo } from "../src/games/charlatan/demo.js";
import { search } from "../src/ai/search.js";
import { reviewMove } from "../src/ai/review.js";
import { searchLevel, LEVELS } from "../src/ai/levels.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const settings = { rounds: 5, penalty: 1 };
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
// What a move changes that both copies of the rules must agree on.
const key = p => JSON.stringify([p.P.map(q => [q.r, q.s, q.k, q.u, q.total]), p.turn, p.round, p.done]);
const turnKey = p => JSON.stringify([p.pool, p.pts, p.nb, p.building]);
const counts = (dice, which) => RES.map(r => dice.filter((d, i) => d === r && which(i)).length);

test("the search copy of the rules plays like rules.js", () => {
  for (let round = 0; round < 6; round++) {
    let g = newGame(players(1 + (round % 3)), settings, round * 1000 + 1), now = round * 1e6;
    for (let step = 0; !g.done; step++) {
      assert.ok(step < 3000, "game never ended");
      const p = ai.encode(g), list = ai.moves(p);
      assert.ok(list.length, "no moves in a running game");
      const m = list[Math.floor(rand() * list.length)], a = ai.action(m, p), next = act(g, g.turn, a, now += 977);
      assert.ok(next, `refused ${JSON.stringify(a)} (${ai.describe(m, p)})`);
      const mine = ai.play(p, m), theirs = ai.encode(next);
      if (a.type === "roll") {
        // The kept handful survives the roll, and moveOf reads the roll back as the same keep.
        assert.equal(ai.moveOf(a, p), m);
        assert.ok(counts(next.t.dice, () => true).every((n, f) => n >= Math.floor(m / 7 ** f) % 7), ai.describe(m, p));
      } else {
        assert.equal(key(mine), key(theirs), ai.describe(m, p));
        if (a.type !== "end") assert.equal(turnKey(mine), turnKey(theirs), ai.describe(m, p));
        assert.equal(ai.moveOf(a, p), m);
      }
      g = next;
    }
  }
});

test("the computer plays whole games with legal moves at every level", () => {
  for (const level of LEVELS.slice(0, 2)) {
    const o = { ...searchLevel(ai, level.id), ...budget(1000) };
    let idle = 0;
    for (const n of [1, 3]) for (let k = 0; k < 5; k++) {
      let g = newGame(players(n), settings, n * 77 + k * 1000), now = k * 1e6, steps = 0;
      while (!g.done) {
        assert.ok(++steps < 2000, "game never ended");
        const p = ai.encode(g), r = search(ai, p, o), next = act(g, g.turn, ai.action(r.move, p), now += 1000);
        assert.ok(next, `${level.id}: refused ${ai.describe(r.move, p)}`);
        g = next;
      }
      idle += g.players.filter(q => ![...q.roads, ...q.spots, ...q.knights].some(Boolean)).length;
    }
    // Easy now and then passes up a road or knight it can afford, and about 1 in 40 of its solo games
    // this short ends with nothing built. Normal always builds.
    const allowed = level.id === "easy" ? 1 : 0;
    assert.ok(idle <= allowed, `${level.id}: ${idle} of 20 seats built nothing in ${settings.rounds} rounds`);
  }
});

test("Easy picks among good moves only: it builds a settlement it can afford rather than idle", () => {
  const g0 = newGame(players(2), { rounds: 15, penalty: 1 }, 1);
  const g = { ...g0, players: g0.players.map(p => ({ ...p, roads: p.roads.map((_, i) => i === 0) })),
    t: { ...g0.t, rolls: 3, kept: Array(6).fill(true), dice: ["lumber", "brick", "wool", "grain", "ore", "ore"] } };
  const p = ai.encode(g), o = searchLevel(ai, "easy");
  let built = 0;
  for (let i = 0; i < 20; i++) if (ai.describe(search(ai, p, { ...o, rand }).move, p) !== "end the turn") built++;
  assert.ok(built >= 18, `built ${built} of 20`);
});

test("at full strength the computer beats the demo player", () => {
  let diff = 0;
  for (let k = 0; k < 4; k++) {
    let g = newGame(players(2), { rounds: 10, penalty: 1 }, 300 + k), now = k * 1e6;
    while (!g.done) {
      let next;
      if (g.turn === k % 2) { const p = ai.encode(g); next = act(g, g.turn, ai.action(search(ai, p, budget(2000)).move, p), now += 977); }
      else for (let tries = 0; !next && tries < 20; tries++) next = act(g, g.turn, demo(g, rand).action, now += 977);
      assert.ok(next);
      g = next;
    }
    diff += total(g.players[k % 2]) - total(g.players[1 - k % 2]);
  }
  assert.ok(diff > 0, `behind the demo by ${-diff} over four games`);
});

test("review rates a game's moves; clicks on dice aren't moves of their own", () => {
  let g = newGame(players(2), settings, 5), now = 0;
  const start = g, steps = [];
  while (!g.done) {
    const d = demo(g, rand), next = act(g, d.seat, d.action, now += 977);
    if (!next) continue;
    steps.push({ seat: d.seat, action: d.action, state: next, at: now });
    g = next;
  }
  const history = { start, steps };
  let rated = 0, clicks = 0;
  for (let k = 0; k < steps.length; k += 3) {
    const e = reviewMove(ai, history, k, budget(1000));
    if (steps[k].action.type === "keep") { assert.equal(e, null); clicks++; continue; }
    assert.ok(e, `step ${k} (${steps[k].action.type}) not rated`);
    rated++;
    assert.ok(e.loss >= 0 && e.playedName && e.bestName);
  }
  assert.ok(rated >= 10 && clicks >= 1, `rated ${rated}, clicks ${clicks}`);
});
