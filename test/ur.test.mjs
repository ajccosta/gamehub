import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, movable, target, removePlayer, cellOf, offCount, HOME, OFF, PIECES, ROSETTES } from "../src/games/ur/rules.js";
import ur from "../src/games/ur/index.js";

const players = () => [{ name: "A", color: "#000" }, { name: "B", color: "#fff" }];
// A game with seat 0 to move a roll of n, pieces placed as given.
function at(roll, mine = [], theirs = [], turn = 0) {
  const g = newGame(players(), {}, 0);
  const fill = ps => ps.concat(Array(PIECES - ps.length).fill(HOME));
  g.pieces = turn === 0 ? [fill(mine), fill(theirs)] : [fill(theirs), fill(mine)];
  g.turn = turn;
  g.roll = roll;
  return g;
}
const ctx = { mine: [0], you: i => i === 0 };

test("the path: 14 squares on the 3×8 board, nothing in the gap but home and off", () => {
  const cells = new Set();
  for (let p = 1; p <= 14; p++) {
    const { row, col } = cellOf(p);
    assert.ok(!(row === 0 && (col === 4 || col === 5)), `square ${p} in the gap`);
    cells.add(row + ":" + col);
  }
  assert.equal(cells.size, 14);
  assert.deepEqual(ROSETTES.map(cellOf), [{ row: 0, col: 0 }, { row: 1, col: 3 }, { row: 0, col: 6 }]);
  assert.deepEqual([cellOf(HOME), cellOf(OFF)], [{ row: 0, col: 4 }, { row: 0, col: 5 }]);
});

test("rolls are four binary dice, the same for the same state and clock", () => {
  const g = newGame(players(), {}, 12345);
  const seen = new Set();
  for (let now = 0; now < 400; now++) {
    const a = act(g, g.turn, { type: "roll" }, now), b = act(g, g.turn, { type: "roll" }, now);
    assert.deepEqual(a.dice, b.dice);
    assert.equal(a.dice.length, 4);
    assert.equal(a.last.roll, a.dice.reduce((x, y) => x + y));
    seen.add(a.last.roll);
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4]);
  assert.equal(act(g, 1 - g.turn, { type: "roll" }, 1), null, "only the player on turn rolls");
});

test("a roll with no legal move passes the turn", () => {
  let g = newGame(players(), {}, 0), passes = 0, moves = 0;
  for (let now = 1; now < 200; now++) {
    const r = act(g, g.turn, { type: "roll" }, now);
    if (r.last.roll === 0) { assert.ok(r.last.pass); assert.equal(r.turn, 1 - g.turn); assert.equal(r.roll, null); passes++; }
    else { assert.ok(!r.last.pass); assert.equal(r.turn, g.turn); moves++; }
  }
  assert.ok(passes && moves);
  // Blocked by your own pieces: 1 and 2 on the board, a roll of 1 from home and from 1 both land on
  // your own piece, but 2 → 3 is free.
  assert.deepEqual(movable(at(1, [1, 2])), [1]);
  // Everything off but one, which needs an exact roll.
  assert.deepEqual(movable(at(3, [13, 15, 15, 15, 15, 15, 15])), []);
  assert.deepEqual(movable(at(2, [13, 15, 15, 15, 15, 15, 15])), [0]);
});

test("moving: enters from home, can't land on your own piece, needs an exact roll to bear off", () => {
  let g = act(at(2), 0, { type: "move", piece: 3 });
  assert.equal(g.pieces[0][0], 2, "any home piece stands for the first");
  assert.equal(g.turn, 1);
  assert.equal(act(at(1, [1, 2]), 0, { type: "move", piece: 0 }), null);
  assert.equal(act(at(4, [12]), 0, { type: "move", piece: 0 }), null, "12 + 4 overshoots");
  g = act(at(3, [12]), 0, { type: "move", piece: 0 });
  assert.equal(g.pieces[0][0], OFF);
  assert.equal(act(at(null, [3]), 0, { type: "move", piece: 0 }), null, "roll first");
  assert.equal(act(at(2, [3]), 0, { type: "roll" }), null, "already rolled");
});

test("rosettes roll again; the middle one is safe", () => {
  let g = act(at(3, [1]), 0, { type: "move", piece: 0 });
  assert.equal(g.pieces[0][0], 4);
  assert.equal(g.turn, 0, "rosette: same player");
  assert.equal(g.roll, null, "rolls again");
  assert.ok(g.last.again);
  // The opponent sits on the middle rosette (shared square 8): can't land there.
  assert.equal(target(at(2, [6], [8]), 0, 0), -1);
  assert.equal(act(at(2, [6], [8]), 0, { type: "move", piece: 0 }), null);
});

test("landing on an opponent in the middle row sends it home; private lanes never meet", () => {
  let g = act(at(2, [5], [7]), 0, { type: "move", piece: 0 });
  assert.equal(g.pieces[0][0], 7);
  assert.equal(g.pieces[1][0], HOME);
  assert.deepEqual(g.last.hit, [1, 0]);
  // Square 3 is private on both sides: no capture.
  g = act(at(2, [1], [3]), 0, { type: "move", piece: 0 });
  assert.equal(g.pieces[1][0], 3);
  assert.equal(g.last.hit, null);
});

test("bearing off the seventh piece wins", () => {
  const g = act(at(1, [14, 15, 15, 15, 15, 15, 15], [5]), 0, { type: "move", piece: 0 });
  assert.ok(g.done);
  assert.equal(g.winner, 0);
  assert.equal(offCount(g, 0), 7);
  assert.equal(ur.turnOf(g), -1);
  assert.deepEqual(ur.result(g).winners, [0]);
  assert.equal(act(g, 1, { type: "roll" }, 5), null);
});

test("a player leaving hands the other the game", () => {
  const g = removePlayer(at(null, [5], [7]), 1);
  assert.ok(g.done);
  assert.deepEqual(ur.result(g).winners, [0]);
});

test("hub module: status lines and score", () => {
  const g = newGame(players(), {}, 0);
  g.turn = 0;
  assert.match(ur.status(g, ctx), /Your turn: roll/);
  assert.match(ur.status(at(3), ctx), /Rolled 3/);
  assert.match(ur.status(at(null, [], [], 1), ctx), /Waiting for B/);
  assert.equal(ur.score(at(1, [15, 15]), 0), "2/7");
  assert.equal(ur.minPlayers, 2);
  assert.equal(ur.maxPlayers, 2);
});

test("the middle rosette and the last one give another roll too", () => {
  for (const [roll, from, to] of [[2, 6, 8], [1, 13, 14]]) {
    const g = act(at(roll, [from]), 0, { type: "move", piece: 0 });
    assert.deepEqual([g.pieces[0][0], g.turn, g.roll, g.last.again], [to, 0, null, true]);
  }
  assert.equal(act(at(1, [6]), 0, { type: "move", piece: 0 }).turn, 1, "a plain square doesn't");
});

test("the last two squares are private: nobody is sent home there", () => {
  const g = act(at(1, [12], [13]), 0, { type: "move", piece: 0 });
  assert.deepEqual([g.pieces[0][0], g.pieces[1][0], g.last.hit], [13, 13, null]);
});

test("a piece kept off the middle rosette by an opponent has no move", () => {
  const mine = [6, OFF, OFF, OFF, OFF, OFF, OFF];
  assert.deepEqual(movable(at(2, mine, [8])), []);
  assert.deepEqual(movable(at(2, mine)), [0]);
});

test("leaving after rolling: the other wins and the roll is gone", () => {
  const g = removePlayer(at(3, [5], [7]), 0);
  assert.deepEqual([g.done, g.winner, g.roll], [true, 1, null]);
  assert.deepEqual(ur.result(g).winners, [1]);
});
