import { test } from "node:test";
import assert from "node:assert/strict";
import { canEndGame, endButton } from "../src/stop.js";

test("only the host can stop a game that isn't over", () => {
  assert.equal(canEndGame({ host: true, seated: true, over: false }), true);
  assert.equal(canEndGame({ host: false, seated: true, over: false }), false);
  assert.equal(endButton({ host: false, seated: true, over: false }), null);
  // Stopping loses the game, so it asks first.
  assert.ok(endButton({ host: true, seated: true, over: false }).confirm);
});

test("once it's over, anyone seated takes the room back without being asked twice", () => {
  assert.equal(endButton({ host: false, seated: true, over: true }).confirm, null);
  assert.equal(endButton({ host: false, seated: false, over: true }), null);
});
