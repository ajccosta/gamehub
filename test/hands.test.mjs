// Each player's cards on their own phone (src/hands.js): who sees what, and what a phone may send.
import "./page-stub.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
const { GAMES } = await import("../src/games/index.js");
await (await import("../src/games/load.js")).loadAll();
const H = await import("../src/hands.js");
const { readSettings } = await import("../src/settings.js");
const W = await import("../src/pad/wire.js");
const { seenBy } = await import("../src/seen.js");
after(() => setTimeout(() => process.exit(), 100).unref());

const HANDS = GAMES.filter(g => g.hands);
const seats = [{ name: "A" }, { name: "Robot", ai: true }, { name: "B" }, { name: "Far" }, { name: "C" }], mine = [0, 1, 2, 4];

test("a phone's number says whose it is, whoever else comes or goes", () => {
  assert.deepEqual([1, 2, 3, 4].map(n => H.seatOf(n, seats, mine)), [0, 2, 4, -1]);
  assert.equal(H.seatOf(1, seats, []), -1);
});

test("the shared screen draws nobody who has a phone", () => {
  const game = { hands: true }, one = { hands: true, onePerDevice: true };
  assert.deepEqual(H.seatsShown(game, seats, [0, 2, 4], -1, []), [0, 2, 4]);
  assert.deepEqual(H.seatsShown(game, seats, [0, 2, 4], -1, [2]), [0, 4]);
  assert.deepEqual(H.seatsShown(game, seats, [0, 2, 4], -1, [1, 2, 3, 4]), []);
  assert.deepEqual(H.seatsShown({}, seats, [0, 2, 4], -1, [1, 2]), [0, 2, 4], "nothing to hide");
  assert.deepEqual(H.seatsShown(one, seats, [0, 2, 4], 4, [1]), [4], "whoever's turn it is of those without one");
  assert.deepEqual(H.seatsShown(one, seats, [0, 2, 4], 0, [1]), [2]);
});

test("a game with a device per player takes several here once all but one have a phone", () => {
  const game = { hands: true, onePerDevice: true };
  assert.deepEqual([[1, []], [2, []], [2, [1]], [3, [1]], [3, [1, 2]], [2, [5]]].map(([n, phones]) => H.fitHere(game, n, phones)), [true, false, true, false, true, false]);
  assert.equal(H.fitHere({ onePerDevice: true }, 2, [1, 2]), false);
  assert.equal(H.fitHere({}, 8, []), true);
});

test("where each sees what the others may not, a shared screen is nobody's and everyone on it needs a phone", () => {
  const game = { hands: true, onePerDevice: true, hidesOwn: true };
  assert.deepEqual(H.seatsShown(game, seats, [0], -1, []), [0]);
  assert.deepEqual(H.seatsShown(game, seats, [0, 2, 4], -1, [1, 2]), []);
  assert.deepEqual([[1, []], [2, [1]], [2, [1, 2]], [3, [1, 2]]].map(([n, phones]) => H.fitHere(game, n, phones)), [true, false, true, false]);
});

test("what a phone does is checked before it reaches the game", () => {
  assert.deepEqual(W.readDeed({ type: "play", card: 3 }, 100), { type: "play", card: 3 });
  for (const bad of [undefined, null, () => 1, "x".repeat(101), 10n]) assert.equal(W.readDeed(bad, 100), undefined);
  assert.equal({}.bad, undefined);
  W.readDeed(JSON.parse('{"__proto__":{"bad":1}}'), 100);
  assert.equal({}.bad, undefined);
});

test("a hand from the screen is checked", () => {
  const good = { game: "avelar", seat: 0, seats: [{ name: "A", color: "#fff", online: true }], g: { a: 1 }, clock: 5, lang: "en" };
  assert.ok(W.readHand(good));
  for (const bad of [null, 1, {}, { ...good, game: "../x" }, { ...good, seat: 1 }, { ...good, seat: -1 }, { ...good, seats: 4 }, { ...good, g: null }, { ...good, clock: "5" }]) assert.equal(W.readHand(bad), null);
});

test("every game with something to hide says so, and none that doesn't", () => {
  assert.deepEqual(HANDS.map(g => g.id).sort(), ["aldeia", "avelar", "canasta", "desenrasca", "quemsoueu", "quiz", "rabisco", "ribatejo", "settlers", "sueca"]);
  for (const g of GAMES) if (g.redact) assert.ok(g.hands, `${g.id} hides things from other devices, so phones need them too`);
});

for (const game of HANDS) test(`${game.name}: the phone draws its player's side, the screen nobody's`, () => {
  const n = Math.max(game.minPlayers, Math.min(4, game.maxPlayers)), at = 1e12;
  const people = Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#123456", online: true, ...(game.teams && { team: i % 2 }) }));
  const settings = readSettings(game.settings);
  const g = JSON.parse(JSON.stringify(game.newGame(people, settings, at)));
  for (const own of [[], ...people.map((_, i) => [i])]) {
    const share = W.readHand(JSON.parse(JSON.stringify({ game: game.id, seat: own[0] ?? 0, seats: people, g: seenBy(game, g, own), clock: at, lang: "en" })));
    assert.ok(share, "it goes over the link");
    const ctx = { mine: own, seats: people, you: i => i === own[0], viewing: null, now: () => at, redraw() {}, act() {}, live() {}, role: null, give: () => null };
    game.view.mount(document.createElement("div"), ctx);
    game.view.render(share.g, ctx);
    game.status(share.g, ctx);
  }
});
