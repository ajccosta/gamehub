import { test } from "node:test";
import assert from "node:assert/strict";
import { budget } from "./steady.mjs";
import { newGame, act, legal, removePlayer, pointsOf, handPoints, MIN_POINTS, gamesFor, winning, nameOf, RANKS, SEATS, TOTAL } from "../src/games/sueca/rules.js";
import { ai, choose } from "../src/games/sueca/ai.js";
import { search } from "../src/ai/search.js";
import sueca from "../src/games/sueca/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// Cards by name: "A♥" → id.
const C = s => { const r = RANKS.findIndex(x => x.id === s.slice(0, -1)); return "♣♦♥♠".indexOf(s.slice(-1)) * 10 + r; };
const cards = s => s.split(" ").map(C);
// A game with the given hands (seat 0 first), the trump card and whose turn it is.
function setUp({ hands, trump, turn = 0, trick = [], taken = [0, 0], games = [0, 0], target = 4 }) {
  const g = newGame(players(4), { target }, 1);
  g.hands = hands.map(cards); g.trump = C(trump); g.turn = g.leader = turn;
  g.trick = trick.map(([seat, c]) => ({ seat, card: C(c) })); g.plays = g.trick.slice();
  g.taken = taken; g.games = games;
  return g;
}

test("the deck: forty cards worth 120, ten each, the trump the dealer's", () => {
  assert.equal(Array.from({ length: 40 }, (_, c) => pointsOf(c)).reduce((a, b) => a + b), TOTAL);
  const g = newGame(players(1), {}, 42);
  assert.equal(g.players.length, SEATS);
  assert.deepEqual(g.hands.flat().sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i));
  assert.ok(g.hands.every(h => h.length === 10));
  assert.ok(g.hands[g.dealer].includes(g.trump));
  assert.equal(g.turn, (g.dealer + 1) % SEATS);
  assert.deepEqual(newGame(players(4), {}, 42).hands, g.hands, "the same seed deals the same cards");
  assert.notDeepEqual(newGame(players(4), {}, 43).hands, g.hands);
  assert.equal(nameOf(C("A♥")), "A♥");
});

test("a deal that gives anyone fewer than 12 points is dealt again", () => {
  const games = Array.from({ length: 500 }, (_, i) => newGame(players(4), {}, i));
  assert.ok(games.every(g => g.hands.every(h => handPoints(h) >= MIN_POINTS)));
  const again = games.filter(g => g.redeals.length);
  assert.ok(again.length > 0 && again.length < games.length);
  for (const g of again) {
    assert.ok(g.redeals.every(r => r.points < MIN_POINTS));
    assert.equal(g.dealer, 0, "the same dealer deals");
    assert.equal(g.handNo, 1);
    assert.ok(g.hands[g.dealer].includes(g.trump));
    assert.match(sueca.status(g, { mine: [] }), /Dealt again/);
  }
  const g = again[0], after = act(g, g.turn, { type: "play", card: legal(g)[0] });
  assert.doesNotMatch(sueca.status(after, { mine: [] }), /Dealt again/);
  // Later rounds too.
  let h = games[0], rounds = 0, redealt = 0;
  for (let i = 0; rounds < 60; i++) {
    if (h.done) h = newGame(players(4), { target: 6 }, i);
    h = act(h, h.turn, { type: "play", card: legal(h)[0] });
    if (h.last.handOver && !h.done) {
      rounds++; redealt += h.redeals.length;
      assert.ok(h.hands.every(x => handPoints(x) >= MIN_POINTS));
    }
  }
  assert.ok(redealt > 0);
});

test("following suit", () => {
  const g = setUp({ hands: ["A♥ 2♥ K♠", "3♥ 7♣ Q♦", "2♣ 3♣ 4♣", "5♠ 6♠ J♠"], trump: "2♣", trick: [[0, "A♥"]], turn: 1 });
  g.hands[0] = cards("2♥ K♠");
  assert.deepEqual(legal(g, 1), cards("3♥"));
  assert.equal(act(g, 1, { type: "play", card: C("7♣") }), null, "must follow");
  assert.equal(act(g, 2, { type: "play", card: C("2♣") }), null, "not their turn");
  const h = act(g, 1, { type: "play", card: C("3♥") });
  assert.equal(h.turn, 2);
  assert.deepEqual(legal(h, 2), cards("2♣ 3♣ 4♣"), "a void plays anything");
});

test("the trick: highest of the suit led, unless trumped", () => {
  const t = (...p) => p.map(([seat, c]) => ({ seat, card: C(c) }));
  assert.equal(winning(t([0, "K♥"], [1, "7♥"], [2, "A♠"], [3, "Q♥"]), 0).seat, 1);
  assert.equal(winning(t([0, "K♥"], [1, "7♥"], [2, "2♣"], [3, "A♥"]), 0).seat, 2);
  assert.equal(winning(t([0, "K♥"], [1, "3♣"], [2, "2♣"], [3, "A♥"]), 0).seat, 1);
  // Played out: the winner's team takes the points and leads next.
  let g = setUp({ hands: ["K♥ 2♠", "7♥ 3♠", "2♣ 4♠", "A♥ 5♠"], trump: "5♣" });
  for (const [s, c] of [[0, "K♥"], [1, "7♥"], [2, "2♣"], [3, "A♥"]]) g = act(g, s, { type: "play", card: C(c) });
  assert.deepEqual(g.taken, [25, 0]);
  assert.equal(g.turn, 2);
  assert.deepEqual(g.last.trick.winner, 2);
  assert.equal(g.trick.length, 0);
});

test("scoring a hand: 61 one game, 91 two, all four, 60–60 a draw; the match ends at the target", () => {
  assert.deepEqual([60, 61, 90, 91, 119, 120].map(gamesFor), [0, 1, 1, 2, 2, 4]);
  const last = (taken, games = [0, 0], target = 4) => {
    // The last trick: seat 0 wins 4 points with the K♥.
    let g = setUp({ hands: ["K♥", "2♥", "3♥", "4♥"], trump: "2♣", taken, games, target });
    for (let s = 0; s < 4; s++) g = act(g, s, { type: "play", card: g.hands[s][0] });
    return g;
  };
  let g = last([60, 56]);
  assert.deepEqual([g.lastHand.points, g.lastHand.team, g.lastHand.games, g.games], [[64, 56], 0, 1, [1, 0]]);
  assert.equal(g.handNo, 2);
  assert.equal(g.dealer, 1, "the next dealer deals at once");
  assert.ok(g.hands.every(h => h.length === 10));
  assert.ok(g.last.handOver);
  assert.deepEqual(last([90, 26]).games, [2, 0]);
  assert.deepEqual(last([116, 0]).games, [4, 0]);
  g = last([20, 96]);
  assert.deepEqual([g.lastHand.team, g.games], [1, [0, 2]]);
  g = last([56, 60]);
  assert.deepEqual([g.lastHand.team, g.games], [-1, [0, 0]], "60–60");
  g = last([60, 56], [3, 2]);
  assert.ok(g.done);
  assert.equal(g.winner, 0);
  assert.deepEqual(sueca.result(g).winners, [0, 2]);
  assert.equal(sueca.turnOf(g), -1);
  assert.ok(!last([60, 56], [0, 0], 2).done);
  assert.ok(last([60, 56], [1, 0], 2).done);
});

test("a player who leaves is played by the computer", () => {
  let g = newGame(players(4), {}, 5);
  g = removePlayer(g, g.turn);
  const seat = g.turn, h = sueca.tick(g, 0);
  assert.equal(h.hands[seat].length, 9);
  assert.equal(sueca.tick(h, 0), null);
});

test("computer: loads points on the partner's sure trick, throws nothing on the opponents'", () => {
  // Partner (seat 0) leads the A♥: seat 2 plays the 7♥ on it rather than the 3♥.
  let g = setUp({ hands: ["K♠", "J♠", "7♥ 3♥ 4♦", "Q♠"], trump: "2♣", trick: [[0, "A♥"], [1, "2♥"]], turn: 2 });
  assert.equal(choose(g), C("7♥"));
  // The opponents' A♠ is winning and seat 1 has no spades and no trumps: the 2♦, not the A♣.
  g = setUp({ hands: ["K♠", "A♣ 2♦", "Q♠", "J♠"], trump: "2♥", trick: [[0, "A♠"]], turn: 1 });
  assert.equal(choose(g), C("2♦"));
  // With a trump, it takes the ace.
  g = setUp({ hands: ["K♠", "A♣ 2♦ 3♥", "Q♠", "J♠"], trump: "2♥", trick: [[0, "A♠"]], turn: 1 });
  assert.equal(choose(g), C("3♥"));
  // Following suit with nothing to win, the lowest card.
  g = setUp({ hands: ["K♠", "J♥ 2♥", "Q♠", "J♠"], trump: "2♣", trick: [[0, "A♥"]], turn: 1 });
  assert.equal(choose(g), C("2♥"));
});

test("computer: the search hook agrees with choose, and plays the same card every time", () => {
  let g = newGame(players(4), {}, 99);
  for (let i = 0; i < 40 && !g.done; i++) {
    const pos = ai.encode(g), moves = ai.moves(pos);
    assert.deepEqual([...moves].sort(), [...legal(g)].sort());
    const r = search(ai, pos, budget(1000));
    assert.equal(r.move, choose(g));
    assert.equal(ai.moveOf(ai.action(r.move, pos), pos), r.move);
    assert.equal(choose(g), choose(JSON.parse(JSON.stringify(g))));
    g = act(g, g.turn, ai.action(r.move, pos));
  }
});

// Seat 0 takes the hand's last trick, worth 4 points.
const lastTrick = ({ dealer = 0, ...o }) => {
  let g = Object.assign(setUp({ hands: ["K♥", "2♥", "3♥", "4♥"], trump: "2♣", ...o }), { dealer });
  for (let s = 0; s < 4; s++) g = act(g, s, { type: "play", card: g.hands[s][0] });
  return g;
};

test("the deal passes on each hand, and the player after the new dealer leads", () => {
  for (const [dealer, next, leads] of [[0, 1, 2], [2, 3, 0], [3, 0, 1]]) {
    const g = lastTrick({ dealer, taken: [60, 56] });
    assert.deepEqual([g.dealer, g.turn], [next, leads]);
  }
});

test("going past the target wins too, and a drawn hand at 3–3 plays on", () => {
  const g = lastTrick({ taken: [90, 26], games: [3, 3] });
  assert.deepEqual([g.done, g.winner, g.games], [true, 0, [5, 3]]);
  const h = lastTrick({ taken: [56, 60], games: [3, 3] });
  assert.deepEqual([h.done, h.games, h.handNo], [false, [3, 3], 2]);
});

test("a card you don't hold can't be played", () => {
  const g = setUp({ hands: ["K♥ 3♠", "2♥ 4♠", "3♥ 5♠", "4♥ 6♠"], trump: "2♣" });
  assert.equal(act(g, 0, { type: "play", card: C("2♥") }), null);
  assert.ok(act(g, 0, { type: "play", card: C("3♠") }));
});
