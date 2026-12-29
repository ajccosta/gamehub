import { test } from "node:test";
import assert from "node:assert/strict";
import "./steady.mjs";
import {
  newGame, act, removePlayer, scores, scoreCard, corridors, spots, homes, threeOf, cardFor, edgeHab,
  TILES, DECK_SIZE, CARDS, ANIMAL, HAB, PER_ANIMAL, key,
} from "../src/games/cascais/rules.js";
import cascais from "../src/games/cascais/index.js";
import { readSettings } from "../src/settings.js";
import { scope } from "../src/i18n.js";

const { tr } = scope("cascais");

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const zero = () => 0;
const rnd = n => Math.floor(Math.random() * n);
const start = (n = 2, settings = {}) => { const g = newGame(players(n), settings, zero); g.turn = 0; return g; };
const must = (g, seat, a) => { const n = act(g, seat, a); assert.ok(n, `refused ${JSON.stringify(a)}`); return n; };
const tileOf = (h, w) => TILES.findIndex(t => !t.starter && t.h.join(" ") === h && (!w || t.w.includes(w)));
// A board of wildlife on keystones of one habitat: {"q,r": animal}.
const board = (wild, h = "forest") => Object.fromEntries(Object.entries(wild).map(([k, w]) => [k, { t: tileOf(h), rot: 0, w }]));
const at = (...cells) => Object.fromEntries(cells.map(([q, r, w]) => [key(q, r), w]));
const card = (animal, set) => cardFor(animal, set);

test("the tiles: 85 to draw, 25 keystones, every animal on some tile of each habitat it likes", () => {
  assert.equal(DECK_SIZE, 85);
  const deck = TILES.slice(0, DECK_SIZE);
  assert.equal(deck.filter(t => t.key).length, 25);
  assert.ok(deck.every(t => t.w.length >= 1 && t.w.length <= 3 && new Set(t.w).size === t.w.length));
  for (const w of ANIMAL) assert.ok(deck.some(t => t.w.includes(w)), w);
  assert.equal(TILES.length - DECK_SIZE, 15); // five starter habitats of three
  // Every card is one entry, one per animal per set.
  for (const w of ANIMAL) for (const s of ["A", "B"]) assert.equal(CARDS.filter(c => c.animal === w && c.set === s).length, 1);
});

test("new game: starter habitats down, a market of four, 20 turns of tiles each", () => {
  const g = start(3);
  assert.equal(g.deck.length + 4, 63);
  assert.ok(g.players.every(p => Object.keys(p.board).length === 3 && p.nature === 0));
  assert.ok(g.market.tiles.every(t => t !== null) && g.market.tokens.every(Boolean));
  assert.equal(g.bag.length + 4, PER_ANIMAL * 5);
  assert.deepEqual(g.cards, { bear: "A", elk: "A", salmon: "A", hawk: "A", fox: "A" });
  assert.deepEqual(start(2, { cards: 1 }).cards.bear, "B");
  assert.equal(start(1, { turns: 12 }).deck.length + 4, 15);
});

test("taking a pair places the tile next to yours, then the token goes on a tile that takes it", () => {
  let g = start();
  g.market.tiles[1] = tileOf("forest", "elk");
  g.market.tokens[1] = "elk";
  assert.equal(act(g, 1, { type: "take", tile: 1, token: 1, q: 1, r: 0, rot: 0 }), null, "not your turn");
  assert.equal(act(g, 0, { type: "take", tile: 1, token: 1, q: 5, r: 5, rot: 0 }), null, "not touching");
  assert.equal(act(g, 0, { type: "take", tile: 1, token: 1, q: 0, r: 0, rot: 0 }), null, "taken hex");
  assert.equal(act(g, 0, { type: "take", tile: 1, token: 2, q: 1, r: 0, rot: 0 }), null, "split pair needs a chestnut");
  g = must(g, 0, { type: "take", tile: 1, token: 1, q: 1, r: 0, rot: 0 });
  assert.equal(g.phase, "token");
  assert.equal(g.hold, "elk");
  assert.ok(homes(g.players[0].board, "elk").includes("1,0"));
  assert.equal(act(g, 0, { type: "token", at: "9,9" }), null);
  g = must(g, 0, { type: "token", at: "1,0" });
  assert.equal(g.players[0].board["1,0"].w, "elk");
  assert.equal(g.players[0].nature, 1, "a keystone pays a chestnut");
  assert.equal(g.players[0].turns, 1);
  assert.equal(g.turn, 1);
  assert.ok(g.market.tiles.every(t => t !== null) && g.market.tokens.every(Boolean), "the market refills");
});

test("a chestnut takes any tile with any token, or swaps any tokens", () => {
  let g = start();
  g.players[0].nature = 2;
  g.market.tokens = ["bear", "elk", "fox", "hawk"];
  g = must(g, 0, { type: "wipe", slots: [0, 2] });
  assert.equal(g.players[0].nature, 1);
  assert.equal(g.bag.length + 4, PER_ANIMAL * 5);
  assert.equal(act(g, 0, { type: "wipe", slots: [1, 1] }), null);
  const tile = g.market.tiles[3], token = g.market.tokens[0];
  g = must(g, 0, { type: "take", tile: 3, token: 0, q: 1, r: 0, rot: 2 });
  assert.equal(g.players[0].nature, 0);
  assert.equal(g.players[0].board["1,0"].t, tile);
  assert.equal(g.hold, token);
  g = must(g, 0, { type: "token", at: null });
  assert.equal(g.bag.length + 4, PER_ANIMAL * 5, "a token put back goes in the bag");
  assert.equal(act(g, 1, { type: "wipe", slots: [0] }), null, "no chestnuts");
});

test("market: four alike are wiped for free, three alike may be swapped once a turn", () => {
  let g = start();
  g.market.tokens = ["bear", "bear", "bear", "fox"];
  assert.equal(threeOf(g), "bear");
  g.bag = ["elk", "elk", "elk", "elk"];
  g = must(g, 0, { type: "cull" });
  assert.deepEqual(g.market.tokens, ["elk", "elk", "elk", "fox"]);
  assert.equal(g.bag.filter(w => w === "bear").length, 3, "the swapped tokens go back");
  assert.equal(act(g, 0, { type: "cull" }), null, "once a turn");
  g = start();
  g.market.tokens = ["bear", "fox", "elk", "hawk"];
  assert.equal(act(g, 0, { type: "cull" }), null);
  // Swapping three into four alike wipes all four for free.
  g.market.tokens = ["bear", "bear", "bear", "elk"];
  g.bag = ["elk", "elk", "elk"];
  g = must(g, 0, { type: "cull" });
  assert.ok(g.log.some(l => tr(l).includes("wiped")));
  assert.ok(!g.market.tokens.every(w => w === g.market.tokens[0]));
  assert.ok(g.market.tokens.every(Boolean));
  assert.equal(g.bag.length, 3);
});

test("bear cards: pairs (A) and trios (B)", () => {
  const b = board(at([0, 0, "bear"], [1, 0, "bear"], [5, 0, "bear"], [6, 0, "bear"], [0, 5, "bear"], [1, 5, "bear"], [2, 5, "bear"]));
  assert.equal(scoreCard(b, card("bear", "A")), 11); // two pairs; the three don't count
  assert.equal(scoreCard(b, card("bear", "B")), 10); // one trio
  assert.equal(scoreCard(board(at([0, 0, "bear"], [1, 0, "fox"])), card("bear", "A")), 0);
});

test("elk cards: lines (A) split for the most points, herds (B) by shape", () => {
  // A line of 3 and a lone elk beside the middle: line 9 + lone 2.
  const b = board(at([0, 0, "elk"], [1, 0, "elk"], [2, 0, "elk"], [1, 1, "elk"]));
  assert.equal(scoreCard(b, card("elk", "A")), 11);
  // Five in a row: 4 + 1 = 15 beats nothing better.
  const five = board(at(...[0, 1, 2, 3, 4].map(q => [q, 0, "elk"])));
  assert.equal(scoreCard(five, card("elk", "A")), 15);
  // A diamond (two triangles) is 13 as a herd; as lines it's best as two pairs (10).
  const diamond = board(at([0, 0, "elk"], [1, 0, "elk"], [0, 1, "elk"], [1, -1, "elk"]));
  assert.equal(scoreCard(diamond, card("elk", "B")), 13);
  assert.equal(scoreCard(diamond, card("elk", "A")), 10);
  // A triangle is 9 as a herd.
  assert.equal(scoreCard(board(at([0, 0, "elk"], [1, 0, "elk"], [0, 1, "elk"])), card("elk", "B")), 9);
});

test("salmon cards: runs, broken by a salmon touching three", () => {
  const run = board(at([0, 0, "salmon"], [1, 0, "salmon"], [2, 0, "salmon"], [2, 1, "salmon"]));
  assert.equal(scoreCard(run, card("salmon", "A")), 12);
  assert.equal(scoreCard(run, card("salmon", "B")), 11);
  // A salmon with three salmon around it spoils the whole group.
  const fork = board(at([0, 0, "salmon"], [1, 0, "salmon"], [-1, 0, "salmon"], [0, 1, "salmon"], [5, 5, "salmon"]));
  assert.equal(scoreCard(fork, card("salmon", "A")), 2);
});

test("hawk cards: lone hawks (A), lone hawks in sight of another (B)", () => {
  const b = board(at([0, 0, "hawk"], [3, 0, "hawk"], [0, 3, "hawk"], [5, 1, "hawk"], [6, 1, "hawk"]));
  assert.equal(scoreCard(b, card("hawk", "A")), 8);  // three lone hawks
  assert.equal(scoreCard(b, card("hawk", "B")), 9);  // all three see another along a line
  const apart = board(at([0, 0, "hawk"], [2, 1, "hawk"]));
  assert.equal(scoreCard(apart, card("hawk", "B")), 0);
});

test("fox cards: different neighbours (A), pairs of neighbours (B)", () => {
  const b = board(at([0, 0, "fox"], [1, 0, "bear"], [1, -1, "bear"], [0, 1, "elk"], [-1, 1, "fox"], [-1, 0, "elk"]));
  assert.equal(scoreCard(b, card("fox", "A")), 3 + 2); // fox at 0,0: bear, elk, fox; fox at -1,1: fox, elk
  assert.equal(scoreCard(b, card("fox", "B")), 5 + 3); // two bears and two elk by the first fox; two elk by the second
});

test("corridors join tiles only where both touching edges show the habitat", () => {
  const f = tileOf("forest"), fr = tileOf("forest river");
  const b = {
    "0,0": { t: f, rot: 0, w: null },
    "1,0": { t: fr, rot: 0, w: null },   // forest on edges 0–2, river on 3–5: its west edge (4) is river
    "2,0": { t: f, rot: 0, w: null },
  };
  assert.equal(edgeHab(b["1,0"], 4), "river");
  assert.deepEqual(corridors(b).forest, 2); // 1,0 joins 2,0 through its east edge, not 0,0
  b["1,0"].rot = 3;                          // turned half round: forest faces west
  assert.deepEqual(corridors(b).forest, 2);
  b["1,0"].rot = 2;                          // forest on edges 2–4: west and ... not east
  assert.equal(corridors(b).forest, 2);
  b["2,0"] = { t: fr, rot: 1, w: null };     // forest 1–3: its west edge is river
  assert.equal(corridors(b).river, 2);
});

test("scores: corridor bonuses by player count, chestnuts count", () => {
  const g = start(3), f = tileOf("forest");
  const line = n => Object.fromEntries(Array.from({ length: n }, (_, q) => [key(q, 5), { t: f, rot: 0, w: null }]));
  g.players[0].board = line(5); g.players[1].board = line(3); g.players[2].board = line(3);
  g.players[0].nature = 2;
  let s = scores(g);
  assert.deepEqual(s.map(x => x.habitats.forest), [5, 3, 3]);
  assert.deepEqual(s.map(x => x.bonus.forest), [3, 1, 1]);
  assert.equal(s[0].total, 5 + 3 + 2);
  g.players[1].board = line(5);
  assert.deepEqual(scores(g).map(x => x.bonus.forest), [2, 2, 0]);
  g.players[2].board = line(5);
  assert.deepEqual(scores(g).map(x => x.bonus.forest), [1, 1, 1]);
  const two = start(2);
  two.players[0].board = line(4); two.players[1].board = line(2);
  assert.deepEqual(scores(two).map(x => x.bonus.forest), [2, 0]);
  const solo = start(1);
  solo.players[0].board = line(7);
  assert.equal(scores(solo)[0].bonus.forest, 2);
});

test("leaving: the turn moves on; one player left wins", () => {
  let g = start(3);
  g = must(g, 0, { type: "take", tile: 0, token: 0, q: 1, r: 0, rot: 0 });
  g = removePlayer(g, 0);
  assert.equal(g.turn, 1);
  assert.equal(g.phase, "pick");
  assert.ok(g.market.tiles.every(t => t !== null));
  g = removePlayer(g, 2);
  assert.ok(g.done);
  assert.deepEqual(g.winners, [1]);
});

test("random full games end after every player's turns, with consistent tokens", () => {
  for (let round = 0; round < 12; round++) {
    const n = 1 + round % 4, turns = round % 3 ? 20 : 12;
    let g = newGame(players(n), { cards: round % 3, turns }, rnd);
    let moves = 0;
    while (!g.done) {
      const s = g.turn, p = g.players[s];
      if (threeOf(g) && !g.culled && Math.random() < .3) g = must(g, s, { type: "cull" });
      if (p.nature && Math.random() < .2) g = must(g, s, { type: "wipe", slots: [rnd(4)] });
      const sp = spots(p.board), [q, r] = sp[rnd(sp.length)].split(",").map(Number);
      const i = rnd(4), j = g.players[s].nature && Math.random() < .3 ? rnd(4) : i;
      g = must(g, s, { type: "take", tile: i, token: j, q, r, rot: rnd(6) });
      const h = homes(g.players[s].board, g.hold);
      g = must(g, s, { type: "token", at: h.length && Math.random() < .9 ? h[rnd(h.length)] : null });
      const placed = g.players.reduce((a, p) => a + Object.values(p.board).filter(c => c.w).length, 0);
      if (!g.done) assert.equal(g.bag.length + placed + 4, PER_ANIMAL * 5);
      assert.ok(++moves <= turns * n);
    }
    assert.equal(moves, turns * n);
    assert.ok(g.players.every(p => Object.keys(p.board).length === turns + 3));
    const res = cascais.result(g);
    assert.ok(res.winners.length >= 1);
    assert.ok(res.lines.length >= n);
    assert.ok(g.final.every(Number.isInteger));
  }
});

test("settings: defaults and validation", () => {
  assert.deepEqual(readSettings(cascais.settings), { cards: 0, turns: 20 });
  assert.deepEqual(readSettings(cascais.settings, { cards: 7, turns: 12 }), { cards: 0, turns: 12 });
  assert.ok(HAB.length === 5);
});

// Everybody's turns had, with a strip of so many forest tiles and so many chestnuts each.
function allTurns(lens, nature) {
  const g = start(lens.length);
  lens.forEach((len, i) => {
    g.players[i].board = Object.fromEntries(Array.from({ length: len }, (_, q) => [key(q, 5), { t: tileOf("forest"), rot: 0, w: null }]));
    Object.assign(g.players[i], { nature: nature[i], turns: g.turnsEach });
  });
  return g;
}

test("level on points: the most chestnuts wins, and level on those too they share it", () => {
  // A third player leaving then ends the game, and the points are counted.
  const end = (lens, nature) => { const g = removePlayer(allTurns([...lens, 1], [...nature, 0]), 2); assert.ok(g.done); return g; };
  const g = end([5, 3], [0, 4]);
  assert.equal(g.final[0], g.final[1]);
  assert.deepEqual(g.winners, [1]);
  assert.deepEqual(end([4, 4], [2, 2]).winners, [0, 1]);
});

test("leaving mid-turn: the token in hand goes back in the bag, and the others' turns being over ends the game", () => {
  const count = g => g.bag.length + g.market.tokens.filter(Boolean).length + (g.hold ? 1 : 0) + g.players.flatMap(p => Object.values(p.board)).filter(c => c.w).length;
  let g = start(3);
  g.players[1].turns = g.players[2].turns = g.turnsEach;
  g.players[0].turns = g.turnsEach - 1;
  g.market.tiles[1] = tileOf("forest", g.market.tokens[1]);
  const all = count(g), [q, r] = spots(g.players[0].board)[0].split(",").map(Number);
  g = must(g, 0, { type: "take", tile: 1, token: 1, q, r, rot: 0 });
  assert.ok(g.hold);
  g = removePlayer(g, 0);
  assert.equal(g.hold, null);
  assert.equal(count(g), all);
  assert.ok(g.done && g.final);
  assert.ok(g.winners.length && !g.winners.includes(0));
});
