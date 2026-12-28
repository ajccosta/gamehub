// Private games: the lock (src/private/crypt.js), the packer (tools/private/pack.mjs) and the package.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { checksum, isToken, keyFor, lock, newPassword, tokenFrom } from "../src/private/crypt.js";
import { cacheName, unpack } from "../src/private/package.js";
import { PRIVATE, privateById } from "../src/private/games.js";
import { joiner, pieces } from "../src/private/pieces.js";
import { giveAddress, loadGame } from "../src/private/frame.js";
import { GAMES, CATEGORIES, gameById } from "../src/games/index.js";
const { loadAll } = await import("../src/games/load.js");
await loadAll();
import { pack } from "../tools/private/pack.mjs";

// Made up, in the shape of GitHub's: 22 characters, then 53 and a checksum of them.
const HEAD = "11ABCDEFG0123456789abc", BODY = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0";
const URL_ = "https://example.test/package.bin", token = sum => `github_pat_${HEAD}_${BODY}${sum}`, TOKEN = token(checksum(BODY));

test("the checksum is GitHub's: CRC-32 in six base-62 digits", () => {
  assert.equal(checksum("123456789"), "3jZRME"); // CRC-32's standard check value, 0xCBF43926
});

test("a password gives the token back, however it's typed", async () => {
  const password = newPassword(), entry = await lock({ url: URL_, token: TOKEN }, password);
  assert.equal(await tokenFrom(entry, await keyFor(password)), TOKEN);
  assert.equal(await tokenFrom(entry, await keyFor(` ${password.toUpperCase().replaceAll("-", " ")} `)), TOKEN);
});

test("a wrong password gives a token that looks just as real", async () => {
  const entry = await lock({ url: URL_, token: TOKEN }, newPassword()), seen = new Set();
  for (let i = 0; i < 12; i++) {
    const guess = await tokenFrom(entry, await keyFor(newPassword()));
    assert.ok(isToken(guess) && guess !== TOKEN);
    const tail = guess.split("_")[3];
    assert.equal(tail.slice(-6), checksum(tail.slice(0, -6)), "its checksum fits too");
    for (const c of tail.slice(0, -6)) seen.add(c);
  }
  assert.ok(seen.size > 55, "from the whole alphabet"); // 636 characters: all 62 but for luck
});

test("the checksum is found wherever it is taken from, and never published", async () => {
  for (const [sum, over] of Object.entries({ tail: BODY, both: `${HEAD}_${BODY}`, joined: HEAD + BODY, whole: `github_pat_${HEAD}_${BODY}` })) {
    const real = token(checksum(over)), password = newPassword(), entry = await lock({ url: URL_, token: real }, password);
    assert.equal(entry.sum, sum);
    assert.equal(entry.secret.length, BODY.length);
    assert.equal(await tokenFrom(entry, await keyFor(password)), real);
  }
  const odd = token("zzzzzz"), password = newPassword(), entry = await lock({ url: URL_, token: odd }, password);
  assert.equal(entry.sum, null, "says so when it can't be found");
  assert.equal(await tokenFrom(entry, await keyFor(password)), odd);
});

test("an entry keeps the token and the password to itself, and the key can't be read out", async () => {
  const password = newPassword(), entry = await lock({ url: URL_, token: TOKEN }, password), shown = JSON.stringify(entry);
  for (const secret of [BODY, BODY.slice(0, 12), checksum(BODY), password]) assert.ok(!shown.includes(secret));
  assert.match(entry.id, /^[0-9a-f]{8}$/);
  await assert.rejects(crypto.subtle.exportKey("raw", await keyFor(password)));
  const again = await lock({ url: URL_, token: TOKEN }, password);
  assert.ok(again.salt !== entry.salt && again.secret !== entry.secret);
});

test("passwords are long, random and easy to copy", () => {
  const many = Array.from({ length: 500 }, newPassword);
  for (const p of many) assert.match(p, /^([a-hjkmnp-z2-9]{4}-){3}[a-hjkmnp-z2-9]{4}$/);
  assert.equal(new Set(many).size, 500);
  assert.equal(new Set(many.join("").replaceAll("-", "")).size, 31, "every character turns up");
});

test("the published entries hold what an entry should and no more", () => {
  for (const { lock: e } of PRIVATE) assert.deepEqual(Object.keys(e).sort(), ["head", "id", "salt", "secret", "sum", "url"]);
  assert.equal(new Set(PRIVATE.map(g => g.lock.id)).size, PRIVATE.length);
});

test("the packages of one repository open with one password", async () => {
  const place = e => e.url.replace(/[^/]+$/, ""), all = PRIVATE.map(g => g.lock);
  for (const at of new Set(all.map(place))) {
    const games = all.filter(e => place(e) === at);
    const tokens = await Promise.all(games.map(async e => tokenFrom(e, await keyFor("not the password"))));
    assert.equal(new Set(tokens).size, 1, "any password makes the same token of each");
    assert.equal(new Set(games.map(e => e.url)).size, games.length);
  }
});

test("a private game has a card like the others and an id of its own", () => {
  for (const g of PRIVATE) {
    for (const k of ["name", "tagline", "icon", "minPlayers", "maxPlayers"]) assert.ok(g[k], `${g.id}: ${k}`);
    assert.ok(g.rules.length && CATEGORIES.some(c => c.id === g.category), g.id);
    assert.equal(privateById(g.id), g);
  }
  const ids = [...GAMES, ...PRIVATE].map(g => g.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(privateById("charlatan"), null);
});

test("a private game plays in the hub's rooms", () => {
  for (const { id } of PRIVATE) {
    const game = gameById(id), g = game.newGame([{ name: "A", color: "red" }, { name: "B", color: "blue" }], {}, 0);
    assert.equal(game.id, id);
    assert.equal(game.onePerDevice, true, "each player has a page of their own");
    assert.equal(game.turnOf(g), -1); assert.equal(game.result(g), null); assert.equal(game.act(g, 0, {}, 0), null);
    const after = game.removePlayer(g, 1, 0);
    assert.deepEqual(after.players.map(p => !!p.out), [false, true]);
    assert.ok(!g.players[1].out, "the state before is left alone");
  }
});

test("the pages' messages cross in pieces the room passes on", () => {
  const LIVE_MAX = Number(readFileSync(new URL("../src/host.js", import.meta.url), "utf8").match(/LIVE_MAX = (\d+)/)[1]);
  const send = (data, join = joiner()) => pieces(data).map(p => { assert.ok(JSON.stringify(p).length <= LIVE_MAX); return join(p); }).at(-1);
  for (const data of [{ t: "pad", n: 1 }, { text: '"\\'.repeat(400) }, { text: "ação 🏁".repeat(150) }, [], null, 0])
    assert.deepEqual(send(data), { data });
  assert.deepEqual(pieces("x".repeat(20000)), [], "far too long: not sent at all");
  const join = joiner(), long = pieces({ text: "x".repeat(300) });
  join(long[0]); assert.equal(join(long[2]), null, "a piece missing loses the message");
  join(long[0]); assert.deepEqual(send({ next: 1 }, join), { data: { next: 1 } }, "and the next one is fine");
  for (const odd of [null, 7, {}, { k: 0, p: 3 }, { k: 0, p: "{", end: 1 }, { k: 5, p: "1", end: 1 }]) assert.equal(join(odd), null);
});

test("a package holds what the page loads and nothing else", async () => {
  const root = mkdtempSync(join(tmpdir(), "pack-"));
  try {
    mkdirSync(join(root, "src")); mkdirSync(join(root, "wasm"));
    const write = (path, text) => writeFileSync(join(root, path), text);
    write("game.html", '<html><head><link href="game.css"><script src="https://cdn.test/x.js"></script></head><a href="./">Hub</a><script type="module" src="src/a.js"></script>');
    write("game.css", 'body { background: url("bg.svg") }'); write("bg.svg", "<svg/>");
    write("src/a.js", 'import { b } from "./b.js"; import("./late.js"); import "../../outside.js";');
    write("src/b.js", 'import "./a.js"; export const b = "é";'); write("src/late.js", ""); write("src/unused.js", "private");
    write("wasm/x.wasm", Buffer.from([0, 97, 115, 109, 255])); write("wasm/.gitignore", "*");
    const packed = pack(root, "game.html", "Test game", ["wasm"]), got = await unpack(gzipSync(JSON.stringify(packed)));
    assert.equal(got.start, "game.html"); assert.equal(got.name, "Test game");
    assert.deepEqual(got.files.map(f => f.path), ["bg.svg", "game.css", "game.html", "src/a.js", "src/b.js", "src/late.js", "wasm/x.wasm"]);
    const file = path => got.files.find(f => f.path === path), text = path => new TextDecoder().decode(file(path).data);
    assert.match(text("src/b.js"), /é/);
    assert.deepEqual([...file("wasm/x.wasm").data], [0, 97, 115, 109, 255]);
    assert.equal(file("wasm/x.wasm").type, "application/wasm");
    assert.match(text("game.html"), /<meta name="address" content="\.\.\/">/);
    assert.match(text("game.html"), /href="\.\.\/\.\.\/"/);
    assert.throws(() => pack(root, "none.html", "None"), /no none\.html/);
  } finally { rmSync(root, { recursive: true }); }
});

test("a frame that got another page asks for the game again, and gives up in the end", async () => {
  // A frame that gets `pages` one after the other: the game, the site's "not found", or one it can't look into.
  const frameOf = pages => {
    const frame = new EventTarget(), classes = new Set(), asked = [];
    let page;
    const go = address => { asked.push(address); page = pages.shift(); queueMicrotask(() => frame.dispatchEvent(new Event("load"))); };
    Object.defineProperties(frame, {
      src: { set: go },
      contentDocument: { get() { if (page === "closed") throw new Error("SecurityError"); return { querySelector: () => page === "game" ? {} : null }; } },
    });
    frame.contentWindow = { location: { replace: go } };
    frame.classList = { add: c => classes.add(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c) };
    return { frame, asked, classes };
  };
  for (const [pages, ok, times] of [[["game"], true, 1], [["404", "game"], true, 2], [["closed", "404", "game"], true, 3], [["404", "404", "404", "game"], false, 3]]) {
    const { frame, asked, classes } = frameOf([...pages]);
    assert.equal(await loadGame(frame, "g.html?room=solo"), ok, pages.join());
    assert.deepEqual(asked, Array(times).fill("g.html?room=solo"));
    assert.equal(classes.has("loading"), !ok);
    frame.dispatchEvent(new Event("load"));   // the game moving on by itself is its own business
    assert.equal(asked.length, times);
  }
});

test("each page of a game is told the address to make its links from", () => {
  const frame = new EventTarget();
  const page = meta => { const p = { meta, querySelector: () => p.meta, createElement: () => ({}), head: { append: m => { p.meta = m; } } }; return p; };
  const first = frame.contentDocument = page({ content: "../" });
  giveAddress(frame, "https://x.test/#play=g");
  assert.equal(first.meta.content, "https://x.test/#play=g");
  const next = frame.contentDocument = page(null);
  frame.dispatchEvent(new Event("load"));
  assert.deepEqual(next.meta, { name: "address", content: "https://x.test/#play=g" });
  frame.contentDocument = null;   // a page that can't be looked into
  frame.dispatchEvent(new Event("load"));
});

test("the service worker reads the cache the package is put in", () => {
  assert.ok(readFileSync(new URL("../private/sw.js", import.meta.url), "utf8").includes(`"${cacheName("")}" + id`));
});

test("a controller's page is all in the hub, and has nothing of the locked game", () => {
  const games = PRIVATE.filter(g => g.controller);
  assert.ok(games.length);
  for (const { controller } of games) {
    const at = new URL(controller), root = new URL("../src/private/", import.meta.url).href;
    assert.ok(at.href.startsWith(root));
    const page = readFileSync(at, "utf8");
    assert.match(page, /<meta name="address"/, "the frame knows it by this (frame.js)");
    assert.ok(readFileSync(new URL(page.match(/<meta name="hub" content="([^"]+)"/)[1] + "src/net.js", at), "utf8"));
    const seen = new Set(), folder = new URL("./", at).href;
    const look = url => {
      if (seen.has(url.href)) return;
      seen.add(url.href);
      // The hub's own keys for phones are fine: they're open, and always there.
      if (!url.href.startsWith(folder)) { assert.ok(url.href.startsWith(new URL("../src/pad/", import.meta.url).href), url.href); readFileSync(url); return; }
      const text = url === at ? page : readFileSync(url, "utf8");
      for (const [, a, b] of text.matchAll(/\bfrom ["'](\.[^"']+)["']|\b(?:src|href)="([^":]+)"/g)) look(new URL(a ?? b, url));
    };
    look(at);
    assert.ok(seen.size > 3);
  }
});
