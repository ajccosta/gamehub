// What each device does (src/roles.js), picked in the lobby.
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
const { state } = await import("../src/state.js");
const H = await import("../src/host.js");
const { loadAll } = await import("../src/games/load.js");
const { PRIVATE } = await import("../src/private/games.js");
const { thatPlay, roleOf, rolesAt } = await import("../src/roles.js");
await loadAll();
after(() => setTimeout(() => process.exit(), 100).unref());

const kart = PRIVATE.find(g => g.id === "kart"), ids = seats => seats.map((s, i) => roleOf(kart, seats, i).id);

test("a phone as the controller makes the first device the screen, and one player", () => {
  assert.deepEqual(ids([{}]), ["play"]);
  assert.deepEqual(ids([{}, {}]), ["play", "play"]);
  const seats = [{}, { role: "pad" }];
  assert.deepEqual(ids(seats), ["screen", "pad"]);
  assert.equal(thatPlay(kart, seats).length, 1);
  assert.deepEqual(ids([{ role: "play" }, { role: "pad" }]), ["play", "pad"], "unless it was picked to play");
});

test("a role only goes where it can: the first device has the game, and only it is the screen", () => {
  assert.deepEqual(rolesAt(kart, 0).map(r => r.id), ["play", "screen"]);
  assert.deepEqual(rolesAt(kart, 1).map(r => r.id), ["play", "pad"]);
  assert.deepEqual(ids([{ role: "pad" }, { role: "screen" }]), ["play", "play"]);
  const other = PRIVATE.find(g => !g.controller);
  assert.equal(roleOf(other, [{}], 0), null);
  assert.equal(thatPlay(other, [{}, {}]).length, 2);
});

test("the room keeps what is picked, and nothing else", () => {
  H.createGame("kart");
  H.setRole(0, "screen");
  assert.equal(state.room.seats[0].role, "screen");
  for (const bad of ["pad", "x", null, undefined, {}]) H.setRole(0, bad);
  H.setRole(7, "play");
  assert.equal(state.room.seats[0].role, "screen");
  H.closeRoom();
});
