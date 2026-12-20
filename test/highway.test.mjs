import { test } from "node:test";
import assert from "node:assert/strict";
import highway from "../src/games/highway/index.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));

test("only the first seat sets up the race, once", () => {
  const g = highway.newGame(players(3), {}, 1234);
  assert.equal(g.room, null);
  assert.equal(highway.act(g, 1, { t: "room", room: 5, a: "wss://x" }), null);
  assert.equal(highway.act(g, 0, { t: "room", room: "5", a: "wss://x" }), null);
  const r = highway.act(g, 0, { t: "room", room: 5, a: "wss://x" });
  assert.deepEqual([r.room, r.a], [5, "wss://x"]);
  assert.equal(highway.act(r, 0, { t: "room", room: 6, a: "wss://y" }), null);
  assert.equal(highway.act(r, 0, { t: "nope" }), null);
  assert.equal(highway.result(r), null);
});

test("the finish order ends the race and its first is the winner", () => {
  let g = highway.newGame(players(3), {}, 1);
  assert.equal(highway.act(g, 0, { t: "result", places: ["P1"] }), null, "no result before there's a race");
  g = highway.act(g, 0, { t: "room", room: 2, a: "a" });
  g = highway.act(g, 0, { t: "result", places: ["P2", "P0", "P1"] });
  assert.ok(g.done);
  assert.deepEqual(highway.result(g).winners, [2]);
  assert.deepEqual(highway.result(g).lines, ["P2", "P0", "P1"]);
  assert.equal(highway.score(g, 0), "2");
  assert.equal(highway.act(g, 0, { t: "result", places: ["P0"] }), null);
});

test("a race that can't be set up ends with nobody winning", () => {
  const g = highway.act(highway.newGame(players(2), {}, 1), 0, { t: "failed", why: "down" });
  assert.deepEqual(highway.result(g), { winners: [], title: "No race", lines: [] });
  assert.equal(highway.status(g), "down");
});

test("everyone leaving ends it", () => {
  let g = highway.newGame(players(2), {}, 1);
  g = highway.removePlayer(g, 0);
  assert.ok(!g.done);
  g = highway.removePlayer(g, 1);
  assert.ok(g.done);
  assert.deepEqual(highway.result(g).winners, []);
});
