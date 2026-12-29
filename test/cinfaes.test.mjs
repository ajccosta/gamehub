import { test } from "node:test";
import assert from "node:assert/strict";
import { BOXES, SETTINGS, newGame, act, removePlayer, choices, counts, boxById, boxesOf, total, upperBonus } from "../src/games/cinfaes/rules.js";
import { ai, decide } from "../src/games/cinfaes/ai.js";
import { SHAPES, boxPic } from "../src/games/cinfaes/art.js";
import cinfaes from "../src/games/cinfaes/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A game with seat 0 to move, these dice after `rolls` rolls, and boxes filled by `sheets` ({seat: {box: pts}}).
function at({ n = 2, dice = null, rolls = dice ? 3 : 0, sheets = {}, ...settings } = {}) {
  const g = newGame(players(n), settings, 0);
  g.turn = 0; g.dice = dice; g.rolls = rolls;
  for (const [s, o] of Object.entries(sheets)) Object.assign(g.sheets[s], o);
  return g;
}
// A sheet with every box filled (with `pts`) but these.
const allBut = (open, pts = 0) => Object.fromEntries(BOXES.filter(b => !open.includes(b.id)).map(b => [b.id, pts]));
const offers = g => Object.fromEntries(choices(g).map(c => [c.id, c.pts]));
const ctx = { mine: [0], you: i => i === 0 };

test("every box's score", () => {
  const cases = {
    n1: [[[1, 1, 3, 1, 6], 3], [[2, 3, 4, 5, 6], 0]], n2: [[[2, 2, 1, 5, 6], 4]], n3: [[[3, 3, 3, 3, 1], 12]],
    n4: [[[4, 1, 2, 3, 5], 4]], n5: [[[5, 5, 5, 5, 5], 25]], n6: [[[6, 6, 1, 1, 6], 18]],
    three: [[[2, 5, 2, 6, 2], 17], [[4, 4, 4, 4, 1], 17], [[2, 2, 5, 5, 6], 0]],
    four: [[[3, 3, 3, 6, 3], 18], [[1, 1, 1, 1, 1], 5], [[3, 3, 3, 6, 6], 0]],
    full: [[[2, 5, 2, 5, 2], 25], [[2, 2, 2, 2, 5], 0], [[2, 2, 5, 5, 6], 0], [[4, 4, 4, 4, 4], 0]],
    small: [[[3, 1, 2, 4, 6], 30], [[2, 3, 4, 5, 6], 30], [[3, 4, 5, 6, 3], 30], [[1, 2, 3, 5, 6], 0]],
    large: [[[5, 4, 3, 2, 1], 40], [[2, 3, 4, 5, 6], 40], [[1, 2, 3, 4, 6], 0]],
    five: [[[6, 6, 6, 6, 6], 50], [[6, 6, 6, 6, 5], 0]],
    chance: [[[1, 2, 4, 6, 6], 19]],
  };
  assert.deepEqual(Object.keys(cases).sort(), BOXES.map(b => b.id).sort(), "a case for every box");
  for (const [id, list] of Object.entries(cases)) for (const [dice, pts] of list) {
    assert.equal(boxById(id).score(counts(dice)), pts, `${id} ${dice}`);
    const r = act(at({ dice }), 0, { type: "score", box: id });
    assert.equal(r.sheets[0][id], pts); assert.equal(total(r, 0), pts); assert.equal(r.turn, 1);
  }
});

test("every box has a picture and a par", () => {
  for (const b of BOXES) { assert.ok(SHAPES[b.pic[0]], b.id); assert.match(boxPic(b), /<(rect|circle)/); assert.ok(b.par > 0); }
});

test("63 in the upper boxes earns 35 more", () => {
  const sheet = { n1: 3, n2: 6, n3: 9, n4: 12, n5: 15 };
  const g = act(at({ dice: [6, 6, 6, 1, 2], sheets: { 0: sheet } }), 0, { type: "score", box: "n6" });
  assert.equal(upperBonus(g, 0), 35); assert.equal(total(g, 0), 98);
  const short = act(at({ dice: [6, 6, 1, 1, 2], sheets: { 0: sheet } }), 0, { type: "score", box: "n6" });
  assert.equal(upperBonus(short, 0), 0); assert.equal(total(short, 0), 57);
  assert.equal(upperBonus(at({ sheets: { 0: { chance: 30, five: 50 } } }), 0), 0, "lower boxes don't count toward it");
});

test("the joker: 100 more, in its own upper box first, then any lower box, then a zero", () => {
  const dice = [4, 4, 4, 4, 4];
  let g = at({ dice, sheets: { 0: { five: 50 } } });
  assert.deepEqual(choices(g), [{ id: "n4", pts: 20, extra: 100 }]);
  assert.equal(act(g, 0, { type: "score", box: "full" }), null, "the fours box comes first");
  assert.equal(total(act(g, 0, { type: "score", box: "n4" }), 0), 170);
  g = at({ dice, sheets: { 0: { five: 50, n4: 12, three: 20 } } });
  assert.deepEqual(offers(g), { four: 20, full: 25, small: 30, large: 40, chance: 20 });
  assert.equal(total(act(g, 0, { type: "score", box: "large" }), 0), 50 + 12 + 20 + 40 + 100);
  g = at({ dice, sheets: { 0: { ...allBut(["n1", "n6"]), five: 50 } } });
  assert.deepEqual(offers(g), { n1: 0, n6: 0 });
  assert.equal(act(g, 0, { type: "score", box: "n1" }).extra[0], 100);
});

test("a five of a kind box filled with zero makes a joker without the 100", () => {
  const g = at({ dice: [2, 2, 2, 2, 2], sheets: { 0: { five: 0, n2: 6 } } });
  assert.equal(offers(g).large, 40);
  assert.ok(choices(g).every(c => c.extra === 0));
});

test("no joker with the five of a kind box open, or with the setting off", () => {
  let g = at({ dice: [2, 2, 2, 2, 2] });
  assert.equal(offers(g).five, 50); assert.equal(offers(g).full, 0); assert.equal(choices(g).length, 13);
  g = at({ joker: 0, dice: [2, 2, 2, 2, 2], sheets: { 0: { five: 50 } } });
  assert.equal(offers(g).large, 0); assert.equal(choices(g).length, 12);
  assert.ok(choices(g).every(c => c.extra === 0));
});

test("three rolls a turn, keeping the locked dice", () => {
  let g = act(at(), 0, { type: "roll" }, 5);
  assert.equal(g.rolls, 1);
  const first = g.dice;
  g = act(g, 0, { type: "keep", dice: [0, 3] });
  g = act(g, 0, { type: "keep", dice: [3] });
  g = act(g, 0, { type: "keep", dice: [4] });
  assert.deepEqual(g.kept, [true, false, false, false, true]);
  for (let k = 0; k < 2; k++) { g = act(g, 0, { type: "roll" }, 90 + k); assert.equal(g.dice[0], first[0]); assert.equal(g.dice[4], first[4]); }
  assert.equal(g.rolls, 3);
  assert.equal(act(g, 0, { type: "roll" }, 99), null, "no fourth roll");
  assert.equal(act(g, 0, { type: "keep", dice: [1] }), null, "nothing left to keep for");
  g = act(g, 0, { type: "score", box: "chance" });
  assert.equal(g.rolls, 0); assert.equal(g.dice, null); assert.ok(!g.kept.includes(true));
});

test("refused actions", () => {
  const g = at({ dice: [1, 2, 3, 4, 6], rolls: 1, sheets: { 0: { chance: 9 } } });
  assert.equal(act(g, 1, { type: "roll" }), null, "not your turn");
  assert.equal(act(g, 0, { type: "score", box: "chance" }), null, "filled already");
  assert.equal(act(g, 0, { type: "score", box: "toString" }), null);
  assert.equal(act(g, 0, { type: "score" }), null);
  assert.equal(act(g, 0, { type: "toString" }), null);
  assert.equal(act(g, 0, null), null);
  for (const dice of [undefined, [], [5], [-1], ["0"], [0.5], [0, 1, 2, 3, 4, 0]]) assert.equal(act(g, 0, { type: "keep", dice }), null, String(dice));
  assert.equal(act(act(g, 0, { type: "keep", dice: [0, 1, 2, 3, 4] }), 0, { type: "roll" }), null, "nothing to roll");
  assert.equal(act(at(), 0, { type: "score", box: "n1" }), null, "roll first");
  assert.equal(act(at(), 0, { type: "keep", dice: [0] }), null, "roll first");
  assert.equal(act(at({ boxes: 1, dice: [1, 1, 1, 1, 2] }), 0, { type: "score", box: "n1" }), null, "not on this sheet");
});

test("rolls come from the seed and the clock, the same on every device", () => {
  const g = at(), before = JSON.stringify(g);
  assert.deepEqual(act(g, 0, { type: "roll" }, 12345), act(g, 0, { type: "roll" }, 12345));
  assert.equal(JSON.stringify(g), before, "act leaves the state alone");
  const seen = new Set(), faces = counts([]);
  for (let t = 0; t < 600; t++) { const d = act(g, 0, { type: "roll" }, t * 977).dice; seen.add(d.join()); d.forEach(v => faces[v]++); }
  assert.ok(seen.size > 500, "rolls differ with the clock");
  for (let v = 1; v <= 6; v++) assert.ok(faces[v] > 400 && faces[v] < 600, `${v} came up ${faces[v]} times in 3000`);
});

test("the game ends when every sheet is full, and a tie is shared", () => {
  let g = at({ n: 3, dice: [1, 2, 3, 4, 6], sheets: { 0: allBut(["chance"]), 1: { ...allBut([]), chance: 16 }, 2: { ...allBut([]), chance: 9 } } });
  g = act(g, 0, { type: "score", box: "chance" });
  assert.equal(g.done, true); assert.deepEqual(g.winners, [0, 1]);
  assert.equal(cinfaes.turnOf(g), -1);
  assert.deepEqual(cinfaes.result(g), { winners: [0, 1], lines: ["P0: 16", "P1: 16", "P2: 9"] });
  assert.equal(cinfaes.status(g, ctx), "Game over");
  assert.equal(act(g, 1, { type: "roll" }), null);
});

test("a player who leaves can't win, and the rest play on", () => {
  let g = at({ n: 3, dice: [6, 6, 6, 6, 6], sheets: { 0: { five: 50 } } });
  g = removePlayer(g, 0);
  assert.equal(g.turn, 1); assert.equal(g.dice, null); assert.equal(g.rolls, 0);
  g = act(act(g, 1, { type: "roll" }, 1), 1, { type: "score", box: "chance" });
  assert.equal(g.turn, 2);
  g = removePlayer(g, 2);
  assert.equal(g.turn, 1); assert.equal(g.done, false);
  for (let k = 0; !g.done; k++) g = act(g, 1, decide(g, 1, "normal"), k);
  assert.deepEqual(g.winners, [1]);
  assert.match(cinfaes.result(g).lines.at(-1), /P0: 50 \(left\)|P2: 0 \(left\)/);
  const none = removePlayer(removePlayer(at(), 0), 1);
  assert.equal(none.done, true); assert.deepEqual(none.winners, []);
  const last = removePlayer(at({ sheets: { 1: allBut([], 5) } }), 0);
  assert.deepEqual(last.winners, [1], "the one left had finished");
});

test("the settings are numbers, and the quick game has the lower boxes only", () => {
  for (const s of SETTINGS) for (const [v] of s.options(2)) assert.equal(typeof v, "number");
  assert.equal(boxesOf(at()).length, 13);
  assert.deepEqual(boxesOf(newGame(players(1), { boxes: "1" })).map(b => b.id), ["three", "four", "full", "small", "large", "five", "chance"]);
  const g = at({ boxes: 1, dice: [4, 4, 4, 4, 4], sheets: { 0: { five: 50 } } });
  assert.equal(offers(g).large, 40, "no upper box to use first");
});

test("the status and the strip", () => {
  let g = at({ dice: [1, 2, 3, 4, 5], rolls: 2 });
  assert.match(cinfaes.status(g, ctx), /^Your turn: keep dice/);
  g = act(g, 0, { type: "score", box: "large" });
  assert.equal(cinfaes.status(g, ctx), "You scored 40 in large straight. Waiting for P1…");
  assert.equal(cinfaes.score(g, 0), "40");
});

// What the computer does from here until it rolls or scores: {keep: the dice it rolls with} or {box}.
function plan(g, level) {
  for (;;) {
    const a = decide(g, 0, level);
    if (a.type === "score") return { box: a.box };
    if (a.type === "roll") return { keep: g.dice.filter((_, i) => g.kept[i]).sort().join("") };
    g = act(g, 0, a) || assert.fail("refused " + JSON.stringify(a));
  }
}
test("the hard computer finds the plain best moves", () => {
  assert.deepEqual(plan(at({ dice: [6, 6, 2, 6, 6], rolls: 1 }), "hard"), { keep: "6666" });
  assert.deepEqual(plan(at({ dice: [2, 3, 4, 5, 6], rolls: 1 }), "hard"), { box: "large" });
  assert.deepEqual(plan(at({ dice: [3, 3, 3, 3, 3], rolls: 1 }), "hard"), { box: "five" });
  assert.deepEqual(plan(at({ dice: [1, 2, 3, 4, 6], rolls: 2, sheets: { 0: allBut(["large"]) } }), "hard"), { keep: "1234" });
  assert.deepEqual(plan(at({ dice: [1, 1, 2, 4, 6] }), "hard"), { box: "n1" }, "gives up the cheapest box");
  assert.deepEqual(plan(at({ dice: [1, 1, 2, 4, 6], rolls: 2, sheets: { 0: allBut(["n6"]) } }), "hard"), { keep: "6" });
  assert.equal(decide(at(), 1, "hard"), null, "not its turn");
});

test("the hard computer's odds are exact: with chance alone it keeps what beats an average reroll", () => {
  const sheets = { 0: allBut(["chance"]) };
  assert.deepEqual(plan(at({ dice: [3, 4, 5, 6, 1], rolls: 2, sheets }), "hard"), { keep: "456" }, "one roll left: a die averages 3.5");
  assert.deepEqual(plan(at({ dice: [3, 4, 5, 6, 1], rolls: 1, sheets }), "hard"), { keep: "56" }, "two rolls left: 4.25");
});

test("the levels get stronger", () => {
  const mean = level => {
    let sum = 0;
    for (let i = 0; i < 120; i++) {
      let g = newGame(players(1), {}, i * 7919);
      for (let k = 0; !g.done; k++) g = act(g, 0, decide(g, 0, level), i * 1013 + k * 31) || assert.fail("refused");
      sum += total(g, 0);
    }
    return sum / 120;
  };
  const [easy, medium, hard] = ai.levels.map(l => mean(l.id));
  assert.ok(easy < medium - 15 && medium < hard - 10, `${easy} ${medium} ${hard}`);
  assert.ok(hard > 225, `hard averages ${hard}`);
});

test("somebody leaving out of turn doesn't touch the roller's dice", () => {
  const g = at({ n: 3, dice: [6, 6, 2, 3, 6], rolls: 2 }), s = removePlayer(g, 1);
  assert.deepEqual([s.turn, s.dice, s.rolls, s.done], [0, [6, 6, 2, 3, 6], 2, false]);
  assert.equal(act(s, 0, { type: "score", box: "n6" }).turn, 2, "and is skipped next");
});

test("a joker in an upper box counts towards the 63", () => {
  const g = at({ dice: [6, 6, 6, 6, 6], sheets: { 0: { n1: 3, n2: 6, n3: 9, n4: 12, n5: 5, five: 50 } } });
  assert.equal(total(g, 0), 85);
  const s = act(g, 0, { type: "score", box: "n6" });
  assert.equal(s.sheets[0].n6, 30);
  assert.equal(total(s, 0), 85 + 30 + 35 + 100);
});

test("a joker without the 100 still goes in its own upper box first", () => {
  assert.deepEqual(choices(at({ dice: [4, 4, 4, 4, 4], sheets: { 0: { five: 0 } } })), [{ id: "n4", pts: 20, extra: 0 }]);
});
