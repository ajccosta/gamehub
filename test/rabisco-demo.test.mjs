import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act } from "../src/games/rabisco/rules.js";
import { demo, DOODLES } from "../src/games/rabisco/demo.js";
import { LANGS } from "../src/games/rabisco/words.js";
import { makeBoard, validOp, validOps } from "../src/games/rabisco/ink.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
function random(seed) {
  return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
}

test("every doodle is a word in each language and a drawing the rules accept", () => {
  for (const { words, ops } of DOODLES) {
    LANGS.forEach((l, i) => assert.ok(l.words.includes(words[i]), words[i]));
    assert.ok(ops.every(validOp) && validOps(ops), words[0]);
  }
});

test("no fill in a doodle leaks over the whole paper", () => {
  for (const { words, ops } of DOODLES) {
    const board = makeBoard();
    board.show(ops);
    const count = {};
    for (const c of board.px) count[c] = (count[c] || 0) + 1;
    assert.ok(Object.keys(count).length >= 3, words[0]);
    assert.ok(Math.max(...Object.values(count)) < board.px.length * .93, words[0]);
  }
});

test("demo plays whole games by actions alone, as the preview has no tick", () => {
  for (let n = 2; n <= 10; n += 2) for (const lang of [0, 1]) for (const teams of [0, 1]) {
    const rand = random(n * 77 + lang), drawings = new Set();
    let g = newGame(players(n), { lang, teams }, 5000 + n), now = 5000 + n, moves = 0, refused = 0;
    while (!g.done) {
      assert.ok(++moves < 5000, "never ended");
      const m = demo(g, rand);
      assert.ok(m, "demo gave no move in a running game");
      const next = act(g, m.seat, m.action, now += 1000);
      if (!next) { assert.ok(++refused < 25, `${JSON.stringify(m)} refused in ${g.phase}`); continue; }
      refused = 0;
      g = next;
      if (g.phase === "reveal") { drawings.add(g.word); assert.ok(g.ops.length > 2 && g.got.length === (g.teams ? 1 : n - 1)); }
    }
    assert.ok(drawings.size > 1);
    assert.equal(demo(g, rand), null);
  }
});
