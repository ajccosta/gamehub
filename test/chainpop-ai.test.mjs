import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, play, canPlay, MODS } from "../src/games/chainpop/rules.js";
import { ai } from "../src/games/chainpop/ai.js";
import { search } from "../src/ai/search.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const same = (g, p, why) => {
  const q = ai.encode(g);
  assert.deepEqual([...p.o], [...q.o], why + ": owners");
  assert.deepEqual([...p.n], [...q.n], why + ": dots");
  assert.deepEqual([...p.t], [...q.t], why + ": terrain");
  assert.deepEqual([...p.out], [...q.out], why + ": out");
  assert.equal(p.turn, q.turn, why + ": turn");
  assert.equal(p.winner, q.winner, why + ": winner");
  if (g.mods.shrink) assert.deepEqual([p.moves, p.ring, p.shrinkAt], [q.moves, q.ring, q.shrinkAt], why + ": shrink");
};

test("the search copy of the rules plays exactly like rules.js, with every modifier", () => {
  for (let round = 0; round < 300; round++) {
    const st = { size: 4 + (round % 5), popAt: 2 + (round % 6), randomStart: round % 3 === 0 ? 1 : 0 };
    for (const m of MODS) if (Math.random() < 0.4) st[m.key] = m.levels ? 1 + (round % 2) : 1;
    let g = newGame(players(2 + (round % 4)), st), p = ai.encode(g);
    for (let step = 0; g.winner === -1 && step < 400; step++) {
      const legal = g.cells.map((_, i) => i).filter(i => canPlay(g, i));
      assert.deepEqual(ai.moves(p), legal, "legal moves");
      const i = legal[Math.floor(Math.random() * legal.length)];
      g = play(g, i).state;
      p = ai.play(p, i);
      same(g, p, `round ${round} step ${step} ${JSON.stringify(st)}`);
    }
  }
});

test("search takes a win on the spot", () => {
  // Two players: the red blob on 0 is ready to burst into blue's only blob.
  const g = newGame(players(2), { size: 4 });
  g.turn = 0;
  for (const p of g.players) p.moved = true;
  g.cells[0] = { o: 0, n: 3 }; g.cells[1] = { o: 1, n: 1 }; g.cells[15] = { o: 0, n: 1 };
  const r = search(ai, ai.encode(g), { ms: 200 });
  assert.equal(r.move, 0);
  assert.ok(r.value > 0.9);
});

test("more time searches deeper, and a random pick by value stays legal", () => {
  const g = newGame(players(3), { size: 6 });
  let p = ai.encode(g);
  for (let k = 0; k < 12 || ai.moves(p).length < 4; k++) { const m = ai.moves(p); p = ai.play(p, m[k % m.length]); }
  const quick = search(ai, p, { maxDepth: 1 }), long = search(ai, p, { ms: 400 });
  assert.equal(quick.depth, 1);
  assert.ok(long.depth >= 3, `reached depth ${long.depth}`);
  for (let k = 0; k < 20; k++) assert.ok(ai.moves(p).includes(search(ai, p, { maxDepth: 2, temperature: 0.2 }).move));
});

test("features have a fixed length and stay in a sane range", () => {
  for (let round = 0; round < 50; round++) {
    let g = newGame(players(2 + (round % 5)), { size: 5 + (round % 6), walls: round % 2, shrink: round % 3 === 0 ? 1 : 0 }), p = ai.encode(g);
    for (let step = 0; p.winner === -1 && step < 60; step++) {
      for (let me = 0; me < p.P; me++) {
        const x = ai.features(p, me);
        assert.equal(x.length, ai.FEATURE_NAMES.length);
        for (const v of x) assert.ok(Number.isFinite(v) && v >= -0.01 && v <= 12, `feature ${v}`);
        const e = ai.evaluate(p, me);
        assert.ok(e > -1 && e < 1);
      }
      const m = ai.moves(p);
      p = ai.play(p, m[Math.floor(Math.random() * m.length)]);
    }
  }
});
