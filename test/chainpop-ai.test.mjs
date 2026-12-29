import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, play, canPlay, MODS, openersFor, opener, diagonal } from "../src/games/chainpop/rules.js";
import { ai } from "../src/games/chainpop/ai.js";
import { search } from "../src/ai/search.js";

let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rng = n => Math.floor(rand() * n);
// A search budget that doesn't depend on the machine: positions searched instead of time, and the
// levels' random pick drawn from the seed. Every run plays the same games.
const budget = nodes => ({ ms: Infinity, nodes, rand });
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
    for (const m of MODS) if (rand() < 0.4) st[m.key] = m.levels ? 1 + (round % 2) : 1;
    let g = newGame(players(2 + (round % 4)), st, rng), p = ai.encode(g);
    for (let step = 0; g.winner === -1 && step < 400; step++) {
      const legal = g.cells.map((_, i) => i).filter(i => canPlay(g, i));
      const extra = openersFor(g).map(r => ai.moveOf({ type: r.type }, p));
      assert.deepEqual(ai.moves(p), [...legal, ...extra], "legal moves");
      // Drop diagonally to someone half the time, and take the opening rules when offered, so they come up.
      const diag = legal.filter(i => !g.players[g.turn].moved && g.players.some(q => diagonal(g.size, g.mods.wrap, q.first, i)));
      const i = extra.length && (!legal.length || rand() < 0.5) ? extra[Math.floor(rand() * extra.length)] : diag.length && rand() < 0.5 ? diag[0] : legal[Math.floor(rand() * legal.length)];
      const a = ai.action(i, p);
      g = a.type === "pop" ? play(g, i).state : opener(g, a.type);
      p = ai.play(p, i);
      same(g, p, `round ${round} step ${step} ${JSON.stringify(st)}`);
    }
  }
});

test("search takes a win on the spot", () => {
  // Two players: the red blob on 0 is ready to burst into blue's only blob.
  const g = newGame(players(2), { size: 4 }, rng);
  g.turn = 0;
  for (const p of g.players) p.moved = true;
  g.cells[0] = { o: 0, n: 3 }; g.cells[1] = { o: 1, n: 1 }; g.cells[15] = { o: 0, n: 1 };
  const r = search(ai, ai.encode(g), budget(10000));
  assert.equal(r.move, 0);
  assert.ok(r.value > 0.9);
});

test("more time searches deeper, and a random pick by value stays legal", () => {
  const g = newGame(players(3), { size: 6 }, rng);
  let p = ai.encode(g);
  for (let k = 0; k < 12 || ai.moves(p).length < 4; k++) { const m = ai.moves(p); p = ai.play(p, m[k % m.length]); }
  const quick = search(ai, p, { ...budget(Infinity), maxDepth: 1 }), long = search(ai, p, budget(20000));
  assert.equal(quick.depth, 1);
  assert.ok(long.depth >= 3, `reached depth ${long.depth}`);
  for (let k = 0; k < 20; k++) assert.ok(ai.moves(p).includes(search(ai, p, { ...budget(Infinity), maxDepth: 2, temperature: 0.2 }).move));
});

test("features have a fixed length and stay in a sane range", () => {
  for (let round = 0; round < 50; round++) {
    let g = newGame(players(2 + (round % 5)), { size: 5 + (round % 6), walls: round % 2, shrink: round % 3 === 0 ? 1 : 0 }, rng), p = ai.encode(g);
    for (let step = 0; p.winner === -1 && step < 60; step++) {
      for (let me = 0; me < p.P; me++) {
        const x = ai.features(p, me);
        assert.equal(x.length, ai.FEATURE_NAMES.length);
        for (const v of x) assert.ok(Number.isFinite(v) && v >= -0.01 && v <= 12, `feature ${v}`);
        const e = ai.evaluate(p, me);
        assert.ok(e > -1 && e < 1);
      }
      const m = ai.moves(p);
      p = ai.play(p, m[Math.floor(rand() * m.length)]);
    }
  }
});

test("two players, the pie rule: the first player drops both first blobs, the other picks a colour", () => {
  for (const take of [true, false]) {
    let g = newGame(players(2), { size: 6 }, rng);
    const a = g.turn, b = 1 - a;
    g = play(g, 14).state;
    assert.equal(g.turn, a, "the first player drops again");
    assert.deepEqual(openersFor(g), []);
    assert.equal(canPlay(g, 14), false);
    g = play(g, 21).state;
    assert.equal(g.cells[21].o, b, "the second blob is the other's");
    assert.equal(g.players[b].first, 21);
    assert.equal(g.turn, b);
    assert.deepEqual(openersFor(g).map(r => r.type), ["swap", "keep"]);
    assert.ok(g.cells.every((_, i) => !canPlay(g, i)), "only a colour to pick");
    g = opener(g, take ? "swap" : "keep");
    if (take) {
      assert.equal(g.cells[14].o, b);
      assert.equal(g.cells[21].o, a);
      assert.equal(g.players[b].first, 14);
    } else assert.equal(g.cells[14].o, a);
    assert.equal(g.turn, take ? b : a, "whoever owns the first blob moves");
    assert.deepEqual(openersFor(g), []);
    assert.ok(canPlay(g, 14) && !canPlay(g, 21));
    g = play(g, 14).state;
    assert.deepEqual(openersFor(g), [], "only once");
  }
});

test("three players: dropped on diagonally, you may skip your second turn once", () => {
  let g = newGame(players(3), { size: 6 }, rng);
  const a = g.turn;
  g = play(g, 14).state;          // a at (2,2)
  g = play(g, 21).state;          // next at (3,3): diagonal to a
  g = play(g, 0).state;           // the third far away
  assert.equal(g.turn, a);
  assert.deepEqual(openersFor(g).map(r => r.type), ["skip"]);
  g = opener(g, "skip");
  assert.notEqual(g.turn, a);
  g = play(g, 21).state; g = play(g, 0).state;
  assert.equal(g.turn, a);
  assert.deepEqual(openersFor(g), [], "once only");
  // Whoever dropped diagonally themselves gets nothing.
  let h = newGame(players(3), { size: 6 }, rng);
  h = play(h, 14).state; h = play(h, 21).state; h = play(h, 0).state; h = play(h, 14).state;
  assert.deepEqual(openersFor(h), []);
});
