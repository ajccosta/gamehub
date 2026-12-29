// A private game's versions in the browser's cache (src/private/versions.js, package.js) and the worker that serves
// them (private/sw.js, run here as the browser would): whatever is cut short, a page gets a whole version or none.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { fakeCaches } from "./fake-caches.mjs";

const store = new Map(), caches = fakeCaches(), files = caches.all;
const later = value => { const r = { result: value }; queueMicrotask(() => r.onsuccess()); return r; };
const objects = { get: k => later(store.get(k)), put: (v, k) => later(void store.set(k, structuredClone(v))) };
Object.assign(globalThis, { caches, indexedDB: { open: () => later({ transaction: () => ({ objectStore: () => objects }) }) } });

const ID = "0123abcd", OLD = "private-" + ID, N = 5;
const github = { version: 1, answer: 200, asked: 0 };
const names = ["page.html", ...Array.from({ length: N }, (_, i) => `src/m${i}.js`)];
globalThis.fetch = async () => {
  github.asked++;
  if (!github.answer) throw new TypeError("offline");
  const text = "version " + github.version;
  return new Response(github.answer === 200 ? gzipSync(JSON.stringify({ name: "G", start: "page.html", files: Object.fromEntries(names.map(n => [n, btoa(text)])) })) : "", { status: github.answer, headers: { etag: `"${github.version}"` } });
};
const { BASE, install, installed, known, uninstall } = await import("../src/private/package.js");
const get = () => install({ id: ID, url: "https://example.test/package.bin" }, "token");
const url = path => `${BASE}${ID}/${path}`;
const mine = () => [...files.keys()].filter(n => n.startsWith(OLD));

// Time passes only when told to.
const clock = { now: 1.8e12 }; Date.now = () => clock.now;
const wait = ms => { clock.now += ms; };

// ---- the worker, and pages that load through it ----
let open, count = 0;
function worker() {
  const on = {}, here = createContext({
    caches, URL, Response, Date, registration: { scope: BASE }, skipWaiting() {},
    clients: { matchAll: async () => [...open].map(([id, at]) => ({ id, url: at })), claim: async () => {} },
    addEventListener: (type, f) => { on[type] = f; },
    importScripts: at => runInContext(readFileSync(new URL(at, BASE + "sw.js"), "utf8"), here),
  });
  runInContext(readFileSync(new URL(BASE + "sw.js"), "utf8"), here);
  return async (path, { client = "", opens = null, destination = "script" } = {}) => {
    let answer; const after = [];
    on.fetch({ request: { url: url(path), mode: opens ? "navigate" : "cors", destination: opens ? "iframe" : destination }, clientId: client, resultingClientId: opens ?? "", respondWith: r => { answer = r; }, waitUntil: p => after.push(p) });
    const res = await answer; await Promise.all(after);
    return res && { status: res.status, text: await res.text() };
  };
}
let ask;
// A page opened with the worker -> {id, text}. It then has all its modules from `rest`.
async function page() { const id = "c" + ++count, { text } = await ask("page.html", { opens: id }); open.set(id, url("page.html")); return { id, text }; }
const rest = async p => [...new Set(await Promise.all(names.slice(1).map(async n => { const r = await ask(n, { client: p.id }); return r.status === 200 ? r.text : r.status; })))];
const close = p => open.delete(p.id);
const LOST = /hub: "again"/;

beforeEach(() => { store.clear(); files.clear(); caches.room = caches.hold = Infinity; Object.assign(github, { version: 1, answer: 200, asked: 0 }); open = new Map(); ask = worker(); wait(1e6); });
// As the hub before left it: one cache, with only the first `n` files when it was cut short.
async function before(n = names.length) {
  const box = await caches.open(OLD);
  for (const name of names.slice(0, n)) await box.put(url(name), new Response("version 0"));
  store.set("private-package-" + ID, { name: "G", start: "page.html", etag: '"1"' });
}

test("a version is put in, found whole, and not fetched into a second cache", async () => {
  assert.equal(await installed(ID), null); assert.equal(await known(ID), false);
  assert.equal((await get()).start, "page.html");
  assert.equal((await installed(ID)).etag, '"1"'); assert.ok(await known(ID));
  await get();
  assert.equal(mine().length, 1);
  const p = await page();
  assert.equal(p.text, "version 1"); assert.deepEqual(await rest(p), ["version 1"]);
  assert.equal((await ask("none.js", { client: p.id })).status, 404);
  await uninstall(ID);
  assert.equal(files.size, 0); assert.equal(await known(ID), false);
});

test("a tab closed while a new version is put in leaves the one before, and the next visit gets the new one", async () => {
  await get();
  for (const at of [0, 1, 3, names.length]) {   // the last: every file, but not the note
    github.version++; caches.hold = at;
    get(); await new Promise(r => setTimeout(r, 20));
    caches.hold = Infinity; github.answer = 0; wait(1000);
    assert.equal((await get()).problem, "offline");
    const was = `version ${github.version - 1}`, p = await page();
    assert.equal(p.text, was); assert.deepEqual(await rest(p), [was]); close(p);
    github.answer = 200; await get();
    const q = await page();
    assert.equal(q.text, "version " + github.version); assert.deepEqual(await rest(q), [q.text]); close(q);
  }
  wait(1e6); github.version++; await get(); await page();
  assert.equal(mine().length, 1, "what was cut short is cleared away");
});

test("without room for the new version the one before stays, and nothing is left of the new", async () => {
  caches.room = 3; assert.deepEqual(await get(), { problem: "space" });
  assert.equal(files.size, 0); caches.room = Infinity;
  await get(); github.version = 2; caches.room = 3;
  assert.deepEqual(await get(), { problem: "space" });
  assert.equal(mine().length, 1); assert.equal((await installed(ID)).etag, '"1"');
  caches.room = 0; const p = await page();
  assert.equal(p.text, "version 1"); assert.deepEqual(await rest(p), ["version 1"]);
});

test("a version that lost files is put in again, though GitHub has nothing newer", async () => {
  await get();
  const p = await page();
  files.get(mine()[0]).delete(url("src/m2.js"));
  assert.match((await page()).text, LOST, "loading the page again sends the hub for it");
  assert.equal(await installed(ID), null); assert.ok(await known(ID), "and the password isn't asked for");
  await get();
  const q = await page();
  assert.deepEqual(await rest(q), ["version 1"]); assert.equal(p.text, q.text);
});

test("two tabs that put a version in at once both get a whole one", async () => {
  await get(); github.version = 2;
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(a.start, b.start);
  const p = await page(), q = await page();
  assert.deepEqual([...await rest(p), ...await rest(q)], ["version 2", "version 2"]);
  assert.equal(mine().length, 1);
});

test("a newer version is the newest though the device's clock was put back", async () => {
  await get(); wait(-1e9); github.version = 2; await get();
  assert.equal((await installed(ID)).etag, '"2"'); assert.equal((await page()).text, "version 2");
});

test("an open page keeps its version while another tab gets a newer one, also when the worker was stopped", async () => {
  await get();
  const p = await page(); await ask("src/m0.js", { client: p.id });
  github.version = 2; await get(); wait(1e5);
  const q = await page();
  assert.equal(q.text, "version 2");
  ask = worker();
  assert.deepEqual(await rest(p), ["version 1"]); assert.deepEqual(await rest(q), ["version 2"]);
  close(p); wait(1e5); await page();
  assert.equal(mine().length, 1, "and once it's closed its version goes");
});

test("a copy from the hub before, whole or not, is replaced and needs no password", async () => {
  for (const n of [names.length, 3, 0]) {
    files.clear(); store.clear(); await before(n);
    assert.ok(await known(ID));
    await get();   // the same version by its etag
    const p = await page();
    assert.equal(p.text, "version 1"); assert.deepEqual(await rest(p), ["version 1"]);
    assert.ok(!files.has(OLD)); close(p); wait(1e6);
  }
  files.clear(); store.clear(); store.set("private-package-" + ID, { name: "G", start: "page.html", etag: '"1"' });
  assert.ok(await known(ID), "cleared away altogether"); assert.equal(await installed(ID), null);
});

test("a copy from the hub before still opens offline, and loading a broken one again asks the hub once", async () => {
  await before(); github.answer = 0;
  assert.equal((await get()).problem, "offline"); assert.equal((await installed(ID)).start, "page.html");
  const p = await page(); assert.deepEqual(await rest(p), ["version 0"]); assert.equal((await page()).text, "version 0");
  files.clear(); await before(3);
  const q = await page(); assert.deepEqual(await rest(q), ["version 0", 404]);
  assert.match((await page()).text, /hub: "again", opened: true/);
  assert.equal((await page()).text, "version 0", "with nothing else to be had it opens as it is");
});

test("a page open since the hub before keeps its files until it's closed", async () => {
  await before(); const p = { id: "early" }; open.set(p.id, url("page.html"));
  await get(); const q = await page();
  assert.deepEqual(await rest(p), ["version 0"]); assert.deepEqual(await rest(q), ["version 1"]);
  close(p); await page(); assert.ok(!files.has(OLD));
});

test("everything else is left to the network", async () => {
  await get();
  assert.equal(await ask("../sw.js"), undefined); assert.equal(await ask("../../src/main.js"), undefined);
});
