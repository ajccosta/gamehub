import { test } from "node:test";
import assert from "node:assert/strict";
import { claimsOf } from "../src/games/cantanhede/rules.js";
import cantanhede from "../src/games/cantanhede/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

// A small seeded rand, so a failure replays the same way.
const seeded = seed => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// One game to its end. The clock starts from the seed too, so the dice differ from seed to seed.
function playOut(n, target, seed) {
  const rand = seeded(seed);
  let g = cantanhede.newGame(players(n), { target }, seed * 7919), steps = 0;
  while (!g.done) {
    assert.ok(++steps < 5000, `game never ended (${n} players, target ${target}, seed ${seed})`);
    const m = cantanhede.demo(g, rand);
    assert.ok(m, "demo gave no move in a running game");
    g = cantanhede.act(g, m.seat, m.action, steps * 1013) || assert.fail("demo move refused");
  }
  assert.equal(cantanhede.demo(g, rand), null);
  const { winners, lines } = cantanhede.result(g), claims = g.players.map((_, i) => claimsOf(g, i));
  assert.equal(lines.length, n);
  assert.ok(winners.length, "somebody won");
  assert.ok(winners.every(i => claims[i] === Math.max(...claims)), "the winners claimed the most");
  if (Math.max(...claims) < target) assert.ok(Object.values(g.claimed).every(s => s !== -1), "short of the target only with every column claimed");
  return g;
}

for (const n of [2, 3, 4])
  for (const target of [2, 3, 4])
    test(`demo plays games to the end (${n} players, target ${target})`, () => {
      for (let seed = 1; seed <= 3; seed++) playOut(n, target, seed);
    });

// Four players going for four can claim all eleven columns 3-3-3-2, with nothing left to climb.
test("demo games where every column is claimed first still end", () => {
  for (const seed of [5, 19, 33]) assert.ok(cantanhede.result(playOut(4, 4, seed)).winners.length > 1, "a shared win");
});
