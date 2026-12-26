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
