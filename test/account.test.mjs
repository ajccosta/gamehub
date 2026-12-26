// The page's side of accounts: the pictures, what syncs which way, and counting games finished.
import "./page-stub.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
after(() => setTimeout(() => process.exit(), 100).unref());   // the page's timers would keep the test alive

const { FIGURES, COLOURS } = await import("../src/friends-rules.js");
const { FACES, COLOUR, picture } = await import("../src/pictures.js");
const { compare, countGame, totals } = await import("../src/account-sync.js");
const { GAMES } = await import("../src/games/index.js");

test("every picture the server takes is drawn, and no others", () => {
  assert.deepEqual(Object.keys(FACES).sort(), [...FIGURES].sort());
  assert.deepEqual(Object.keys(COLOUR).sort(), [...COLOURS].sort());
  const all = FIGURES.map(figure => picture({ figure, colour: "red" }));
  assert.equal(new Set(all).size, FIGURES.length);
});

test("anything else for a picture draws nobody, and nothing of it reaches the page", () => {
  const nobody = picture(null);
  for (const pic of [undefined, {}, { figure: "<img onerror=1>", colour: '"><script>' }, { figure: "constructor", colour: "toString" }, "cat", 7])
    assert.equal(picture(pic), nobody);
});

test("settings: what changed here wins, otherwise what the account has", () => {
  const here = { language: "auto", theme: "dark", talk: "toggle", portals: ["a"] }, now = k => here[k];
  assert.deepEqual(compare({ theme: "light" }, [], now), { push: ["portals"], take: ["theme"] });
  assert.deepEqual(compare({ theme: "light", portals: ["a"] }, ["theme"], now), { push: ["theme"], take: [] });
  assert.deepEqual(compare({ theme: "dark", portals: ["a"] }, ["theme"], now), { push: [], take: [] });
});

test("settings: an account with nothing kept gets only what isn't the usual here", () => {
  const now = k => ({ language: "auto", theme: "dark", talk: "toggle", portals: [] })[k];
  const { push, take } = compare({}, [], now);
  assert.ok(push.includes("theme") && !push.includes("portals") && !push.includes("sound"));
  assert.deepEqual(take, []);
});

test("chambers finished on two devices are joined both ways", () => {
  const now = k => k === "portals" ? ["a", "b"] : undefined;
  assert.deepEqual(compare({ portals: ["b", "c"] }, [], now), { push: ["portals"], take: ["portals"] });
});

test("a finished game counts once, for someone in it", () => {
  const game = GAMES[0], result = game.result;
  try {
    let over = null;
    game.result = () => over;
    const room = { phase: "game", code: "ABCDE", startedAt: 1, gameId: game.id, game: {}, seats: [{}, { ai: "easy" }] };
    countGame(room, [0]); assert.deepEqual(totals(), {});
    over = { winners: [0] };
    countGame(room, []); assert.deepEqual(totals(), {});
    countGame(room, [0]); countGame(room, [0]);
    assert.deepEqual(totals(), { [game.id]: [1, 1] });
    countGame({ ...room, startedAt: 2, seats: [{}, {}] }, [1]);
    assert.deepEqual(totals(), { [game.id]: [2, 1] });
    countGame({ ...room, startedAt: 3, gameId: "nosuchgame" }, [0]);
    assert.deepEqual(totals(), { [game.id]: [2, 1] });
  } finally { game.result = result; }
});

test("registering twice at once makes one player", async () => {
  const { signIn } = await import("../src/profile.js"), real = globalThis.fetch;
  let asked = 0;
  globalThis.location.search = "?players=live";
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ id: "p" + ++asked, secret: "s" }) });
  try {
    const [a, b] = await Promise.all([signIn("Ana"), signIn("Ana")]);
    assert.equal(asked, 1);
    assert.equal(a.id, b.id);
  } finally { globalThis.fetch = real; }
});
