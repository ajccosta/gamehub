import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeGame, decodeGame } from "../src/share.js";
import chainpop from "../src/games/chainpop/index.js";

test("a game and its analysis survive the trip through a code", async () => {
  let g = chainpop.newGame([{ name: "Ana", color: "#e8473f" }, { name: "Rui", color: "#2f7de1" }], {}, 0);
  const history = { start: g, steps: [] };
  for (const cell of [7, 14, 7, 14]) {
    const seat = g.turn, action = { type: "pop", cell };
    g = chainpop.act(g, seat, action, 0);
    history.steps.push({ seat, action, at: 0 });
  }
  const entries = history.steps.map((s, k) => ({ k, seat: s.seat, played: 7, best: 8, legal: 3, value: 0.1, playedValue: 0, loss: 0.02, depth: 4, playedName: "B2", bestName: "C2" }));
  const code = await encodeGame({ gameId: "chainpop", seats: [{ name: "Ana", color: "#e8473f" }, { name: "Rui", color: "#2f7de1" }], history }, entries);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const back = await decodeGame(code);
  assert.deepEqual(back.history, history);
  assert.deepEqual(back.entries, entries);
  assert.equal(back.seats[1].name, "Rui");
  // Unfinished analysis isn't shared; junk isn't a game.
  assert.equal((await decodeGame(await encodeGame({ gameId: "chainpop", seats: [], history }, [entries[0], undefined, undefined, undefined]))).entries, null);
  assert.equal(await decodeGame("not-a-game"), null);
});
