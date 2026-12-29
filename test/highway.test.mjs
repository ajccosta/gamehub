import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import highway from "../src/games/highway/index.js";
import { CARS, MAPS } from "../src/games/highway/catalogue.js";
import { climbOf, pointsOf } from "../src/games/highway/land.js";
import { readSettings } from "../src/settings.js";

const packed = path => JSON.parse(readFileSync(new URL(`../src/games/highway/${path}.json`, import.meta.url)));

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

test("the lobby's settings pick the race: track, car and the rest, unknown values falling back", () => {
  const players = [{ name: "A", color: 0 }, { name: "B", color: 1 }];
  assert.deepEqual(highway.newGame(players, {}, 1).race,
    { track: "voronoi", car: "sprint", laps: 3, size: 60, hills: 60, collisions: 0 });
  assert.deepEqual(highway.newGame(players, { track: 1, car: 10, laps: 5, size: 120, hills: 0, collisions: 1 }, 1).race,
    { track: "circuit", car: "formula", laps: 5, size: 120, hills: 0, collisions: 1 });
  assert.deepEqual(highway.newGame(players, { track: 99, car: -1, laps: 7 }, 1).race,
    { track: "voronoi", car: "sprint", laps: 3, size: 60, hills: 60, collisions: 0 });
  const laps = highway.settings.find(s => s.key === "laps");
  assert.ok(laps.hidden({ track: 4 }) && !laps.hidden({ track: 0 }), "a hill climb has no laps");
});

test("the race runs on the map the lobby shows, and the same map twice is two games", () => {
  const g = highway.newGame(players(2), { map: 3 }, 1000), again = highway.newGame(players(2), { map: 3 }, 2000);
  assert.equal(g.seed, MAPS[3].seed);
  assert.equal(again.seed, g.seed);
  assert.notEqual(again.id, g.id);
  assert.ok(!("map" in g.race) && !("undefined" in g.race), "the race server only gets fields it knows");
});

test("a new room starts on any of the maps, and keeps the one it has", () => {
  const seen = new Set(Array.from({ length: 300 }, () => readSettings(highway.settings).map));
  assert.ok(seen.size > 10 && [...seen].every(m => MAPS[m]));
  assert.equal(readSettings(highway.settings, { map: 7 }).map, 7);
});

test("every track and car the lobby can pick has its picture", () => {
  const options = key => highway.settings.find(d => d.key === key).options(2).map(([v]) => v);
  for (const track of options("track")) for (const size of options("size")) for (const hills of options("hills")) {
    const { race } = highway.newGame(players(2), { track, size, hills }, 1);
    const list = packed(`tracks/${race.track}-${size}${race.track === "climb" ? `-${hills}` : ""}`);
    assert.equal(list.length, MAPS.length);
    for (const t of list) {
      assert.ok(t.length > 0 && Number.isFinite(climbOf(t, hills)), `${race.track} ${size} ${hills}`);
      assert.ok(pointsOf(t).every(([x, z]) => x > t.view[0] && x < t.view[0] + t.view[2] && z > t.view[1] && z < t.view[1] + t.view[2]), "the line is on its map");
    }
  }
  for (const car of CARS) {
    const { groups, at, index } = packed(`cars/${car.id}`);
    const corners = Buffer.from(at, "base64").length / 6, order = new Uint16Array(new Uint8Array(Buffer.from(index, "base64")).buffer);
    assert.equal(groups.reduce((n, g) => n + g.count, 0), order.length, car.id);
    assert.ok(order.every(i => i < corners), car.id);
  }
});

test("when the first seat leaves, the next one still in speaks for the race", () => {
  const room = { t: "room", room: 7, a: "wss://x" }, result = { t: "result", places: ["P2", "P1"] };
  let g = highway.removePlayer(highway.newGame(players(3), {}, 1), 0);
  assert.equal(highway.act(g, 0, room), null);
  assert.equal(highway.act(g, 2, room), null);
  g = highway.act(g, 1, room);
  assert.equal(g.room, 7);
  assert.equal(highway.act(g, 0, result), null);
  assert.deepEqual(highway.result(highway.act(g, 1, result)).winners, [2]);
  // Leaving once the race is on hands the finish order over just the same.
  g = highway.removePlayer(highway.act(highway.newGame(players(2), {}, 1), 0, room), 0);
  assert.deepEqual(highway.result(highway.act(g, 1, { t: "result", places: ["P1"] })).winners, [1]);
});

test("a race that can't be set up says why, in words that can be translated", () => {
  const failed = why => highway.status(highway.act(highway.newGame(players(2), {}, 1), 0, { t: "failed", why }));
  assert.equal(failed(undefined), "The race server didn't answer.");
  assert.equal(failed({ k: "Error {n} from the server", v: { n: 503 } }), "Error 503 from the server");
});

test("a race won by somebody who isn't at the table has no winner here", () => {
  const g = highway.act(highway.newGame(players(2), {}, 1), 0, { t: "room", room: 2, a: "a" });
  assert.deepEqual(highway.result(highway.act(g, 0, { t: "result", places: ["Stranger", "P1"] })).winners, []);
});
