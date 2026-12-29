import { test } from "node:test";
import assert from "node:assert/strict";
import {
  newGame, play, settle, advance, neighbors, links, counts, canPlay, removePlayer, MODS, SHRINK_ROUNDS,
  clockLeft, retime, randomStarts, readSettings, autoSize, colorFor, SETTINGS,
} from "../src/games/chainpop/rules.js";
import { describeSettings } from "../src/settings.js";

const seats = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: colorFor(i) }));

// A game with turn fixed at 0 and the given blobs already placed ({cell: [owner, dots]}), without
// the two-player pie rule (chainpop-ai.test.mjs tests that).
function setup(n, settings, blobs = {}) {
  const g = newGame(seats(n), settings);
  g.turn = 0;
  g.pie = 0;
  for (const [cell, [o, dots]] of Object.entries(blobs)) {
    g.cells[cell] = { o, n: dots };
    g.players[o].moved = true;
  }
  return g;
}

const adjacent = (size, a, b) => neighbors(size, a).includes(b);

test("autoSize: table for 2-8 players, formula fallback outside it", () => {
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map(autoSize), [6, 6, 7, 7, 8, 8, 8]);
  assert.equal(autoSize(1), 5);
  assert.equal(autoSize(10), 9);
  assert.equal(autoSize(100), 15);
});

test("newGame: empty board, auto size, nobody has moved", () => {
  const g = newGame(seats(2), {});
  assert.equal(g.size, autoSize(2));
  assert.equal(g.cells.length, g.size * g.size);
  assert.ok(g.cells.every(c => c.o === -1 && c.n === 0));
  assert.deepEqual(g.players.map(p => [p.name, p.moved, p.out]), [["P0", false, false], ["P1", false, false]]);
  assert.equal(g.popAt, 4);
  assert.equal(g.winner, -1);
  assert.equal(g.seq, 0);
  assert.equal(g.clock, null);
  assert.ok(g.turn === 0 || g.turn === 1);
});

test("newGame: explicit size and invalid settings fall back to defaults", () => {
  assert.equal(newGame(seats(2), { size: 9 }).size, 9);
  const st = readSettings({ size: 99, popAt: 9, clock: 7, inc: 4, randomStart: 2 });
  assert.deepEqual(st, { size: 0, popAt: 4, clock: 0, inc: 0, randomStart: 0, walls: 0, bombs: 0, gold: 0, fort: 0, wrap: 0, shrink: 0 });
  assert.equal(readSettings({ bombs: 2, wrap: 1, fort: 5 }).bombs, 2);
  assert.equal(readSettings({ bombs: 2, wrap: 1, fort: 5 }).fort, 0);
});

test("newGame: the first player is random", () => {
  const seen = new Set();
  for (let k = 0; k < 300; k++) seen.add(newGame(seats(3), {}).turn);
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
});

test("first move drops a blob one short of popping, then only own blobs are playable", () => {
  const g = setup(2, { size: 5 });
  const r = play(g, 12);
  assert.deepEqual(r.state.cells[12], { o: 0, n: 3 });
  assert.equal(r.state.turn, 1);
  assert.equal(r.state.seq, 1);
  assert.equal(r.state.last, 12);
  // P1 has not moved yet: any empty square, but not P0's blob.
  assert.equal(canPlay(r.state, 12), false);
  assert.equal(canPlay(r.state, 0), true);
  const r2 = play(r.state, 0);
  assert.equal(canPlay(r2.state, 12), true);         // P0's turn: own blob
  assert.equal(canPlay(r2.state, 1), false);         // P0 has moved: no empty squares
  assert.equal(play(r2.state, 1), null);
  assert.equal(g.cells[12].o, -1, "play() does not mutate its input");
});

test("chain reaction: bursts spread, capture and chain until a player is wiped out", () => {
  // 4×4. P0 owns corner 0 (3 dots), P1 owns 1 (3 dots) and 15 (1 dot).
  const g = setup(2, { size: 4 }, { 0: [0, 3], 1: [1, 3], 15: [1, 1] });
  const r = play(g, 0);
  // Wave 0: cell 0 reaches 4. Wave 1: 0 bursts into 1 and 4; cell 1 is captured at 4.
  // Wave 2: 1 bursts into 0, 2 and 5.
  assert.equal(r.waves.length, 3);
  assert.deepEqual(r.waves[1].burst, [0]);
  assert.deepEqual(r.waves[2].burst, [1]);
  const c = r.state.cells;
  assert.deepEqual([c[0], c[1], c[2], c[4], c[5]], [{ o: 0, n: 1 }, { o: -1, n: 0 }, { o: 0, n: 1 }, { o: 0, n: 1 }, { o: 0, n: 1 }]);
  assert.deepEqual(c[15], { o: 1, n: 1 });
  assert.deepEqual(counts(r.state), [4, 1]);
  assert.equal(r.state.winner, -1);
  assert.equal(r.state.turn, 1);
});

test("chain reaction that takes the last enemy blob wins the game", () => {
  const g = setup(2, { size: 4 }, { 0: [0, 3], 1: [1, 3] });
  const r = play(g, 0);
  assert.equal(r.state.players[1].out, true);
  assert.equal(r.state.winner, 0);
  assert.equal(r.state.turn, 0, "turn does not advance once the game is won");
});

for (let popAt = 2; popAt <= 8; popAt++) {
  test(`pops at ${popAt}: dots thrown per neighbour and dots kept`, () => {
    // 5×5, centre cell 12 ready to pop; P1 parked far away in a corner.
    const g = setup(2, { size: 5, popAt }, { 12: [0, popAt - 1], 0: [1, 1] });
    assert.equal(g.popAt, popAt);
    const r = play(g, 12);
    const per = popAt >= 8 ? 2 : 1;
    const kept = popAt - Math.min(popAt, 4 * per);
    assert.equal(r.waves.length, 2, "a single burst, no chain");
    assert.deepEqual(r.state.cells[12], kept ? { o: 0, n: kept } : { o: -1, n: 0 });
    for (const k of [7, 11, 13, 17]) assert.deepEqual(r.state.cells[k], { o: 0, n: per });
    assert.deepEqual(r.state.cells[0], { o: 1, n: 1 });
  });

  test(`pops at ${popAt}: first blob starts one dot short`, () => {
    const g = setup(2, { popAt });
    assert.equal(play(g, 0).state.cells[0].n, popAt - 1);
  });
}

test("pops at 8: extra dots stay behind when a blob overflows", () => {
  // 9 dots on the centre: spends 8 (2 per neighbour), keeps 1.
  const g = setup(2, { size: 5, popAt: 8 }, { 12: [0, 8], 0: [1, 1] }); // play() adds one more -> 9
  const r = play(g, 12);
  assert.deepEqual(r.state.cells[12], { o: 0, n: 1 });
});

test("random starts are never adjacent", () => {
  for (let size = 4; size <= 15; size++) {
    for (let players = 2; players <= Math.min(10, Math.ceil(size * size / 2)); players++) {
      for (let k = 0; k < 5; k++) {
        const s = randomStarts(size, players);
        if (!s) continue;
        assert.equal(s.length, players);
        assert.equal(new Set(s).size, players);
        for (const a of s) {
          assert.ok(a >= 0 && a < size * size);
          for (const b of s) assert.ok(!adjacent(size, a, b), `${a} and ${b} adjacent on ${size}×${size}`);
        }
      }
    }
  }
});

test("random starts: newGame places one blob per player, one dot short, all marked as moved", () => {
  for (let k = 0; k < 50; k++) {
    const g = newGame(seats(4), { randomStart: 1, popAt: 5 });
    const owned = g.cells.map((c, i) => [c, i]).filter(([c]) => c.o >= 0);
    assert.equal(owned.length, 4);
    assert.deepEqual(owned.map(([c]) => c.o).sort(), [0, 1, 2, 3]);
    assert.ok(owned.every(([c]) => c.n === 4));
    assert.ok(g.players.every(p => p.moved));
    for (const [, a] of owned) for (const [, b] of owned) assert.ok(!adjacent(g.size, a, b));
  }
});

test("random starts: impossible layouts fall back to choosing squares", () => {
  // A 4×4 board fits at most 8 non-adjacent cells.
  assert.equal(randomStarts(4, 9), null);
  const g = newGame(seats(9), { size: 4, randomStart: 1 });
  assert.ok(g.cells.every(c => c.o === -1));
  assert.ok(g.players.every(p => !p.moved));
});

test("removePlayer clears the seat, passes the turn, and can decide the game", () => {
  const g = setup(3, { size: 5 }, { 0: [0, 2], 6: [1, 3], 7: [1, 1], 24: [2, 2] });
  g.turn = 1;
  const s = removePlayer(g, 1);
  assert.equal(s.players[1].out, true);
  assert.ok(s.cells.every(c => c.o !== 1));
  assert.deepEqual(s.cells[6], { o: -1, n: 0 });
  assert.equal(s.turn, 2);
  assert.equal(s.seq, g.seq + 1);
  assert.equal(s.last, -1);
  assert.equal(s.winner, -1);
  assert.equal(g.players[1].out, false, "input is not mutated");

  assert.equal(removePlayer(s, 1), s, "removing an out player is a no-op");
  const end = removePlayer(s, 2);
  assert.equal(end.winner, 0);
  assert.equal(removePlayer(end, 0), end, "no changes after the game is over");
});

test("removePlayer of someone not on turn keeps the turn", () => {
  const g = setup(3, { size: 5 }, { 0: [0, 2], 6: [1, 3], 24: [2, 2] });
  const s = removePlayer(g, 2);
  assert.equal(s.turn, 0);
});

test("settle and advance: an unmoved player with no empty square is knocked out", () => {
  const g = setup(3, { size: 4 });
  g.cells.forEach((c, i) => { c.o = i % 2; c.n = 1; });
  g.players[0].moved = g.players[1].moved = true;
  g.turn = 1;
  advance(g);
  assert.equal(g.players[2].out, true);
  assert.equal(g.turn, 0);
  assert.equal(settle(g), false);
});

test("clock: the player on turn is charged from turnAt; others are not", () => {
  const g = setup(2, { size: 5, clock: 60, inc: 2 });
  assert.deepEqual(g.clock, { left: [60000, 60000], inc: 2000, turnAt: 0 });
  g.clock.turnAt = 1000;
  assert.equal(clockLeft(g, 0, 11000), 50000);
  assert.equal(clockLeft(g, 1, 11000), 60000);
  assert.equal(clockLeft(g, 0, 500), 60000, "a turn starting in the future has not cost anything yet");
  assert.equal(clockLeft(g, 0, 1e9), 0, "never negative");
  assert.equal(clockLeft(setup(2, {}), 0, 5000), null, "no clock");
});

test("clock: retime charges the mover, adds the increment, and restarts at startAt", () => {
  const g = setup(2, { size: 5, clock: 60, inc: 2 });
  g.clock.turnAt = 1000;
  const r = play(g, 12);
  const next = retime(g, r.state, 0, 11000, 11500);
  assert.equal(next.clock.left[0], 50000 + 2000);
  assert.equal(next.clock.left[1], 60000);
  assert.equal(next.clock.turnAt, 11500);
  assert.equal(clockLeft(next, 1, 11400), 60000, "P1's clock waits for the animation");
  assert.equal(clockLeft(next, 1, 12500), 59000);
});

test("clock: a knock-out (no mover) only restarts the clock when the turn changes", () => {
  const g = setup(3, { size: 5, clock: 30 }, { 0: [0, 1], 6: [1, 1], 24: [2, 1] });
  g.clock.turnAt = 1000;
  const sameTurn = retime(g, removePlayer(g, 2), null, 5000, 5000);
  assert.equal(sameTurn.clock.turnAt, 1000);
  assert.deepEqual(sameTurn.clock.left, [30000, 30000, 30000]);
  const moved = retime(g, removePlayer(g, 0), null, 5000, 5000);
  assert.equal(moved.turn, 1);
  assert.equal(moved.clock.turnAt, 5000);
});

// The hub-facing module: actions, clocks on the host's `now`, and flagging through tick.
import chainpop from "../src/games/chainpop/index.js";

test("hub module: only the player on turn pops, and the next clock starts after the animation", () => {
  let g = chainpop.newGame(seats(2), { clock: 60 }, 1000);
  g.turn = 0;
  g.pie = 0;
  assert.equal(chainpop.act(g, 1, { type: "pop", cell: 0 }, 2000), null);
  assert.equal(chainpop.act(g, 0, { type: "nonsense" }, 2000), null);
  const next = chainpop.act(g, 0, { type: "pop", cell: 0 }, 2000);
  assert.equal(next.turn, 1);
  assert.equal(next.clock.left[0], 59000);
  assert.ok(next.clock.turnAt > 2000, "starts once the move has animated");
  assert.equal(chainpop.clock(next, 1, next.clock.turnAt + 5000), 55000);
});

test("hub module: tick knocks out a player whose clock ran out", () => {
  const g = chainpop.newGame(seats(3), { clock: 30 }, 0);
  g.turn = 0;
  assert.equal(chainpop.tick(g, 29000), null);
  const next = chainpop.tick(g, 31000);
  assert.ok(next.players[0].out && next.players[0].flagged);
  assert.equal(chainpop.note(next, 0), "out of time");
  assert.equal(chainpop.clock(next, 0, 31000), 0);
  assert.notEqual(next.turn, 0);
  assert.equal(chainpop.tick(chainpop.newGame(seats(2), {}, 0), 1e9), null, "no clock, no flag");
});

test("hub module: result once one player is left", () => {
  const g = chainpop.newGame(seats(2), {}, 0);
  assert.equal(chainpop.result(g), null);
  const done = chainpop.removePlayer(g, 0, 0);
  assert.deepEqual(chainpop.result(done), { winners: [1] });
  assert.equal(chainpop.turnOf(done), -1);
});

// Modifiers. `mods` switches them on for a hand-built board; terrain is placed by hand too.
function modded(n, mods, blobs = {}, terrain = {}) {
  const g = setup(n, { size: 5 }, blobs);
  g.mods = mods;
  for (const [cell, t] of Object.entries(terrain)) g.cells[cell].t = t;
  return g;
}

test("modifiers: each one is a lobby setting in the Modifiers group, and they combine", () => {
  for (const m of MODS) assert.ok(readSettings({ [m.key]: 1 })[m.key] === 1, m.key);
  const all = Object.fromEntries(MODS.map(m => [m.key, 1]));
  const g = newGame(seats(3), { ...all, size: 8, randomStart: 1 });
  assert.deepEqual(Object.keys(g.mods).sort(), MODS.map(m => m.key).sort());
  assert.ok(g.cells.some(c => c.t === "rock") && g.cells.some(c => c.t === "bomb"));
  assert.equal(g.cells.filter(c => c.t === "gold").length, 1);
  assert.ok(g.cells.every(c => !(c.t && c.o >= 0)), "random starts avoid terrain");
  assert.deepEqual(newGame(seats(2), {}).mods, {});
});

test("walls: no playing on rock, and bursts lose the dots thrown at it", () => {
  const g = modded(2, { walls: 1 }, { 6: [0, 3], 20: [1, 1] }, { 7: "rock" });
  assert.equal(canPlay(g, 7), false);
  assert.ok(!links(g, 6).includes(7));
  const s = play(g, 6).state;
  assert.equal(s.cells[7].o, -1);
  assert.equal(s.cells[7].n, 0);
  assert.equal(s.cells[1].o, 0);
});

test("wraparound: a burst on the edge lands on the far side", () => {
  const g = modded(2, { wrap: 1 }, { 0: [0, 3], 12: [1, 1] });
  assert.deepEqual(links(g, 0).sort((a, b) => a - b), [1, 4, 5, 20]);
  const s = play(g, 0).state;
  assert.equal(s.cells[4].o, 0);
  assert.equal(s.cells[20].o, 0);
});

test("bombs: a hit bomb takes the 8 cells around it and is used up", () => {
  const g = modded(2, { bombs: 1 }, { 0: [0, 3], 24: [1, 1] }, { 1: "bomb" });
  const r = play(g, 0);
  const s = r.state;
  assert.equal(s.cells[1].t, undefined);
  for (const k of [0, 2, 5, 6, 7]) assert.equal(s.cells[k].o, 0, "cell " + k);
  assert.ok(r.waves.some(w => w.boom && w.boom.includes(1)));
});

test("fortresses: a blob one dot from bursting only loses a dot", () => {
  const g = modded(2, { fort: 1 }, { 6: [0, 3], 7: [1, 3], 5: [1, 1] });
  const s = play(g, 6).state;
  assert.deepEqual(s.cells[7], { o: 1, n: 2 });
  assert.deepEqual(s.cells[5], { o: 0, n: 2 }, "small blobs are still taken");
});

test("golden square: its owner gets a dot when their turn starts, never enough to burst", () => {
  const g = modded(2, { gold: 1 }, { 0: [0, 1], 12: [1, 1] }, { 12: "gold" });
  let s = play(g, 0).state;
  assert.equal(s.turn, 1);
  assert.equal(s.cells[12].n, 2);
  s.cells[12].n = 3;
  s.turn = 0;
  s = play(s, 0).state;
  assert.equal(s.cells[12].n, 3);
});

test("shrinking board: the outer ring turns to rock on schedule", () => {
  const g = newGame(seats(2), { size: 6, shrink: 1 });
  g.turn = 0;
  let s = g;
  const moves = SHRINK_ROUNDS * 2;
  // Two players each keep feeding a centre blob.
  s.cells[14] = { o: 0, n: 1 }; s.cells[21] = { o: 1, n: 1 }; s.players[0].moved = s.players[1].moved = true;
  for (let k = 0; k < moves - 1; k++) { s = play(s, s.turn === 0 ? 14 : 21).state; s.cells[14].n = s.cells[21].n = 1; s.cells[14].o = 0; s.cells[21].o = 1; }
  assert.ok(s.cells.every(c => c.t !== "rock"));
  const r = play(s, s.turn === 0 ? 14 : 21);
  assert.equal(r.state.ring, 1);
  assert.ok(r.state.cells.every((c, i) => (c.t === "rock") === (Math.min(i % 6, Math.floor(i / 6), 5 - i % 6, 5 - Math.floor(i / 6)) === 0)));
  assert.ok(r.waves[r.waves.length - 1].gone.length === 20);
});

// An Auto board shrinks when players go out (rules.js refit).
const autoGame = (n, blobs, st = {}) => {
  const g = newGame(seats(n), st);
  g.turn = 0;
  for (const p of g.players) p.moved = true;
  for (const [i, [o, dots]] of Object.entries(blobs)) g.cells[i] = { ...g.cells[i], o, n: dots };
  return g;
};
const at = (size, r, c) => r * size + c;

test("a player bursting out shrinks an Auto board to the size for those left", () => {
  // 6 players on 8×8; seat 5 is taken by seat 0's burst, leaving 5: 7×7.
  const n = 8, g = autoGame(6, { [at(n, 3, 3)]: [0, 3], [at(n, 3, 4)]: [5, 1], [at(n, 1, 1)]: [1, 2], [at(n, 1, 5)]: [2, 2], [at(n, 5, 1)]: [3, 2], [at(n, 7, 7)]: [4, 1], [at(n, 5, 5)]: [1, 1] });
  const { state: s, waves } = play(g, at(n, 3, 3));
  assert.ok(s.players[5].out);
  assert.equal(s.size, 7);
  assert.equal(s.cells.length, 49);
  assert.deepEqual(counts(s).map(c => c > 0), [true, true, true, true, true, false], "nobody else goes out");
  // The bottom right corner holds seat 4's only blob, so an empty edge goes instead.
  assert.equal(s.cells.reduce((k, c) => k + c.n, 0), g.cells.reduce((k, c) => k + c.n, 0) + 1, "no dots lost");
  assert.equal(s.last, at(n, 3, 3), "the move as played, which the view replays");
  assert.equal(s.mark, at(7, 2, 2), "where that square is now");
  assert.deepEqual(waves.slice(-2).map(w => [w.size, w.cells.length, (w.fall || []).length]), [[8, 64, 15], [7, 49, 0]]);
});

test("a player leaving shrinks the board too, first blobs keep their place, and it only happens where it should", () => {
  const blobs = Object.fromEntries([0, 1, 2, 3].map(k => [at(7, 2, k + 1), [k, 1]]));
  const auto = autoGame(4, blobs);
  auto.players[1].first = at(7, 2, 2);
  const s = removePlayer(auto, 3);
  assert.equal(s.size, 6);
  assert.equal(s.cells[s.players[1].first].o, 1);
  for (const st of [{ size: 7 }, { shrink: 1 }]) assert.equal(removePlayer(autoGame(4, blobs, st), 3).size, 7);
  assert.equal(removePlayer(autoGame(5, blobs), 4).size, 7, "4 and 5 players share a size");
  assert.equal(newGame(seats(2), {}).fit, false);
});

test("the board waits rather than knock a player out", () => {
  // Seats 1 and 2 hold only opposite corners, so every row-and-column cut but two takes one; seat 0 holds the others.
  const g = autoGame(4, { [at(7, 0, 0)]: [0, 1], [at(7, 0, 6)]: [1, 1], [at(7, 6, 0)]: [2, 1], [at(7, 3, 3)]: [3, 1] });
  const s = removePlayer(g, 3);
  assert.equal(s.size, 7, "every corner has someone's last blob on it");
  s.turn = 0;
  const later = play({ ...s, cells: s.cells.map((c, i) => i === at(7, 3, 3) ? { o: 1, n: 1 } : i === at(7, 3, 2) ? { o: 2, n: 1 } : i === at(7, 2, 3) ? { o: 0, n: 1 } : c) }, at(7, 2, 3)).state;
  assert.equal(later.size, 6, "it goes once nobody depends on an edge");
});

test("random Auto games: size follows the players left, nobody is lost to a shrink", () => {
  for (let round = 0; round < 150; round++) {
    const st = { randomStart: round % 2, walls: +(round % 3 === 0), bombs: round % 3, gold: round % 2, wrap: +(round % 5 === 0) };
    let g = newGame(seats(3 + round % 10), st);
    for (let step = 0; g.winner === -1 && step < 600; step++) {
      const legal = g.cells.map((_, i) => i).filter(i => canPlay(g, i));
      const r = play(g, legal[step * 7919 % legal.length]);
      const last = r.waves.findIndex(w => w.fall);
      if (last >= 0) { const own = cells => g.players.map((_, k) => cells.some(c => c.o === k)); assert.deepEqual(own(r.waves.at(-1).cells), own(r.waves[last].cells)); }
      g = r.state;
      assert.equal(g.cells.length, g.size ** 2);
      assert.ok(g.size >= 6);
    }
  }
});

test("the line above the board gives the size it has now", () => {
  const s = removePlayer(autoGame(4, Object.fromEntries([0, 1, 2, 3].map(k => [at(7, 2, k + 1), [k, 1]]))), 3);
  assert.match(describeSettings(SETTINGS, readSettings({}), 4), /^7×7/);
  assert.match(describeSettings(SETTINGS, readSettings({}), 4, s), /^6×6/);
});

test("a shrinking ring that takes everybody's last blob leaves no winner", () => {
  const g = setup(2, { size: 6, shrink: 1 }, { 0: [0, 1], 35: [1, 1] });
  g.moves = g.shrinkAt - 1;
  const s = play(g, 0).state;
  assert.deepEqual(counts(s), [0, 0]);
  assert.equal(s.winner, -2);
  assert.deepEqual(chainpop.result(s).winners, []);
});

test("wraparound: a bomb in the corner reaches over the edges too", () => {
  const after = wrap => play(modded(2, { bombs: 1, ...(wrap && { wrap: 1 }) }, { 1: [0, 3], 24: [1, 2], 12: [1, 1] }, { 0: "bomb" }), 1).state.cells;
  assert.deepEqual([after(true)[24].o, after(true)[24].n], [0, 3], "taken, with a dot more");
  assert.deepEqual([after(false)[24].o, after(false)[24].n], [1, 2]);
  assert.equal(after(true)[12].o, 1, "out of its reach");
});
