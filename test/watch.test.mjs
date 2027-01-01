// "Just watch" (src/watch.js): over every game that offers it, a room where nobody plays starts, goes on by
// itself to the end of the game, and counts for nothing.
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { at, budget } from "./steady.mjs";
const { GAMES, gameById } = await import("../src/games/index.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();
const { canWatch, ownComputers, isWatched, people, allAutomatic, moveWait, hasSpeed, SPEEDS } = await import("../src/watch.js");
const { state } = await import("../src/state.js");
const H = await import("../src/host.js");
const { levelsOf, searchLevel } = await import("../src/ai/levels.js");
const { engineFor } = await import("../src/ai/engine.js");

const watch = id => { if (state.room) H.closeRoom(); H.createGame(id); H.setWatching(true); return state.room; };
const START = 1.7e12;
const LIMIT = 6 * 3600e3;   // of the game's own time
const SHORT = { soccer: { target: 3 } };   // settings for a game that takes half an hour
after(() => setTimeout(() => process.exit(), 100).unref());   // the room's timers would keep the test alive

// Plays a watched game from where it stands, asking the computers what ai/driver.js would and never
// anybody else. The time is the game's own, so nothing waits.
async function playOut(game, g, seats, startedAt) {
  const { ai } = game, engine = hasSpeed(game) && !ai.decide && await engineFor(ai);
  let now = startedAt, moves = 0;
  while (!game.result(g)) {
    const turn = game.turnOf(g);
    let next = null;
    const asked = ai && ai.respond ? seats.findIndex((s, i) => ai.respond(g, i)) : -1;
    if (asked >= 0) next = game.act(g, asked, ai.decide ? ai.decide(g, asked, seats[asked].ai.level) : ai.respond(g, asked), now);
    else if (turn >= 0 && hasSpeed(game)) {
      assert.ok(seats[turn].ai, "it's a computer's turn");
      const pos = ai.decide ? null : ai.encode(g);
      const action = ai.decide ? ai.decide(g, turn, seats[turn].ai.level) : ai.action(engine.search(pos, { ...searchLevel(ai, "easy"), ...budget(300) }).move, pos);
      next = game.act(g, turn, action, now);
      assert.ok(next, `move ${moves} of seat ${turn} is legal: ${JSON.stringify(action)}`);
      moves++;
    }
    now += next ? 400 : 50;
    g = next || g;
    g = (game.tick && game.tick(g, now)) || g;
    assert.ok(now - startedAt < LIMIT, "the game ends");
  }
  return { g, moves, ms: now - startedAt };
}

test("games with computer players can be watched, the others can't", () => {
  const no = GAMES.filter(g => !canWatch(g)).map(g => g.id);
  assert.deepEqual(no, ["hive", "portals", "aldeia", "rabisco", "quemsoueu", "desenrasca", "highway"]);
  for (const g of GAMES) if (g.ai && g.watch === undefined) assert.ok(canWatch(g), g.id);
  assert.ok(canWatch({ ai: {} }) && !canWatch({ ai: {}, watch: false }) && !canWatch({}));
});

for (const game of GAMES.filter(canWatch)) test(`${game.name}: computers play a whole game by themselves, and it isn't counted`, async () => {
  const room = watch(game.id);
  assert.equal(room.seats.length > 0, !ownComputers(game));
  assert.ok(room.seats.every(s => s.ai), "no human seat");
  Object.entries(SHORT[game.id] || {}).forEach(([k, v]) => H.setSetting(k, v));
  room.seats.forEach((s, i) => { H.setAILevel(i, levelsOf(game.ai)[0].id); assert.equal(s.ai.level, levelsOf(game.ai)[0].id); });
  at(START, H.startGame);
  assert.equal(room.phase, "game");
  assert.deepEqual(state.mine, [], "the watcher plays nobody");
  const { g } = await playOut(game, room.game, room.seats, room.startedAt);
  room.game = g;
  H.broadcast();
  assert.ok(game.result(room.game));
  assert.equal(room.reported, false, "nothing is sent for ratings");
  H.backToLobby();
  assert.equal(room.phase, "lobby");
  assert.ok(isWatched(room) && people(room).some(s => s.ctrl === "host"), "ready to watch another");
});

test("a game somebody played is counted", () => {
  H.closeRoom(); H.createGame("ur"); H.addAIPlayer("easy", "heuristic"); H.startGame();
  const game = gameById("ur"), real = game.result;
  game.result = () => ({ winners: [0] });
  try { H.broadcast(); } finally { game.result = real; }
  assert.equal(state.room.reported, true);
});

test("the people here get up to watch and sit down again to play", () => {
  if (state.room) H.closeRoom();
  H.createGame("chainpop"); H.addLocalPlayer("Ana");
  const names = state.room.seats.map(s => s.name);
  H.setWatching(true);
  assert.deepEqual(people(state.room).map(s => s.name), names);
  assert.ok(allAutomatic(state.room.seats));
  H.pickGame("sueca");
  assert.equal(state.room.seats.length, 4);
  H.pickGame("minigolf");
  assert.equal(state.room.seats.length, 0);
  assert.ok(state.room.settings.minigolf.cpus >= 2);
  H.pickGame("hive");   // nothing to watch there: everyone sits down
  assert.ok(!isWatched(state.room));
  assert.deepEqual(state.room.seats.map(s => s.name), names);
  H.setWatching(true);
  assert.ok(!isWatched(state.room), "hive has no computers");
});

test("the speed changes how long a move stays, only for a watched game", () => {
  const room = watch("chainpop"), waits = SPEEDS.map(s => { H.setSpeed(s.id); return moveWait(room); });
  assert.deepEqual(waits, [...waits].sort((a, b) => b - a));
  H.setWatching(false);
  assert.equal(new Set(SPEEDS.map(s => { H.setSpeed(s.id); return moveWait(room); })).size, 1);
});

test("a game shown on this device is watched without a seat kept aside, and gets it back", () => {
  if (state.room) H.closeRoom();
  H.createGame("tabletennis");
  const room = state.room, host = room.screen;
  assert.equal(host.ctrl, "host");
  H.setWatching(true);
  H.setScreen(true);   // means nothing while everyone watches
  assert.ok(!room.screen && room.seats.length === 2 && allAutomatic(room.seats));
  assert.deepEqual(room.parked, [host]);
  H.setWatching(false);
  assert.ok(!isWatched(room) && room.screen === host && !room.seats.length);
  H.setWatching(true);
  H.pickGame("hive");   // nothing to watch, and no big screen either
  assert.ok(!isWatched(room) && !room.screen);
  assert.deepEqual(room.seats, [host]);
});
