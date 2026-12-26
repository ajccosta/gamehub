import { test } from "node:test";
import assert from "node:assert/strict";

// A clock the test moves, and a matchmaking server that records what the host lists.
let clock = 1e12;
Date.now = () => clock;
const posts = [];
globalThis.fetch = async (url, opts) => { posts.push(JSON.parse(opts.body).room); return { json: async () => [] }; };

const { state } = await import("../src/state.js");
const { advertise } = await import("../src/lobbies.js");
const { default: ur } = await import("../src/games/ur/index.js");
await (await import("../src/games/load.js")).loadGame("ur");

const listed = () => posts.length ? posts[posts.length - 1] : undefined;
const MIN = 60e3;

test("a room comes off the open rooms list once it's idle or its game is over", () => {
  state.peer = { open: true, id: "gamehub-v1-abcde", options: { token: "t" } };
  state.role = "host";
  state.room = { phase: "lobby", code: "ABCDE", gameId: "ur", settings: {}, chat: [], game: null,
    seats: [{ name: "Bo", color: "", ctrl: "host", online: true }] };
  advertise(true);
  assert.equal(listed().code, "ABCDE");

  // Nothing happens for a while: the heartbeat keeps it listed, then takes it down.
  clock += 19 * MIN; advertise();
  assert.equal(listed().code, "ABCDE");
  clock += 2 * MIN; advertise();
  assert.equal(listed(), null);
  // Something happens: back on the list.
  advertise(true);
  assert.equal(listed().phase, "lobby");

  // A game in progress is listed (to watch); once it's over, it isn't until the room is back in the lobby.
  state.room.seats.push({ name: "Inês", color: "", ctrl: "x", online: true });
  state.room.phase = "game";
  state.room.game = ur.newGame(state.room.seats, {}, 1);
  advertise(true);
  assert.equal(listed().phase, "game");
  state.room.game = { ...state.room.game, done: true, winner: 0 };
  assert.ok(ur.result(state.room.game));
  advertise(true);
  assert.equal(listed(), null);
  state.room.phase = "lobby"; state.room.game = null;
  advertise(true);
  assert.equal(listed().phase, "lobby");
});
