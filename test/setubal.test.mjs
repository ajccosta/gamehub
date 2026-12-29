import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, removePlayer, points, fullDeck, turnOf, KINDS, COPIES } from "../src/games/setubal/rules.js";
import { ai } from "../src/games/setubal/ai.js";
import { search } from "../src/ai/search.js";
import setubal from "../src/games/setubal/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const row = (nums = [], extra = {}) => ({ nums, mods: [], acts: [], held: [], second: 0, dup: null, state: "in", ...extra });

// A game mid-round with seat 0 on turn, the given rows, and only `deck` left to draw.
function table(rows, deck, extra = {}) {
  const g = newGame(players(rows.length), {}, 1);
  Object.assign(g, { rows, deck, discard: [], todo: [], choice: null, phase: "play", turn: 0, dealer: rows.length - 1, sevened: false, events: [] }, extra);
  return g;
}
const onTable = g => g.deck.length + g.discard.length + (g.choice ? 1 : 0) + g.rows.reduce((a, r) =>
  a + r.nums.length + r.mods.length + r.acts.length + r.held.length + r.second + (r.dup !== null ? 1 : 0), 0);

test("the deck: one 0, n copies of n, six modifiers and three of each action, 94 cards", () => {
  const d = fullDeck();
  assert.equal(d.length, 94);
  assert.equal(d.filter(c => c === 0).length, 1);
  assert.equal(d.filter(c => c === 12).length, 12);
  assert.equal(d.filter(c => c === "flip3").length, 3);
  assert.equal(COPIES.reduce((a, b) => a + b), 94);
  assert.equal(KINDS.length, 13 + 6 + 3);
});

test("a new game deals everyone a card and keeps every card somewhere", () => {
  for (let n = 2; n <= 8; n++) {
    const g = newGame(players(n), {}, n * 977);
    assert.equal(onTable(g), 94);
    assert.equal(g.rows.length, n);
    assert.ok(turnOf(g) >= 0);
  }
});

test("points: numbers, doubled by x2, plus modifiers, plus the seven bonus; nothing when bust", () => {
  assert.equal(points(row([3, 5])), 8);
  assert.equal(points(row([3, 5], { mods: ["x2", "+4"] })), 20);
  assert.equal(points(row([0, 1, 2, 3, 4, 5, 6])), 21 + 15);
  assert.equal(points(row([3, 5], { state: "bust" })), 0);
});

test("drawing a number twice busts; a Second Chance saves you once", () => {
  let g = act(table([row([5]), row([2])], [5]), 0, { type: "hit" });
  assert.equal(g.rows[0].state, "bust");
  assert.equal(g.rows[0].dup, 5);
  assert.equal(turnOf(g), 1);
  assert.ok(g.events.some(e => e.k === "draw" && e.bust));

  g = act(table([row([5], { second: 1 }), row([2])], [5]), 0, { type: "hit" });
  assert.equal(g.rows[0].state, "in");
  assert.equal(g.rows[0].second, 0);
  assert.deepEqual(g.rows[0].nums, [5]);
  assert.deepEqual(g.discard.sort(), [5, "second"].sort());
});

test("seven different numbers ends the round at once with the bonus", () => {
  const g0 = table([row([0, 1, 2, 3, 4, 5], { mods: ["+2"] }), row([9]), row([10])], [12]);
  const g = act(g0, 0, { type: "hit" });
  assert.equal(g.round, 2);
  assert.equal(g.lastRound.rows[0].state, "seven");
  assert.equal(g.totals[0], 15 + 12 + 2 + 15);
  assert.deepEqual(g.totals.slice(1), [9, 10]);   // the others still in bank what they had
  assert.ok(g.events.some(e => e.k === "round"));
});

test("staying banks the round; the round ends when nobody is in, and the deal moves left", () => {
  let g = table([row([4]), row([9], { state: "stay" })], fullDeck());
  g.dealer = 1;
  g = act(g, 0, { type: "stay" });
  assert.deepEqual(g.totals, [4, 9]);
  assert.equal(g.round, 2);
  assert.equal(g.dealer, 0);
  assert.equal(onTable(g), 94 + 2);   // the hand-made rows' two cards went to the discard pile, and the next round is dealt
});

test("Freeze goes to the player you pick and makes them stay", () => {
  let g = act(table([row([3]), row([8]), row([6])], ["freeze"]), 0, { type: "hit" });
  assert.deepEqual(g.choice, { seat: 0, card: "freeze" });
  assert.equal(turnOf(g), 0);
  assert.equal(setubal.act(g, 0, { type: "give", to: 5 }, 0), null);
  g = act(g, 0, { type: "give", to: 1 });
  assert.equal(g.rows[1].state, "frozen");
  assert.equal(turnOf(g), 2);
});

test("Flip Three draws three cards, then hands out the actions among them", () => {
  let g = act(table([row([3]), row([8])], ["flip3"]), 0, { type: "hit" });
  g.deck = [1, "freeze", 2];   // the deck is drawn at random: rig what's left
  g = act(g, 0, { type: "give", to: 1 });
  // The flip3 went to seat 1; the other three cards land on them, whatever the order.
  const r = g.rows[1];
  assert.equal(g.deck.length, 0);
  assert.ok(r.nums.includes(1) && r.nums.includes(2));
  assert.deepEqual(r.acts, ["flip3"]);
  assert.deepEqual(g.choice, { seat: 1, card: "freeze" });   // the Freeze drawn during it comes next
  g = act(g, 1, { type: "give", to: 0 });
  assert.equal(g.rows[0].state, "frozen");
});

test("a spare Second Chance goes to someone else still in; with nobody, it's lost", () => {
  let g = act(table([row([3], { second: 1 }), row([8])], ["second"]), 0, { type: "hit" });
  assert.equal(g.rows[1].second, 1);
  g = act(table([row([3], { second: 1 }), row([8], { state: "stay" })], ["second"]), 0, { type: "hit" });
  assert.ok(g.events.some(e => e.k === "lost"));
});

test("the game ends at the end of a round where someone passes the target; a tie at the top plays on", () => {
  let g = table([row([10]), row([5], { state: "stay" })], fullDeck(), { totals: [195, 150] });
  g = act(g, 0, { type: "stay" });
  assert.ok(g.done);
  assert.deepEqual(g.winners, [0]);
  assert.deepEqual(setubal.result(g).winners, [0]);

  g = act(table([row([10]), row([5], { state: "stay" })], fullDeck(), { totals: [195, 200] }), 0, { type: "stay" });
  assert.ok(!g.done, "205 to 205 plays another round");
  assert.equal(g.round, 2);
});

test("a player who leaves is out; the last one left wins", () => {
  const g = newGame(players(3), {}, 5);
  let h = removePlayer(g, 1, 9);
  assert.ok(!h.done);
  assert.equal(h.rows[1].state, "out");
  h = removePlayer(h, turnOf(h) === 0 ? 2 : 0, 9);
  assert.ok(h.done);
  assert.equal(h.winners.length, 1);
});

test("the computer stays on a certain bust and hits when it can't lose", () => {
  let p = ai.encode(table([row([7, 8, 9, 10, 11, 12]), row([3])], [12, 12, 11, 10]));
  assert.deepEqual(ai.action(search(ai, p, budget(20000)).move, p), { type: "stay" });
  p = ai.encode(table([row([0]), row([3])], [5, 6, 7, 8, 9, 10, 11, 12]));
  assert.deepEqual(ai.action(search(ai, p, budget(20000)).move, p), { type: "hit" });
});

test("the computer's moves round-trip through actions and are always legal", () => {
  let g = newGame(players(3), {}, 42), steps = 0;
  while (!g.done && steps++ < 60) {
    const p = ai.encode(g), moves = ai.moves(p);
    assert.ok(moves.length > 0);
    for (const m of moves) assert.equal(ai.moveOf(ai.action(m, p), p), m);
    const m = search(ai, p, budget(1000)).move;
    assert.ok(moves.includes(m));
    g = act(g, turnOf(g), ai.action(m, p), steps * 31) || assert.fail("computer move refused");
  }
});

test("points: x2 doubles the numbers only, not the seven bonus nor the other modifiers", () => {
  assert.equal(points(row([0, 1, 2, 3, 4, 5, 6], { mods: ["x2"] })), 57);
  assert.equal(points(row([0, 1, 2, 3, 4, 5, 6], { mods: ["+10", "x2"] })), 67);
});

test("leaving with an action card to hand out: it's discarded and the next player goes", () => {
  let g = act(table([row([3]), row([8]), row([6])], ["freeze"]), 0, { type: "hit" });
  assert.deepEqual(g.choice, { seat: 0, card: "freeze" });
  g = removePlayer(g, 0);
  assert.equal(g.choice, null);
  assert.deepEqual(g.discard, ["freeze"]);
  assert.equal(turnOf(g), 1);
  assert.deepEqual(g.rows.map(r => r.state), ["out", "in", "in"]);
});

test("the last one still in leaves: the others bank the round, and the leaver can't win it", () => {
  const rows = () => [row([12]), row([7], { state: "stay" }), row([4], { state: "stay" })];
  let g = removePlayer(table(rows(), fullDeck()), 0);
  assert.deepEqual(g.lastRound.gains, [0, 7, 4]);
  assert.equal(g.round, 2);
  g = removePlayer(table(rows(), fullDeck(), { totals: [300, 195, 150] }), 0);
  assert.ok(g.done);
  assert.deepEqual(setubal.result(g).winners, [1]);
});

test("Flip Three stops at a bust, and the action cards that came up in it are lost", () => {
  const g = act(table([row([3]), row([5], { held: ["freeze"] }), row([8])], [5, 5, 5],
    { choice: { seat: 0, card: "flip3" }, todo: [{ t: "next", seat: 0 }] }), 0, { type: "give", to: 1 });
  assert.equal(g.rows[1].state, "bust");
  assert.equal(g.deck.length, 2, "one card drawn, not three");
  assert.deepEqual([g.choice, g.discard], [null, ["freeze"]]);
  assert.equal(turnOf(g), 2);
});
