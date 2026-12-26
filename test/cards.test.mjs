// The home page's cards (src/games/cards.js) and the games' own code, which comes later (src/games/load.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { GAMES, PROTOTYPES, LOADERS, gameById, gameIn } from "../src/games/index.js";
import { CARDS } from "../src/games/cards.js";
import { loadGame, loadAll, loaded, sparing } from "../src/games/load.js";
import { canWatch } from "../src/watch.js";
import { reviewable } from "../src/ai/levels.js";
import { recordable, versionOf } from "../src/recording/recorder.js";
import { cardsFile } from "../tools/cards.mjs";
import { inTurn } from "../src/held.js";
import { tidyMessage } from "../src/tidy.js";
import { local } from "../src/version.js";
import { setLanguage, gameText } from "../src/i18n.js";

const all = [...GAMES, ...PROTOTYPES];
// What the hub asks of a game it hasn't loaded.
const asked = g => ({ id: g.id, name: g.name, category: g.category, sub: g.sub, added: g.added, icon: g.icon, tagline: g.tagline, min: g.minPlayers, max: g.maxPlayers,
  screen: !!g.bigScreen, css: g.css, demo: !!g.demo, ai: !!g.ai, watch: canWatch(g), review: !!reviewable(g), record: recordable(g), version: versionOf(g), lock: g.lock });
const before = all.map(g => ({ here: loaded(g), is: asked(g) }));

test("the cards file is what tools/cards.mjs writes now", async () => {
  assert.equal(await readFile(new URL("../src/games/cards.js", import.meta.url), "utf8"), await cardsFile(), "run node tools/cards.mjs");
});
test("the home page asks for no game's code", async () => {
  // Every file its imports lead to, as the browser finds them.
  const seen = new Set(), src = new URL("../src/", import.meta.url).href;
  const follow = async url => {
    if (seen.has(url) || !url.startsWith(src)) return;
    seen.add(url);
    const text = await readFile(new URL(url), "utf8");
    await Promise.all([...text.matchAll(/^(?:import|export)\b(?:[^;"']*?\bfrom)?\s*["']([^"']+)["']/gm)].map(m => follow(new URL(m[1], url).href)));
  };
  await follow(src + "main.js");
  assert.ok(seen.size > 60, `${seen.size} files`);
  assert.deepEqual([...seen].filter(u => /\/src\/games\/[^/]+\//.test(u) && !u.endsWith("/portals/progress.js")), []);
});
test("one entry for each game, all with a card", () => {
  assert.deepEqual(Object.keys(CARDS), Object.keys(LOADERS));
  assert.deepEqual(all.map(g => g.id).sort(), Object.keys(LOADERS).sort());
  assert.ok(before.every(b => !b.here), "nothing loaded by itself");
});
test("a tagline is translated before its game is here", async () => {
  await setLanguage("pt-PT");
  const g = GAMES.find(g => CARDS[g.id].taglines);
  assert.equal(loaded(g), false);
  assert.equal(gameText(g).t(g.tagline), CARDS[g.id].taglines["pt-PT"]);
  await setLanguage("en");
});
test("a loaded game is the same object, whole, and says what its card did", async () => {
  const g = GAMES[3], held = gameById(g.id);
  const [a, b] = await Promise.all([loadGame(g.id), loadGame(g.id)]);
  assert.ok(a === held && b === held && loaded(held));
  await loadAll();
  for (const [i, g] of all.entries()) {
    assert.deepEqual(asked(g), before[i].is, g.id);
    const own = gameIn(await LOADERS[g.id](), g.id);
    for (const k of Object.keys(own)) assert.equal(g[k], own[k], `${g.id}.${k}`);
  }
});
test("a game that doesn't come can be asked for again", async () => {
  const g = { id: "none", name: "None" }, real = LOADERS.none;
  let times = 0;
  LOADERS.none = async () => { if (!times++) throw new Error("offline"); return { default: { id: "none", name: "None", newGame() {} } }; };
  GAMES.push(g);
  try {
    await assert.rejects(loadGame("none"), /offline/);
    assert.equal(loaded(g), false);
    assert.equal(await loadGame("none"), g);
    assert.ok(loaded(g));
  } finally { GAMES.pop(); if (real) LOADERS.none = real; else delete LOADERS.none; }
});
test("the rest isn't loaded on a connection being spared", () => {
  assert.equal(sparing({ saveData: true }), true);
  assert.equal(sparing({ effectiveType: "slow-2g" }), true);
  assert.equal(sparing({ effectiveType: "4g" }), false);
  assert.equal(sparing(undefined) , false);
});
test("pages on your own computer aren't compared by date", () => {
  for (const h of ["localhost", "a.localhost", "192.168.1.4", "[::1]"]) assert.ok(local(h), h);
  for (const h of ["ajccosta.github.io", "hub.test"]) assert.ok(!local(h), h);
});

// held.js: rooms that wait for their game.
const line = () => {
  const got = [], have = new Set(["a"]), waits = [];
  let gone = 0;
  const take = inTurn({
    needs: m => m.t === "room" && !have.has(m.game),
    wait: m => new Promise(done => waits.push({ game: m.game, done: ok => { if (ok) have.add(m.game); done(ok); return new Promise(r => setTimeout(r)); } })),
    handle: m => got.push(m.n), gone: () => gone++,
  });
  return { got, waits, take, gone: () => gone };
};
const room = (n, game) => ({ t: "room", n, game }), live = n => ({ t: "live", n });
test("messages go straight through while their game is here", () => {
  const l = line();
  for (const m of [room(1, "a"), live(2), room(3, "a")]) l.take(m);
  assert.deepEqual(l.got, [1, 2, 3]);
});
test("a room waits for its game, and what follows waits its turn", async () => {
  const l = line();
  l.take(room(1, "a")); l.take(room(2, "b")); l.take(live(3)); l.take(live(4));
  assert.deepEqual(l.got, [1]);
  await l.waits[0].done(true);
  assert.deepEqual(l.got, [1, 2, 3, 4]);
  l.take(live(5));
  assert.deepEqual(l.got, [1, 2, 3, 4, 5]);
});
test("a newer room takes the place of the one waiting", async () => {
  const l = line();
  l.take(room(1, "b")); l.take(live(2)); l.take(room(3, "b")); l.take(live(4));
  await l.waits[0].done(true); await l.waits[1].done(true);
  assert.deepEqual(l.got, [3, 4]);
  // Back to a game that's here while another is on its way: nothing of the other is drawn.
  l.take(room(5, "c")); l.take(room(6, "a")); await l.waits[2].done(false);
  assert.deepEqual(l.got, [3, 4, 6]);
  assert.equal(l.gone(), 0);
});
test("giving up drops what was waiting", async () => {
  const l = line();
  l.take(room(1, "b")); l.take(live(2));
  await l.waits[0].done(false);
  assert.deepEqual(l.got, []);
  assert.equal(l.gone(), 1);
});
test("what arrives before its game's code is cleaned all the same", () => {
  const { view } = CARDS.hive;
  assert.ok(!view || !view.exact);
  const msg = { t: "live", data: { name: "<img src=x>", color: "red\"><b>" } };
  tidyMessage(msg, view);
  assert.doesNotMatch(JSON.stringify(msg), /[<>]/);
});
