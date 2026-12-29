import { test } from "node:test";
import assert from "node:assert/strict";
import { newGame, act, tick, removePlayer, validMeld, minimum, rank, isRed3, JOKER, DECK } from "../src/games/canasta/rules.js";
import canasta from "../src/games/canasta/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
// A card: rank 1 (A) … 13 (K) of suit 0–3 (♣ ♦ ♥ ♠), from deck 0 or 1.
const C = (r, s, d = 0) => d * 52 + s * 13 + r - 1;
const J = k => JOKER + k;
const all = g => [...g.stock, ...g.pile, ...g.hands.flat(), ...g.red3.flat(), ...g.melds.flat().flatMap(m => m.cards)];
const conserved = g => assert.deepEqual(all(g).sort((a, b) => a - b), Array.from({ length: DECK }, (_, i) => i));

// Seat 0 on turn in the draw phase with this hand, the pile and the stock as given.
function table(hand, extra = {}) {
  const g = newGame(players(2), { table: 2 }, 1);
  const rest = Array.from({ length: DECK }, (_, i) => i).filter(c => !hand.includes(c) && !(extra.pile || []).includes(c));
  Object.assign(g, { hands: [hand, rest.splice(0, 15)], pile: extra.pile || [rest.pop()], stock: rest, melds: [[], []], red3: [[], []],
    turn: 0, phase: "draw", frozen: false, drew: [], meldedBy: [false, false] }, extra);
  return g;
}

test("a deal: 11 each round a table of four, 15 head to head, red 3s laid down, every card somewhere", () => {
  for (const [people, settings, n, each] of [[players(4), {}, 4, 11], [players(1), {}, 4, 11], [players(2), { table: 2 }, 2, 15], [players(1), { table: 2 }, 2, 15]]) {
    const g = newGame(people, settings, 42);
    assert.equal(g.players.length, n);
    assert.equal(g.players.filter(p => p.computer).length, n - people.length);
    for (const h of g.hands) { assert.equal(h.length, each); assert.ok(!h.some(isRed3)); }
    assert.ok(g.red3.flat().every(isRed3));
    assert.ok(rank(g.pile.at(-1)) !== 3 || !isRed3(g.pile.at(-1)));
    conserved(g);
  }
});

test("two people as partners sit across from each other", () => {
  const g = newGame(players(2), { table: 4, pair: 1 }, 7);
  assert.equal(g.team[0], g.team[1]);
  assert.notEqual(g.team[0], g.team[2]);
  assert.deepEqual(g.order, [0, 2, 1, 3]);
  const h = newGame(players(2), { table: 4 }, 7);
  assert.notEqual(h.team[0], h.team[1]);
});

test("melds: one rank, two naturals at least, three wild cards at most; black 3s only going out", () => {
  assert.ok(validMeld(5, [C(5, 0), C(5, 1), C(5, 2)]));
  assert.ok(validMeld(5, [C(5, 0), C(5, 1), J(0)]));
  assert.ok(!validMeld(5, [C(5, 0), J(0), C(2, 1)]));
  assert.ok(!validMeld(5, [C(5, 0), C(6, 1), C(5, 2)]));
  assert.ok(!validMeld(5, [C(5, 0), C(5, 1), C(5, 2), J(0), J(1), J(2), J(3)]));
  assert.ok(!validMeld(3, [C(3, 0), C(3, 3), C(3, 0, 1)]));
  assert.ok(validMeld(3, [C(3, 0), C(3, 3), C(3, 0, 1)], [], true));
  assert.equal(minimum(-10), 15); assert.equal(minimum(0), 50); assert.equal(minimum(1500), 90); assert.equal(minimum(3000), 120);
});

test("the first meld must reach the minimum", () => {
  let g = table([C(4, 0), C(4, 1), C(4, 2), C(1, 0), C(1, 1), C(1, 2), C(9, 0), C(9, 1), C(7, 0)]);
  g = act(g, 0, { t: "draw" });
  assert.equal(act(g, 0, { t: "meld", melds: [{ rank: 4, cards: [C(4, 0), C(4, 1), C(4, 2)] }] }), null, "15 points is short of 50");
  const h = act(g, 0, { t: "meld", melds: [{ rank: 4, cards: [C(4, 0), C(4, 1), C(4, 2)] }, { rank: 1, cards: [C(1, 0), C(1, 1), C(1, 2)] }] });
  assert.ok(h);
  assert.equal(h.melds[0].length, 2);
  conserved(h);
});

test("the pile: taken with a pair onto its top card, a wild freezes it, a black 3 blocks it", () => {
  const hand = [C(9, 0), C(9, 1), C(9, 2), C(13, 0), C(13, 1), J(0), C(6, 0), C(6, 1)];
  const pile = [C(5, 3), C(7, 3), C(13, 2)];
  let g = table(hand, { pile, melds: [[{ rank: 8, cards: [C(8, 0), C(8, 1), C(8, 2)] }], []] });
  // Melded, not frozen: a king and the joker take it.
  const t = act(g, 0, { t: "take", with: [C(13, 0), J(0)], melds: [] });
  assert.ok(t);
  assert.equal(t.pile.length, 0);
  assert.ok(t.hands[0].includes(C(5, 3)) && t.hands[0].includes(C(7, 3)));
  assert.deepEqual(t.melds[0].find(m => m.rank === 13).cards.length, 3);
  // Frozen by a wild card underneath: only a natural pair will do.
  g = table(hand, { pile: [C(2, 0), ...pile], frozen: true, melds: [[{ rank: 8, cards: [C(8, 0), C(8, 1), C(8, 2)] }], []] });
  assert.equal(act(g, 0, { t: "take", with: [C(13, 0), J(0)], melds: [] }), null);
  assert.ok(act(g, 0, { t: "take", with: [C(13, 0), C(13, 1)], melds: [] }));
  // A black 3 on top: nobody takes it.
  g = table(hand, { pile: [...pile, C(3, 0)] });
  assert.equal(act(g, 0, { t: "take", with: [C(13, 0), C(13, 1)], melds: [] }), null);
});

test("going out needs a canasta, and the hand is scored", () => {
  const seven = [C(10, 0), C(10, 1), C(10, 2), C(10, 3), C(10, 0, 1), C(10, 1, 1), C(10, 2, 1)];
  // Without a canasta the last card can't be thrown.
  const g = table([C(6, 0)], { phase: "play", melds: [[{ rank: 8, cards: [C(8, 0), C(8, 1), C(8, 2)] }], []] });
  assert.equal(act(g, 0, { t: "discard", card: C(6, 0) }), null);
  // With a natural canasta: meld everything but one card and throw it to go out.
  let h = table([C(6, 0), C(6, 1), C(6, 2), C(4, 0)], { melds: [[{ rank: 10, cards: seven }], []], meldedBy: [true, false] });
  h = act(h, 0, { t: "draw" });
  const keep = h.hands[0].filter(c => ![C(6, 0), C(6, 1), C(6, 2)].includes(c));
  h = act(h, 0, { t: "meld", melds: [{ rank: 6, cards: [C(6, 0), C(6, 1), C(6, 2)] }] });
  assert.ok(h);
  for (const c of keep.slice(0, -1)) h.hands[0].splice(h.hands[0].indexOf(c), 1);
  h = act(h, 0, { t: "discard", card: keep.at(-1) });
  assert.equal(h.phase, "scored");
  assert.equal(h.hand.out, 0);
  assert.equal(h.hand.lines[0].natural, 1);
  assert.equal(h.hand.lines[0].out, 100);
  assert.equal(h.scores[0], h.hand.lines[0].total);
  assert.equal(canasta.turnOf(h), -1);
  // Anyone deals the next hand.
  const n = act(h, 1, { t: "next" });
  assert.equal(n.deal, h.deal + 1);
  conserved(n);
});

test("computers play whole games through tick, cards kept, and the game ends at the target", () => {
  for (const [people, settings] of [[players(1), { table: 2, target: 1500 }], [players(1), { target: 1500 }], [players(2), { target: 1500, pair: 1 }]]) {
    let g = newGame(people, settings, 99);
    for (const p of people.keys()) g = removePlayer(g, p);
    let now = 0, steps = 0;
    while (!g.done) {
      assert.ok(++steps < 20000, "game never ended");
      now += 1000;
      const next = tick(g, now);
      if (next) { g = next; if (g.phase !== "scored") conserved(g); }
      else if (g.phase !== "scored") assert.fail("a computer didn't move");
      else now += 30000;
    }
    assert.ok(Math.max(...g.scores) >= g.target);
    assert.ok(canasta.result(g).lines.length === 2);
  }
});

test("the hub sees only the people's turns", () => {
  const g = newGame(players(1), {}, 5);
  const computer = g.order.find(p => p !== 0);
  assert.equal(canasta.turnOf({ ...g, turn: computer }), -1);
  assert.equal(canasta.turnOf({ ...g, turn: 0 }), 0);
  assert.equal(act(g, computer === g.turn ? 0 : computer, { t: "draw" }), null);
});

test("the pile: melding the last card with it ends the hand", () => {
  const tens = [0, 1, 2, 3].flatMap(s => [C(10, s), C(10, s, 1)]).slice(0, 7);
  const g = table([C(9, 3)], { pile: [C(9, 0, 1)], melds: [[{ rank: 10, cards: tens }, { rank: 9, cards: [C(9, 0), C(9, 1), C(9, 2)] }], []] });
  const n = act(g, 0, { t: "take", with: [C(9, 3)], melds: [] });
  assert.equal(n.hands[0].length, 0);
  assert.equal(n.hand.out, 0);
});

test("the pile: its last card may be the one that completes the canasta to go out with", () => {
  const nines = [0, 1, 2].flatMap(s => [C(9, s), C(9, s, 1)]);
  const g = table([C(5, 0)], { pile: [C(9, 3)], melds: [[{ rank: 9, cards: nines }], []] });
  const n = act(g, 0, { t: "take", with: [], melds: [] });
  assert.ok(n, "allowed");
  assert.equal(n.melds[0][0].cards.length, 7);
  assert.deepEqual(n.hands[0], [C(5, 0)]);
  // One short of a canasta, a single card must stay in hand.
  assert.equal(act(table([C(9, 3)], { pile: [C(9, 3, 1)], melds: [[{ rank: 9, cards: nines.slice(0, 4) }], []] }), 0, { t: "take", with: [C(9, 3)], melds: [] }), null);
});

test("the pile: a red 3 under it is laid down, not kept in hand", () => {
  const g = table([C(13, 0), C(13, 1), C(5, 0), C(6, 0), C(7, 0)], { pile: [C(3, 1), C(8, 0), C(13, 2)], melds: [[{ rank: 10, cards: [C(10, 0), C(10, 1), C(10, 2)] }], []] });
  const n = act(g, 0, { t: "take", with: [C(13, 0), C(13, 1)], melds: [] });
  assert.deepEqual(n.red3[0], [C(3, 1)]);
  assert.deepEqual([...n.hands[0]].sort((a, b) => a - b), [C(5, 0), C(6, 0), C(7, 0), C(8, 0)].sort((a, b) => a - b));
});

const TENS = [C(10, 0), C(10, 1), C(10, 2), C(10, 3), C(10, 0, 1), C(10, 1, 1), C(10, 2, 1)];
// Seat 0 holds five of these seven cards, draws the last two and melds them all at once: out.
const allAtOnce = (cards, extra) => act(act(table(cards.slice(0, 5), { stock: [C(5, 0), ...cards.slice(5)], ...extra }), 0, { t: "draw" }), 0, { t: "meld", melds: [{ rank: 10, cards }] });

test("going out all at once is worth 200, but 100 once the team has melded", () => {
  const { lines, out } = allAtOnce(TENS).hand;
  assert.equal(out, 0);
  assert.deepEqual([lines[0].cards, lines[0].natural, lines[0].out, lines[0].total], [70, 1, 200, 70 + 500 + 200]);
  assert.equal(lines[1].out, 0);
  const later = allAtOnce(TENS, { meldedBy: [true, false], melds: [[{ rank: 6, cards: [C(6, 0), C(6, 1), C(6, 2)] }], []] }).hand.lines[0];
  assert.deepEqual([later.cards, later.out, later.total], [85, 100, 85 + 500 + 100]);
});

test("a canasta with wild cards is worth 300, and jokers count 50 each", () => {
  const line = allAtOnce([...TENS.slice(0, 4), J(0), J(1), C(2, 0)]).hand.lines[0];
  assert.deepEqual([line.cards, line.natural, line.mixed, line.total], [40 + 100 + 20, 0, 1, 160 + 300 + 200]);
});

test("red 3s: 100 each and 800 for all four, against a team that hasn't melded", () => {
  const four = [C(3, 1), C(3, 2), C(3, 1, 1), C(3, 2, 1)];
  const red = (a, b) => allAtOnce(TENS, { red3: [a, b] }).hand.lines.map(l => l.red3);
  assert.deepEqual(red(four.slice(0, 2), four.slice(2)), [200, -200]);
  assert.equal(red(four, [])[0], 800);
  assert.equal(red([], four)[1], -800);
});
