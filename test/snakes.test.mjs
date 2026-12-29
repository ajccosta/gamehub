import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, removePlayer, boardOf, choices, landing, sendBack, deltaOf, expectedTurns, cellOf, SIZES, DENSITY } from "../src/games/snakes/rules.js";
import { ai } from "../src/games/snakes/ai.js";
import { search } from "../src/ai/search.js";
import snakes from "../src/games/snakes/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game on a board with the given jumps, seat 0 to move with these dice and counters.
function at({ dice = null, tokens = [[0], [0]], jumps = [], size = 10, ...opts } = {}) {
  const g = newGame(players(tokens.length), { size, tokens: tokens[0].length, ...opts }, 0);
  g.jumps = jumps; g.tokens = tokens; g.turn = 0; g.dice = dice;
  return g;
}
const ctx = { mine: [0], you: i => i === 0 };

test("squares wind up the board from the bottom left", () => {
  assert.deepEqual([1, 10, 11, 20, 21, 100].map(s => cellOf(10, s)),
    [{ row: 0, col: 0 }, { row: 0, col: 9 }, { row: 1, col: 9 }, { row: 1, col: 0 }, { row: 2, col: 0 }, { row: 9, col: 0 }]);
});

test("every game deals a new, sound and balanced board", () => {
  const seen = new Set();
  for (const size of SIZES) for (const density of [1, 2, 3]) for (let k = 0; k < 6; k++) {
    const g = newGame(players(2), { size, density }, k * 7777 + size), N = size * size, ends = new Set();
    seen.add(JSON.stringify(g.jumps));
    assert.ok(g.jumps.length >= 2 * Math.round(DENSITY[density][1] * N / 100) - 2);
    for (const [a, b] of g.jumps) {
      for (const s of [a, b]) { assert.ok(s > 1 && s < N, `end ${s}`); assert.ok(!ends.has(s), "no square ends two"); ends.add(s); }
      assert.notEqual(Math.floor((a - 1) / size), Math.floor((b - 1) / size), "at least a row long");
    }
    const B = boardOf(g), plain = expectedTurns({ ...B, jump: B.jump.map((_, i) => i), dice: 1 })[0], e = expectedTurns({ ...B, dice: 1 })[0];
    assert.ok(e > 0.5 * plain && e < 1.5 * plain, `expected ${e} turns vs ${plain} on a plain board`);
  }
  assert.ok(seen.size > 50, "boards differ");
});

test("rolls: one die or two, the player's choice, the same for the same state and clock", () => {
  for (const count of [1, 2]) {
    const g = newGame(players(2), { tokens: 2 }, 99), seen = new Set();
    for (let now = 0; now < 300; now++) {
      const a = act(g, g.turn, { type: "roll", count }, now), b = act(g, g.turn, { type: "roll", count }, now);
      assert.deepEqual(a.last.dice, b.last.dice);
      assert.equal(a.last.dice.length, count);
      a.last.dice.forEach(d => seen.add(d));
    }
    assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
  }
  const g = newGame(players(2), {}, 1);
  assert.equal(act(g, 1 - g.turn, { type: "roll", count: 1 }, 1), null, "only the player on turn rolls");
  assert.equal(act(newGame(players(2), { dice: 1 }, 1), g.turn, { type: "roll", count: 2 }, 1), null, "two dice only if the game allows");
  assert.equal(act(g, g.turn, { type: "roll", count: 3 }, 1), null);
});

test("one counter: the move makes itself", () => {
  const g = newGame(players(2), { tokens: 1 }, 5), seat = g.turn;
  const r = act(g, seat, { type: "roll", count: 1 }, 42);
  assert.equal(r.last.type, "move");
  assert.equal(r.tokens[seat][0], boardOf(g).jump[r.last.dice[0]]);
  assert.equal(r.turn, 1 - seat);
  assert.equal(r.dice, null);
});

test("two dice move by their sum; doubles move back as much", () => {
  assert.deepEqual([[3], [2, 5], [5, 5], [1, 1]].map(deltaOf), [3, 7, -10, -2]);
  assert.equal(act(at({ dice: [2, 5] }), 0, { type: "move", token: 0 }).tokens[0][0], 7);
  let g = act(at({ dice: [5, 5], tokens: [[30], [0]] }), 0, { type: "move", token: 0 });
  assert.equal(g.tokens[0][0], 20);
  assert.equal(g.last.delta, -10);
  assert.equal(act(at({ dice: [5, 5], tokens: [[4], [0]] }), 0, { type: "move", token: 0 }).tokens[0][0], 0, "never past the start");
  // Back onto a snake's head slides down it, back onto a ladder's foot climbs it.
  assert.equal(act(at({ dice: [3, 3], tokens: [[30], [0]], jumps: [[24, 9]] }), 0, { type: "move", token: 0 }).tokens[0][0], 9);
  assert.equal(act(at({ dice: [3, 3], tokens: [[30], [0]], jumps: [[24, 60]] }), 0, { type: "move", token: 0 }).tokens[0][0], 60);
  assert.equal(act(at(), 0, { type: "move", token: 0 }), null, "roll first");
  assert.equal(act(at({ dice: [4] }), 1, { type: "move", token: 0 }), null, "not your turn");
  // Counters on one square count once; counters home don't move.
  const B = boardOf(at());
  assert.deepEqual(choices(B, [0, 0, 7]), [0, 2]);
  assert.deepEqual(choices(B, [100, 5]), [1]);
});

test("ladders climb, snakes slide", () => {
  const jumps = [[4, 30], [40, 12]];
  let g = act(at({ dice: [4], jumps }), 0, { type: "move", token: 0 });
  assert.equal(g.tokens[0][0], 30);
  assert.equal(g.last.jump, "ladder");
  g = act(at({ dice: [3], jumps, tokens: [[37], [0]] }), 0, { type: "move", token: 0 });
  assert.equal(g.tokens[0][0], 12);
  assert.equal(g.last.jump, "snake");
});

test("exact finish bounces back; without it any roll gets home", () => {
  const B = boardOf(at());
  assert.deepEqual(landing(B, 97, 5), { land: 98, to: 98, bounced: true });
  assert.deepEqual(landing(boardOf(at({ exact: 0 })), 97, 5), { land: 100, to: 100, bounced: false });
  const g = act(at({ dice: [3], tokens: [[97], [50]] }), 0, { type: "move", token: 0 });
  assert.ok(g.done);
  assert.equal(g.winner, 0);
  assert.deepEqual(snakes.result(g).winners, [0]);
  assert.equal(snakes.turnOf(g), -1);
});

test("duels: the lower roll goes back down the nearest snake behind it", () => {
  const jumps = [[8, 3], [16, 40]], B = boardOf(at({ jumps }));
  assert.deepEqual(sendBack(B, 13), { head: 8, to: 3 });
  assert.deepEqual(sendBack(B, 8), { head: 0, to: 0 }, "a snake's own head isn't behind it");
  const won = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const g0 = at({ dice: [3], tokens: [[10], [13]], jumps }); g0.seed = seed;
    const g = act(g0, 0, { type: "move", token: 0 });
    assert.equal(g.last.duels.length, 1);
    const d = g.last.duels[0], [a, b] = d.rolls[d.rolls.length - 1];
    assert.ok(d.rolls.slice(0, -1).every(([x, y]) => x === y), "ties roll again");
    assert.notEqual(a, b);
    if (a > b) { assert.deepEqual(g.tokens, [[13], [3]]); assert.deepEqual(d.loser, [1, 0]); }
    else { assert.deepEqual(g.tokens, [[3], [13]]); assert.deepEqual(d.loser, [0, 0]); }
    assert.equal(g.turn, 1);
    won.add(a > b);
  }
  assert.equal(won.size, 2, "either can lose");
  // No duel with duels off, nor on the start.
  assert.deepEqual(act(at({ dice: [3], tokens: [[10], [13]], bump: 0 }), 0, { type: "move", token: 0 }).tokens, [[13], [13]]);
  assert.deepEqual(act(at({ dice: [2, 2], tokens: [[3], [0]] }), 0, { type: "move", token: 0 }).last.duels, []);
});

test("every counter must get home", () => {
  let g = act(at({ dice: [2], tokens: [[98, 20], [0, 0]] }), 0, { type: "move", token: 0 });
  assert.ok(!g.done);
  assert.equal(act(at({ dice: [2], tokens: [[100, 20], [0, 0]] }), 0, { type: "move", token: 0 }), null, "a counter home stays home");
});

test("players leaving: the game goes on until one is left", () => {
  let g = removePlayer(at({ tokens: [[5], [6], [7]] }), 0);
  assert.ok(!g.done);
  assert.equal(g.turn, 1, "the turn moves on");
  g = removePlayer(g, 2);
  assert.ok(g.done);
  assert.deepEqual(snakes.result(g).winners, [1]);
});

test("hub module: status lines and score", () => {
  assert.match(snakes.status(at(), ctx), /Your turn: roll/);
  assert.match(snakes.status(at({ dice: [2, 5], tokens: [[0, 4], [0, 0]] }), ctx), /Rolled 2 and 5 \(\+7\): pick one of 2/);
  const back = act(at({ dice: [4, 4], tokens: [[30], [0]] }), 0, { type: "move", token: 0 });
  assert.match(snakes.status(back, ctx), /Doubles: You went back 8/);
  const w = at(); w.turn = 1;
  assert.match(snakes.status(w, ctx), /Waiting for P1/);
  assert.equal(snakes.score(at({ tokens: [[0, 100, 37], [0, 0, 0]] }), 0), "start · home · 37");
});

// Every position the search can reach from p through chance alone (dice, duels).
const settle = p => { const outs = ai.chance(p); return outs ? outs.flatMap(([, o]) => settle(o)) : [p]; };
const key = o => JSON.stringify([o.tokens, ai.turn(o), o.delta]);

test("the search copy plays exactly like the rules", () => {
  for (let round = 0; round < 60; round++) {
    const st = { size: SIZES[round % 3], dice: 1 + round % 2, tokens: 1 + round % 3, bump: round % 4 ? 1 : 0, exact: round % 5 < 3 ? 1 : 0 };
    let g = newGame(players(2 + round % 3), st, round * 31), steps = 0;
    while (!g.done && steps++ < 30000) {
      const p = ai.encode(g), legal = ai.moves(p);
      const m = legal[Math.floor(Math.random() * legal.length)], next = act(g, g.turn, ai.action(m, p), steps * 977);
      assert.ok(next, "the hook's move is legal");
      assert.equal(ai.moveOf(ai.action(m, p), p), m);
      const after = ai.play(p, m), outs = ai.chance(after);
      if (outs) assert.ok(Math.abs(outs.reduce((a, [pr]) => a + pr, 0) - 1) < 1e-9);
      // What the rules rolled is one of the outcomes the search averages over.
      assert.ok(settle(after).some(o => key(o) === key(ai.encode(next))), "outcome");
      g = next;
    }
    assert.ok(g.done, "game ended");
  }
});

test("the computer climbs the ladder, duels the leader and picks its dice", () => {
  // Rolled a 4: the counter on 10 reaches a ladder's foot.
  let g = at({ dice: [4], tokens: [[10, 50], [20, 20]], jumps: [[14, 77]] });
  let p = ai.encode(g), r = search(ai, p, budget(20000));
  assert.deepEqual(ai.action(r.move, p), { type: "move", token: 0 });
  assert.equal(ai.describe(r.move, p), "counter 1 +4 to 77");
  // Far from the end, two dice go further; three short of an exact finish, one die is the better bet.
  p = ai.encode(at({ tokens: [[0], [0]] }));
  assert.deepEqual(ai.action(search(ai, p, budget(20000)).move, p), { type: "roll", count: 2 });
  p = ai.encode(at({ tokens: [[97], [60]] }));
  assert.deepEqual(ai.action(search(ai, p, budget(20000)).move, p), { type: "roll", count: 1 });
  assert.equal(ai.describe(65, p), "roll one die");
});

test("bouncing back on to a snake's head slides down it", () => {
  assert.deepEqual(landing(boardOf(at({ jumps: [[98, 40]] })), 97, 5), { land: 98, to: 40, bounced: true });
});

test("two others on the square: one duel after another until the mover loses; those who left aren't duelled", () => {
  const seen = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const g0 = at({ dice: [3], tokens: [[10], [13], [13]] }); g0.seed = seed;
    const g = act(g0, 0, { type: "move", token: 0 }), won = g.last.duels.map(({ rolls }) => rolls.at(-1)[0] > rolls.at(-1)[1]);
    if (!won[0]) assert.deepEqual([won, g.tokens], [[false], [[0], [13], [13]]]);
    else assert.deepEqual([won.length, g.tokens], [2, won[1] ? [[13], [0], [0]] : [[0], [0], [13]]]);
    seen.add(won.join());
  }
  assert.deepEqual([...seen].sort(), ["false", "true,false", "true,true"]);
  const g = at({ dice: [3], tokens: [[10], [13], [20]] });
  g.players[1].out = true;
  assert.deepEqual(act(g, 0, { type: "move", token: 0 }).last.duels, []);
});

test("the last counter home wins", () => {
  const g = act(at({ dice: [2], tokens: [[98, 100], [0, 0]] }), 0, { type: "move", token: 0 });
  assert.ok(g.done);
  assert.deepEqual(snakes.result(g).winners, [0]);
});

test("leaving after the roll: the next player rolls their own", () => {
  const g = removePlayer(at({ dice: [4], tokens: [[5, 9], [6, 0], [7, 0]] }), 0);
  assert.equal(g.dice, null);
  assert.equal(g.turn, 1);
  assert.equal(act(g, 1, { type: "move", token: 0 }), null, "roll first");
});
