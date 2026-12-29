import { test } from "node:test";
import assert from "node:assert/strict";
import "./steady.mjs";
import { newGame, act, fits, spots, areas, claimable, owners, removePlayer, TILES, FOLLOWERS, key } from "../src/games/lissabonne/rules.js";
import lissabonne from "../src/games/lissabonne/index.js";
import { readSettings } from "../src/settings.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const zero = () => 0;
const start = (n = 2, settings = {}) => { const g = newGame(players(n), settings, zero); g.turn = 0; return g; };
const must = (g, seat, a) => { const n = act(g, seat, a); assert.ok(n, `refused ${JSON.stringify(a)}`); return n; };
// Hand the player on turn a given tile, place it, and put a follower on feature f (or none).
const play = (g, k, x, y, r, f = -1) => {
  g = structuredClone(g); g.tile = k;
  g = must(g, g.turn, { type: "place", x, y, r });
  return g.phase === "follow" ? must(g, g.turn, { type: "follow", f }) : g;
};
const feat = (k, t, n = 0) => TILES[k].features.map((ft, i) => ft.t === t ? i : -1).filter(i => i >= 0)[n];

test("the tile set: 72 tiles in 24 kinds, every segment of every tile owned", () => {
  const all = Object.values(TILES);
  assert.equal(all.length, 24);
  assert.equal(all.reduce((a, t) => a + t.count, 0), 72);
  for (const t of all) assert.ok(t.owner.every(f => f >= 0), t.k);
  // Fields know the cities beside them: D's field under the city does, the one past the road doesn't.
  assert.deepEqual(TILES.D.features[2].cities, [0]);
  assert.deepEqual(TILES.D.features[3].cities, []);
  assert.deepEqual(TILES.S.features[2].cities, [0]);
  assert.deepEqual(TILES.S.features[3].cities, [0]);
  assert.deepEqual(TILES.H.features[2].cities, [0, 1]);
});

test("new game: the start tile down, the rest shuffled, a tile drawn", () => {
  const g = start(3);
  assert.deepEqual(Object.keys(g.board), ["0,0"]);
  assert.equal(g.deck.length + 1, 71);
  assert.ok(g.tile);
  assert.ok(g.players.every(p => p.left === FOLLOWERS && p.score === 0));
  assert.equal(newGame(players(2), { length: 40 }, zero).deck.length, 38);
});

test("tiles must touch the map and match every edge", () => {
  const g = start();
  // Start tile D: city north, road east–west, field south.
  assert.ok(fits(g, "E", 0, -1, 2));   // city south meets the city
  assert.ok(!fits(g, "E", 0, -1, 0));  // field south against a city
  assert.ok(!fits(g, "E", 5, 5, 2));   // not touching
  assert.ok(fits(g, "U", 1, 0, 1));    // road east–west continues
  assert.ok(!fits(g, "U", 1, 0, 0));
  assert.ok(spots(g, "C").every(s => s.x === 0 && s.y === -1));
  assert.equal(act(structuredClone({ ...g, tile: "E" }), 0, { type: "place", x: 0, y: -1, r: 0 }), null);
  assert.equal(act(g, 1, { type: "place", x: 0, y: -1, r: 2 }), null); // not your turn
});

test("a finished city scores 2 a tile, and the follower comes home", () => {
  let g = start();
  g = play(g, "E", 0, -1, 2, feat("E", "city"));
  assert.equal(g.players[0].score, 4);
  assert.equal(g.players[0].left, FOLLOWERS);
  assert.equal(g.board["0,-1"].m, null);
  assert.equal(g.turn, 1);
  assert.equal(g.phase, "place");
});

test("shields add to a city; unfinished at the end it's worth half", () => {
  let g = start();
  g = play(g, "M", 0, -1, 3, feat("M", "city")); // city south and west, open to the west
  const a = areas(g).of("0,-1", 0);
  assert.equal(a.open, true);
  assert.equal(a.shields, 1);
  g.deck = []; g.tile = "E";
  g = play(g, "E", 0, 1, 2);                      // anything: then the pile is empty
  assert.equal(g.done, true);
  assert.equal(g.players[0].score, 3);            // 2 tiles + 1 shield
  assert.deepEqual(lissabonne.result(g).winners, [0]);
});

test("roads score a point a tile once both ends close", () => {
  let g = start();
  g = play(g, "W", 1, 0, 0, feat("W", "road", 2));   // junction east: the road west from it to the start
  assert.equal(g.players[0].score, 0);
  g = play(g, "L", -1, 0, 0);                         // L's junction closes the west end
  // Player 0's road: W's west arm, the start tile, L's east arm = 3 tiles.
  assert.equal(g.players[0].score, 3);
  assert.equal(g.players[0].left, FOLLOWERS);
});

test("you can't claim an area someone already holds", () => {
  let g = start();
  g = play(g, "U", 1, 0, 1, feat("U", "road"));
  g.tile = "U";
  g = must(g, 1, { type: "place", x: 2, y: 0, r: 1 });
  assert.ok(!claimable(g).includes(feat("U", "road")));
  assert.ok(claimable(g).includes(feat("U", "field")));
  assert.equal(act(g, 1, { type: "follow", f: feat("U", "road") }), null);
});

test("a cloister scores 9 when surrounded", () => {
  let g = start();
  // Cloister B south of the start, then fill the 8 squares around it with plain fields.
  g = play(g, "B", 0, 1, 0, feat("B", "cloister"));
  for (const [x, y] of [[-1, 1], [1, 1], [-1, 2], [0, 2], [1, 2]]) g = play(g, "B", x, y, 0);
  assert.equal(g.players[0].score, 0);
  // The row above is the start row: road ends either side.
  g = play(g, "U", -1, 0, 1); g = play(g, "U", 1, 0, 1);
  assert.equal(g.players[0].score, 9);
});

test("farmers score 3 for each finished city their field borders, at the end", () => {
  let g = start();
  g = play(g, "E", 0, -1, 2);                         // closes the start city
  g = play(g, "U", 1, 0, 1, feat("U", "field", 1));   // P1 farms the field north of the road
  g.deck = []; g.tile = "U";
  g = play(g, "U", -1, 0, 1);
  assert.equal(g.players[1].score, 3);
  // Farmers off: no field to claim.
  let h = start(2, { farmers: 0 }); h.tile = "U";
  h = must(h, 0, { type: "place", x: 1, y: 0, r: 1 });
  assert.ok(claimable(h).every(f => TILES.U.features[f].t !== "field"));
});

test("a tile that fits nowhere is put aside", () => {
  let g = start();
  g.deck = ["E", "C"];
  g = play(g, "U", 1, 0, 1);              // the start's city is still open: C fits there
  assert.equal(g.tile, "C");
  assert.equal(g.discarded, 0);
  g.deck = ["E", "C"];
  g = play(g, "E", 0, -1, 2);             // closes it: now C fits nowhere
  assert.equal(g.discarded, 1);
  assert.equal(g.tile, "E");
});

test("leaving: the turn moves on; one player left wins", () => {
  let g = start(3);
  g = removePlayer(g, 0);
  assert.equal(g.turn, 1);
  g = removePlayer(g, 2);
  assert.deepEqual(lissabonne.result(g).winners, [1]);
});

test("random full games stay consistent", () => {
  for (let round = 0; round < 15; round++) {
    let g = newGame(players(2 + round % 4), { farmers: round % 2, length: 72 }, n => Math.floor(Math.random() * n));
    let moves = 0;
    while (!g.done) {
      const s = spots(g, g.tile), pick = s[Math.floor(Math.random() * s.length)];
      g = must(g, g.turn, { type: "place", x: pick.x, y: pick.y, r: pick.turns[0] });
      if (g.phase === "follow") {
        const c = claimable(g);
        g = must(g, g.turn, { type: "follow", f: Math.random() < .5 && c.length ? c[0] : -1 });
      }
      const onBoard = Object.values(g.board).filter(c => c.m);
      g.players.forEach((p, i) => assert.equal(p.left + onBoard.filter(c => c.m.s === i).length, FOLLOWERS));
      assert.ok(++moves <= 72);
    }
    assert.equal(Object.keys(g.board).length + g.discarded, 72);
    assert.ok(Object.values(g.board).every(c => !c.m));
    assert.ok(lissabonne.result(g).winners.length >= 1);
  }
});

test("settings: defaults and validation", () => {
  assert.deepEqual(readSettings(lissabonne.settings), { farmers: 1, length: 72 });
  assert.deepEqual(readSettings(lissabonne.settings, { farmers: 0, length: 5 }), { farmers: 0, length: 72 });
});

test("a road joined by the followers of two players pays them both in full; with more on it, one takes it all", () => {
  let g = start(2);
  const road = feat(g.board["0,0"].k, "road");
  g.board["0,0"].m = { f: road, s: 0 };
  g.board["1,0"] = { k: "U", r: 1, m: { f: feat("U", "road"), s: 1 } };
  g.players.forEach(p => { p.left = FOLLOWERS - 1; });
  const shut = g => play(play(g, "W", 2, 0, 0), "L", -1, 0, 0);
  const both = shut(g);
  assert.deepEqual(both.players.map(p => p.score), [4, 4], "a road of four tiles");
  assert.deepEqual(both.players.map(p => p.left), [FOLLOWERS, FOLLOWERS], "the followers come back");
  assert.deepEqual(owners({ men: [{ s: 0 }, { s: 1 }, { s: 1 }] }), [1]);
  assert.deepEqual(owners({ men: [{ s: 2 }, { s: 0 }, { s: 1 }, { s: 0 }, { s: 2 }] }), [0, 2]);
  assert.deepEqual(owners({ men: [] }), []);
});

test("an unfinished cloister scores itself and the squares filled around it when the tiles run out", () => {
  const g = start(); g.deck = [];
  const s = play(g, "B", 0, 1, 0, feat("B", "cloister"));
  assert.ok(s.done);
  assert.deepEqual(s.players.map(p => p.score), [2, 0]);
  assert.deepEqual(s.winners, [0]);
});

test("with no followers left, placing the tile ends the turn", () => {
  const g = start(); g.tile = "U";
  const a = { type: "place", x: 1, y: 0, r: 1 };
  assert.deepEqual([must(g, 0, a).phase, must(g, 0, a).turn], ["follow", 0]);
  g.players[0].left = 0;
  const s = must(g, 0, a);
  assert.deepEqual([s.phase, s.turn], ["place", 1]);
});

test("leaving before choosing a follower: the tile stays and the turn passes on", () => {
  const g = start(3); g.tile = "U";
  const placed = must(g, 0, { type: "place", x: 1, y: 0, r: 1 });
  const s = removePlayer(placed, 0);
  assert.equal(s.board["1,0"].k, "U"); assert.equal(s.board["1,0"].m, null);
  assert.deepEqual([s.phase, s.turn, s.done], ["place", 1, placed.done]);
  assert.ok(s.tile, "the next player has a tile");
  const last = removePlayer({ ...structuredClone(placed), deck: [] }, 0);
  assert.ok(last.done);
  assert.deepEqual(last.winners, [1, 2], "level, without the one who left");
});
