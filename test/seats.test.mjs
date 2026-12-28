// The host's side of "Put the players in clockwise order" (host.js orderSeats).
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
const { state } = await import("../src/state.js");
const H = await import("../src/host.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();
after(() => setTimeout(() => process.exit(), 100).unref());   // the room's timers would keep the test alive

test("this device's players change seats among themselves, and nobody else moves", () => {
  H.createGame("charlatan");
  for (const n of ["Rui", "Far", "Eva"]) H.addLocalPlayer(n);
  const names = () => state.room.seats.map(s => s.name), colours = () => state.room.seats.map(s => s.color);
  const [me, rui, far, eva] = state.room.seats.map(s => s.ctrl), first = names()[0], before = colours();
  H.orderSeats([eva, me, rui]);
  assert.deepEqual(names(), ["Eva", first, "Far", "Rui"]);
  assert.equal(state.room.seats[2].ctrl, far);
  assert.deepEqual(colours(), before, "colours go by seat");
  H.orderSeats([rui, "gone"]);
  assert.deepEqual(names(), ["Eva", first, "Far", "Rui"], "somebody left meanwhile: nothing changes");
  H.startGame();
  H.orderSeats([me, rui, eva]);
  assert.deepEqual(names(), ["Eva", first, "Far", "Rui"], "not once the game is on");
  H.closeRoom();
});

// A phone as the host meets it: a link that says hello.
const phone = (token, device, more = {}) => {
  const on = {}, conn = { open: true, on(k, f) { on[k] = f; }, send() {}, close() { conn.open = false; } };
  H.accept(conn);
  conn.say = msg => on.data(msg);
  conn.lose = () => { conn.open = false; on.close(); };
  conn.say({ t: "hello", token, device, name: token, ...more });
  return conn;
};
const seats = () => state.room.seats.map(s => [s.ctrl, s.online]);
const screen = async () => { state.conns.clear(); await H.createGame("tabletennis"); if (!state.room.screen) H.setScreen(true); };

test("a phone that scans the code again goes on in its own seat", async () => {
  await screen();
  const a = phone("one", "A");
  H.startGame();
  a.lose();
  assert.deepEqual(seats()[0], ["one", false]);
  phone("two", "A");
  assert.deepEqual(seats()[0], ["two", true], "mid-match");
  H.backToLobby();
  assert.deepEqual(seats(), [["two", true]], "no seat left behind for the next match to wait for");
  H.startGame();
  assert.equal(state.room.phase, "game");
  H.closeRoom();
});

test("the new link may come before the old one is known to be gone", async () => {
  await screen();
  const a = phone("one", "A");
  H.startGame();
  phone("two", "A");
  assert.deepEqual(seats()[0], ["one", true], "two tabs side by side can be two players");
  a.lose();
  assert.deepEqual(seats()[0], ["two", true]);
  H.closeRoom();
});

test("on a phone the seat is with the tab in front", async () => {
  await screen();
  const a = phone("one", "A");
  a.say({ t: "behind", on: true });
  assert.deepEqual(seats(), [["one", true]], "nobody else to have it");
  const b = phone("two", "A");
  assert.deepEqual(seats(), [["two", true]]);
  b.say({ t: "behind", on: true });
  a.say({ t: "behind", on: false });
  assert.deepEqual(seats(), [["one", true]]);
  H.closeRoom();
});

test("another device, or one that doesn't say, never gets somebody's seat", async () => {
  await screen();
  const a = phone("one", "A"), b = phone("old");
  H.startGame();
  a.lose(); b.lose();
  phone("two", "B"); phone("three");
  assert.deepEqual(seats().map(s => s[1]), [false, false]);
  H.closeRoom();
});

test("back in the lobby, onlookers get seats only while there are any", async () => {
  await screen();
  phone("one", "A"); phone("two", "B");
  H.startGame();
  phone("three", "C");
  for (let round = 0; round < 3; round++) {
    H.backToLobby();
    assert.deepEqual(seats(), [["one", true], ["two", true]]);
    H.startGame();
    assert.equal(state.room.phase, "game", "the next match starts");
  }
  H.closeRoom();
});
