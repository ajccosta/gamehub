import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, removePlayer, options, HEIGHTS, COLS, claimsOf } from "../src/games/cantanhede/rules.js";
import { ai, rollEdge } from "../src/games/cantanhede/ai.js";
import { search } from "../src/ai/search.js";
import cantanhede from "../src/games/cantanhede/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game with seat 0 to move, these runners and dice, and markers set by `pos` ({seat: {col: h}}).
function at({ n = 2, dice = null, runners = {}, pos = {}, claimed = {}, target = 3 } = {}) {
  const g = newGame(players(n), { target }, 0);
  g.turn = 0; g.dice = dice; g.runners = runners;
  for (const [s, o] of Object.entries(pos)) Object.assign(g.pos[s], o);
  Object.assign(g.claimed, claimed);
  return g;
}
const ctx = { mine: [0], you: i => i === 0 };

test("a roll offers each pairing's two sums", () => {
  assert.deepEqual(options(at(), [1, 2, 3, 4]), [[3, 7], [4, 6], [5, 5]]);
  assert.deepEqual(options(at(), [6, 6, 6, 6]), [[12, 12]], "double 12 climbs it twice");
});

test("the third runner: two new sums that don't fit together are separate choices", () => {
  const g = at({ runners: { 7: 1, 8: 1 } });
  const opts = options(g, [1, 2, 3, 4]);
  assert.ok(opts.every(o => new Set(o.filter(c => !(c in g.runners))).size <= 1), "never a fourth runner");
  assert.ok(opts.some(o => o.length === 2 && o.includes(7)), "an old runner and a new one together");
  assert.ok(opts.some(o => o.length === 1 && o[0] === 4), "4 alone");
  assert.ok(opts.some(o => o.length === 1 && o[0] === 6), "6 alone");
  const full = at({ runners: { 7: 1, 8: 1, 9: 1 } });
  assert.deepEqual(options(full, [1, 1, 1, 1]), [], "all runners out on other columns: bust");
});

test("claimed and topped columns can't move; the same sum twice climbs two", () => {
  assert.deepEqual(options(at({ claimed: { 2: 1 } }), [1, 1, 1, 1]), []);
  assert.deepEqual(options(at({ runners: { 2: 2 } }), [1, 1, 1, 1]), [[2]], "one step left on 2");
  const g = act(at({ dice: [3, 5, 2, 6] }), 0, { type: "pick", i: options(at(), [3, 5, 2, 6]).findIndex(o => o.join() === "8,8") });
  assert.deepEqual(g.runners, { 8: 2 });
});

test("rolls come from the seed and the clock, the same on every device", () => {
  const a = act(at(), 0, { type: "roll" }, 12345), b = act(at(), 0, { type: "roll" }, 12345);
  assert.deepEqual(a, b);
  const rolls = new Set();
  for (let t = 0; t < 40; t++) { const r = act(at(), 0, { type: "roll" }, t * 977); rolls.add(JSON.stringify(r.dice || r.last.dice)); }
  assert.ok(rolls.size > 20, "rolls differ with the clock");
});

test("a bust loses the turn's climb and passes the dice", () => {
  const g = at({ runners: { 7: 3, 8: 2, 9: 1 }, pos: { 0: { 7: 1 } } });
  let t = 0, r;
  do r = act(g, 0, { type: "roll" }, ++t); while (r.last.type !== "bust");
  assert.equal(r.turn, 1); assert.deepEqual(r.runners, {}); assert.equal(r.pos[0][7], 1); assert.equal(r.dice, null);
  assert.deepEqual(r.last.runners, { 7: 3, 8: 2, 9: 1 });
  assert.match(cantanhede.status(r, ctx), /You bust on/);
});

test("stopping keeps the climb, claims a topped column and clears it of others", () => {
  const g = at({ runners: { 2: 3, 7: 4 }, pos: { 1: { 2: 2, 7: 5 } } });
  const r = act(g, 0, { type: "stop" });
  assert.equal(r.pos[0][7], 4); assert.equal(r.claimed[2], 0); assert.equal(r.pos[1][2], 0); assert.equal(r.pos[1][7], 5);
  assert.deepEqual(r.last.won, [2]); assert.equal(r.turn, 1); assert.equal(r.done, false);
  assert.match(cantanhede.status(r, ctx), /You claimed 2/);
  assert.equal(cantanhede.score(r, 0), "1/3");
});

test("claiming the target number of columns wins", () => {
  const g = at({ target: 2, claimed: { 3: 0 }, runners: { 12: 3 } });
  const r = act(g, 0, { type: "stop" });
  assert.equal(r.done, true); assert.equal(r.winner, 0); assert.equal(cantanhede.turnOf(r), -1);
  assert.equal(claimsOf(r, 0), 2);
  assert.deepEqual(cantanhede.result(r).winners, [0]);
  assert.equal(act(r, 1, { type: "roll" }), null);
});

// Four players going for four columns, with only column 2 left and seat 0 about to claim it.
const lastColumn = owners => at({ n: 4, target: 4, runners: { 2: 3 }, claimed: Object.fromEntries(owners.map((s, i) => [i + 3, s])) });

test("every column claimed short of the target: the most columns wins, ties shared", () => {
  const g = lastColumn([0, 0, 1, 1, 1, 2, 2, 2, 3, 3]), r = act(g, 0, { type: "stop" });
  assert.equal(r.done, true); assert.equal(r.winner, -1); assert.equal(cantanhede.turnOf(r), -1);
  assert.deepEqual(cantanhede.result(r).winners, [0, 1, 2]);
  assert.match(cantanhede.result(r).lines[3], /^P3/, "the one who didn't win comes last");
  assert.equal(act(r, 1, { type: "roll" }), null);
  // Someone who left doesn't count, however much they claimed.
  const left = lastColumn([0, 0, 1, 1, 1, 2, 2, 3, 3, 1]);
  left.players[1].out = true;
  assert.equal(act(left, 0, { type: "stop" }).winner, 0);
});

test("a game saved with every column claimed ends on its next roll", () => {
  const g = at({ n: 4, target: 4, claimed: Object.fromEntries(COLS.map((c, i) => [c, i % 4])) });
  assert.deepEqual(cantanhede.result(act(g, 0, { type: "roll" }, 5)).winners, [0, 1, 2]);
});

test("the computer sees the same ending as the rules", () => {
  const g = lastColumn([0, 0, 1, 1, 1, 2, 2, 2, 3, 3]), p = ai.play(ai.encode(g), ai.moveOf({ type: "stop" }));
  assert.equal(ai.turn(p), -1);
  assert.deepEqual(p.won, ai.encode(act(g, 0, { type: "stop" })).won);
  assert.ok(ai.result(p, 0) > ai.result(p, 3), "a shared win beats a loss");
  assert.equal(ai.result(p, 3), -1);
});

test("refused actions", () => {
  const g = at();
  assert.equal(act(g, 1, { type: "roll" }), null, "not your turn");
  assert.equal(act(g, 0, { type: "stop" }), null, "nothing to keep");
  assert.equal(act(g, 0, { type: "pick", i: 0 }), null, "no dice");
  assert.equal(act(g, 0, { type: "toString" }), null);
  assert.equal(act(at({ dice: [1, 2, 3, 4] }), 0, { type: "roll" }), null, "pick first");
  assert.equal(act(at({ dice: [1, 2, 3, 4] }), 0, { type: "pick", i: 9 }), null);
  assert.equal(act(at({ dice: [1, 2, 3, 4], runners: { 7: 1 } }), 0, { type: "stop" }), null, "pick before stopping");
});

test("a player who leaves takes their markers; the last one left wins", () => {
  let g = at({ n: 3, pos: { 0: { 7: 4 } }, runners: { 6: 2 } });
  g = removePlayer(g, 0);
  assert.equal(g.players[0].out, true); assert.equal(g.pos[0][7], 0); assert.equal(g.turn, 1); assert.deepEqual(g.runners, {});
  g = removePlayer(g, 2);
  assert.equal(g.done, true); assert.equal(g.winner, 1);
});

test("the computer claims a column when the pick tops it", () => {
  const g = at({ dice: [1, 1, 3, 4], runners: { 2: 2 }, pos: { 1: { 6: 10, 7: 12, 8: 10 } } });
  const p = ai.encode(g), r = search(ai, p, budget(20000));
  assert.deepEqual(ai.action(r.move, p).type, "pick");
  assert.ok(p.opts[ai.action(r.move, p).i].includes(2), "takes the 2 to the top");
});

test("the computer stops with a big climb at stake and rolls on with little", () => {
  const big = at({ runners: { 4: 6, 10: 6, 11: 4 }, pos: { 1: { 6: 5 } } });
  let p = ai.encode(big);
  assert.ok(rollEdge(p) < 0);
  assert.deepEqual(ai.action(search(ai, p, budget(20000)).move, p), { type: "stop" });
  const small = at({ runners: { 7: 1 } });
  p = ai.encode(small);
  assert.ok(rollEdge(p) > 0);
  assert.deepEqual(ai.action(search(ai, p, budget(20000)).move, p), { type: "roll" });
});

test("the rules text, settings and heights are sound", () => {
  assert.equal(COLS.length, 11);
  for (const c of COLS) assert.equal(HEIGHTS[c], HEIGHTS[14 - c]);
  assert.ok(cantanhede.rules.length >= 3);
  assert.equal(cantanhede.newGame(players(4), {}, 1).target, 3);
});

test("one stop can claim two columns, and win with them", () => {
  const g = act(at({ target: 2, runners: { 2: 3, 12: 3 } }), 0, { type: "stop" });
  assert.deepEqual(g.last.won, [2, 12]);
  assert.equal(claimsOf(g, 0), 2);
  assert.ok(g.done);
  assert.deepEqual(cantanhede.result(g).winners, [0]);
});

test("a column claimed by someone who left stays claimed", () => {
  const g = removePlayer(at({ n: 3, claimed: { 7: 1 } }), 1, 0);
  assert.equal(g.claimed[7], 1);
  assert.deepEqual(options(g, [3, 4, 3, 4]), [[6, 8]]);
});

test("leaving out of turn: whoever is climbing goes on with the same roll", () => {
  const g = removePlayer(at({ n: 3, dice: [1, 2, 3, 4], runners: { 8: 2 } }), 2, 0);
  assert.equal(g.turn, 0);
  assert.deepEqual(g.dice, [1, 2, 3, 4]);
  assert.deepEqual(g.runners, { 8: 2 });
  assert.ok(act(g, 0, { type: "pick", i: 0 }, 0));
});
