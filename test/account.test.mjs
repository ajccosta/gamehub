// The page's side of accounts: the pictures, what syncs which way, and counting games finished.
import "./page-stub.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
after(() => setTimeout(() => process.exit(), 100).unref());   // the page's timers would keep the test alive

const { FIGURES, COLOURS } = await import("../src/friends-rules.js");
const { FACES, COLOUR, picture } = await import("../src/pictures.js");
const { compare, countGame, totals } = await import("../src/account-sync.js");
const { GAMES } = await import("../src/games/index.js");
const { loadAll } = await import("../src/games/load.js");
await loadAll();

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

// A server with players and an account's extras, enough to sign in and out of. It knows two chambers.
function pretendServer() {
  const people = {}, asked = [], refuse = new Set();
  let n = 0;
  const answer = (route, b) => {
    if (route === "/players") return b.id && !refuse.has(b.id) ? { id: b.id, secret: b.secret } : { id: "new" + ++n, secret: "s" };
    if (route === "/players/signin") return { id: b.token, secret: "s", name: "X" };
    if (route !== "/friends") return {};
    asked.push([b.do, b.pid, b.kept || b.played]);
    if (refuse.has(b.pid)) return 403;
    const p = people[b.pid] ||= { code: "c", kept: {}, played: {}, friends: [], asks: [], asked: [], blocked: [] };
    if (b.do === "keep") Object.assign(p.kept, b.kept, b.kept.portals && { portals: b.kept.portals.filter(id => ["1-a", "1-b"].includes(id)) });
    return structuredClone(p);
  };
  globalThis.fetch = async (url, o) => {
    const got = answer(new URL(url).pathname.replace(/^.*?(?=\/(players|friends))/, ""), JSON.parse(o.body));
    return { ok: typeof got === "object", status: typeof got === "object" ? 200 : got, json: async () => got };
  };
  return { people, asked, refuse };
}

test("one account's things don't go into the next, and a signed-out device acts for nobody", async () => {
  const profile = await import("../src/profile.js"), account = await import("../src/account.js");
  const { markCleared } = await import("../src/games/portals/progress.js"), { setPref } = await import("../src/prefs.js");
  const real = globalThis.fetch, { people, asked, refuse } = pretendServer();
  const settled = () => new Promise(r => setTimeout(r, 40)), kept = id => people[id].kept;
  const enter = async id => {
    localStorage.setItem("gh-signin", JSON.stringify({ via: "google", state: "st", nonce: "n" }));
    profile.answerSignIn({ token: id, state: "st" });
    assert.equal((await profile.finishSignIn("X")).ok, true);
    await account.ask("look"); await settled();
  };
  try {
    // Someone without an account brings what they have along. What the server doesn't know is sent once only.
    await profile.signIn("X"); await account.ask("look"); await settled();
    markCleared(["1-a", "unknown"]);
    await enter("ana");
    assert.deepEqual(kept("ana").portals, ["1-a"]);
    for (let i = 0; i < 3; i++) { await account.ask("look"); await settled(); }
    assert.equal(asked.filter(([what, who]) => what === "keep" && who === "ana").length, 1);
    setPref("theme", "dark"); await settled();
    assert.equal(kept("ana").theme, "dark");

    // Signed out from another device: deleting or downloading is refused, and not done to the new player.
    refuse.add("ana"); asked.length = 0;
    await assert.rejects(account.ask("delete"), e => e.why === "signedout");
    await settled();
    const fresh = profile.myPid();
    assert.notEqual(fresh, "ana");
    assert.deepEqual(asked.filter(([, who]) => who !== "ana").map(([what]) => what), ["look"]);
    assert.ok(account.available());

    // The next one to sign in there gets nothing of Ana's, but what they do themselves is kept.
    await enter("bo");
    assert.deepEqual(kept("bo"), {});
    markCleared(["1-b"]); await account.ask("look"); await settled();
    assert.deepEqual(kept("bo"), { portals: ["1-b"] });
  } finally { globalThis.fetch = real; }
});
