import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, takes, placeScore, bonuses, colAt, N, FIRST, TO_FLOOR } from "../src/games/azulem/rules.js";
import { ai } from "../src/games/azulem/ai.js";
import { search } from "../src/ai/search.js";
import azulem from "../src/games/azulem/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const sum = a => a.reduce((x, y) => x + y, 0);
const zeros = () => Array(N).fill(0);
const wall = rows => rows.map(r => [...r].map(ch => ch === "#" ? 1 : 0));
// Every tile in the game: bag, lid, plates, centre, lines, floors and walls hold 100 between them.
function tiles(g) {
  let n = sum(g.bag) + sum(g.lid) + sum(g.centre) + sum(g.factories.map(sum));
  for (const b of g.boards) n += sum(b.lines.map(l => l.n)) + b.floor.filter(c => c !== FIRST).length + sum(b.wall.map(sum));
  return n;
}
// A game with a market of our own: plates as [counts], the centre as counts.
function market(g, factories, centre = zeros(), marker = true) {
  Object.assign(g, { factories, centre, marker });
  return g;
}

test("plates per player count, four tiles each, from a bag of 100", () => {
  for (const [n, f] of [[2, 5], [3, 7], [4, 9]]) {
    const g = newGame(players(n), {}, 17);
    assert.equal(g.factories.length, f);
    assert.ok(g.factories.every(x => sum(x) === 4));
    assert.equal(sum(g.bag), 100 - 4 * f);
    assert.equal(tiles(g), 100);
  }
  assert.deepEqual(newGame(players(3), {}, 5), newGame(players(3), {}, 5), "same seed, same deal");
});

test("taking from a plate: the rest slide to the centre, extra tiles fall to the floor", () => {
  const g = market(newGame(players(2), {}, 1), [[3, 1, 0, 0, 0], [0, 0, 4, 0, 0], ...Array(3).fill(zeros())]);
  const s = act(g, 0, { t: "take", from: 0, c: 0, line: 1 }, 0);
  assert.deepEqual(s.boards[0].lines[1], { c: 0, n: 2 });
  assert.deepEqual(s.boards[0].floor, [0]);
  assert.deepEqual(s.centre, [0, 1, 0, 0, 0]);
  assert.deepEqual(s.factories[0], zeros());
  assert.equal(s.turn, 1);
  assert.equal(tiles(s), tiles(g));
});

test("the first take from the centre carries the marker, and its taker starts the next round", () => {
  const g = market(newGame(players(2), {}, 1), Array(5).fill(zeros()), [0, 0, 2, 1, 0]);
  const s = act(g, 0, { t: "take", from: -1, c: 2, line: 4 }, 0);
  assert.deepEqual(s.boards[0].floor, [FIRST]);
  assert.equal(s.marker, false);
  const t = act(s, 1, { t: "take", from: -1, c: 3, line: 0 }, 0);
  assert.equal(t.round, 2, "the market emptied: a new round");
  assert.equal(t.turn, 0, "the marker's holder starts");
  assert.equal(t.boards[0].score, 0, "a lost point never goes below 0");
  assert.equal(t.boards[1].score, 1, "a lone tile on the wall scores 1");
  assert.equal(t.boards[1].wall[0][colAt(0, 3)], 1);
  assert.ok(t.marker);
  assert.ok(t.factories.every(f => sum(f) === 4));
  assert.equal(tiles(t), tiles(g));
});

test("lines take one colour, never one already on that wall row; bad takes are refused", () => {
  const g = market(newGame(players(2), {}, 1), [[2, 2, 0, 0, 0], ...Array(4).fill(zeros())]);
  g.boards[0].lines[2] = { c: 1, n: 1 };
  g.boards[0].wall[3][colAt(3, 0)] = 1;
  for (const a of [{ line: 2, c: 0 }, { line: 3, c: 0 }, { line: 1, c: 4 }, { line: 6, c: 0 }])
    assert.equal(act(g, 0, { t: "take", from: 0, ...a }, 0), null, JSON.stringify(a));
  assert.equal(act(g, 1, { t: "take", from: 0, c: 0, line: 0 }, 0), null, "not your turn");
  assert.ok(act(g, 0, { t: "take", from: 0, c: 1, line: 2 }, 0));
  assert.ok(act(g, 0, { t: "take", from: 0, c: 0, line: TO_FLOOR }, 0));
  const lines = takes(g).filter(x => x.c === 0 && x.line < N).map(x => x.line);
  assert.deepEqual(lines, [0, 1, 4]);
});

test("a wall tile scores its row and column runs", () => {
  const w = wall(["##.##", "..#..", "..#..", ".....", "....."]);
  w[0][2] = 1;
  assert.equal(placeScore(w, 0, 2), 5 + 3);
  assert.equal(placeScore(wall(["#....", ".....", ".....", ".....", "....."]), 0, 0), 1);
  const full = wall(["#####", "#....", "#....", "#....", "#...."]);
  assert.deepEqual(bonuses(full), { rows: 1, cols: 1, colours: 0, points: 9 });
});

test("a completed row ends the game after the round, with bonuses and the tie-break", () => {
  const g = market(newGame(players(2), {}, 1), [[0, 0, 0, 0, 1], ...Array(4).fill(zeros())], zeros(), false);
  const b = g.boards[0];
  b.wall[0] = [1, 1, 1, 1, 0];
  const c = 4 - 0;   // the colour for row 0, column 4
  assert.equal(colAt(0, c), 4);
  const s = act(g, 0, { t: "take", from: 0, c, line: 0 }, 0);
  assert.ok(s.done);
  assert.equal(s.boards[0].score, 5 + 2);
  assert.deepEqual(s.winners, [0]);
  assert.deepEqual(azulem.result(s).winners, [0]);
  assert.equal(azulem.turnOf(s), -1);
  assert.equal(act(s, 1, { t: "take", from: -1, c: 0, line: 0 }, 0), null);
});

test("a player leaving is skipped; the last one left wins", () => {
  const g = newGame(players(3), {}, 9);
  const s = azulem.removePlayer(g, 0);
  assert.equal(s.turn, 1);
  const t = azulem.removePlayer(s, 2);
  assert.ok(t.done);
  assert.deepEqual(t.winners, [1]);
});

test("the computer fills a line exactly rather than spill onto the floor", () => {
  // The last three tiles of the round: on line 3 they all go up, on lines 1 and 2 some fall.
  const g = market(newGame(players(2), {}, 1), [[0, 3, 0, 0, 0], ...Array(4).fill(zeros())], zeros(), false);
  for (const b of g.boards) b.score = 10;   // so the floor's points aren't lost below 0 anyway
  const pos = ai.encode(g), r = search(ai, pos, { ...budget(Infinity), maxDepth: 2 }), a = ai.action(r.move, pos);
  assert.deepEqual([a.from, a.c, a.line], [0, 1, 2]);
  assert.equal(ai.moveOf(a, pos), r.move);
  assert.ok(act(g, 0, a, 0));
});

test("a three-player game against the computer stays whole", () => {
  let g = newGame(players(3), {}, 123), moves = 0;
  while (!g.done) {
    assert.ok(++moves < 400);
    const pos = ai.encode(g), r = search(ai, pos, { nodes: 300 });
    g = act(g, g.turn, ai.action(r.move, pos), 0);
    assert.equal(tiles(g), 100);
  }
  assert.ok(g.winners.length >= 1);
});

test("level on points: the most complete rows wins, and level on those too they share it", () => {
  // Seat 0 completes a row with the last tile, scoring 5 for its length and 2 for it.
  const end = (score, rows) => {
    const g = market(newGame(players(2), {}, 1), [[0, 0, 0, 0, 1], ...Array(4).fill(zeros())], zeros(), false);
    g.boards[0].wall[0] = [1, 1, 1, 1, 0];
    g.boards[1].score = score;
    if (rows) g.boards[1].wall[0] = [1, 1, 1, 1, 1];
    const s = act(g, 0, { t: "take", from: 0, c: 4, line: 0 }, 0);
    assert.ok(s.done);
    assert.deepEqual(s.boards.map(b => b.score), [7, 7]);
    return s.winners;
  };
  assert.deepEqual(end(7, false), [0]);
  assert.deepEqual(end(5, true), [0, 1]);
});

test("whoever left with a complete row doesn't end the game, nor start the next round with the marker", () => {
  const g = market(newGame(players(3), {}, 1), [[0, 0, 0, 0, 1], ...Array(6).fill(zeros())], zeros(), false);
  g.boards[1].wall[0] = [1, 1, 1, 1, 1];
  g.boards[1].floor = [FIRST];
  g.players[1].out = true;
  const s = act(g, 0, { t: "take", from: 0, c: 4, line: 0 }, 0);
  assert.ok(!s.done);
  assert.equal(s.round, 2);
  assert.equal(s.turn, 2, "the next one still playing starts");
});

test("the marker finds room on a full floor: the last tile there makes way", () => {
  const g = market(newGame(players(2), {}, 1), [[4, 0, 0, 0, 0], ...Array(4).fill(zeros())], [0, 0, 2, 1, 0]);
  g.boards[0].floor = [0, 0, 0, 0, 0, 0, 1];
  g.lid = zeros();
  const s = act(g, 0, { t: "take", from: -1, c: 2, line: TO_FLOOR }, 0);
  assert.deepEqual(s.boards[0].floor, [0, 0, 0, 0, 0, 0, FIRST]);
  assert.deepEqual(s.lid, [0, 1, 2, 0, 0], "it goes in the lid with the tiles taken");
});
