// The copy of the hub kept for opening without internet: what's in it (src/offline.js) and who gets it (sw.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, readdirSync } from "node:fs";
import { collect, update, current, named, wanted, COPIES, NOTES } from "../src/offline.js";
import { SAME } from "../src/version.js";

const HERE = new URL("../", import.meta.url), ROOT = "https://hub.example/gamehub/";
const TYPES = { html: "text/html; charset=utf-8", js: "application/javascript; charset=utf-8", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const T1 = Date.parse("2026-12-26T10:00:00Z"), T2 = T1 + 3_600_000;
const answer = (body, type, time, status = 200) => new Response(body, { status, headers: { "content-type": type, ...(time && { "last-modified": new Date(time).toUTCString() }) } });

// A site of {path: text}, published at `time`. `cached` holds the browser's own older answers: path -> [text, time].
function site(files, time = T1) {
  const s = { files, time, cached: {}, down: false, asked: [], get: async (url, { cache } = {}) => {
    const path = String(url).slice(ROOT.length) || "index.html";
    s.asked.push(path);
    if (s.down) throw new TypeError("no internet");
    const type = TYPES[path.split(".").pop()];
    if (s.cached[path] && !cache) return answer(...[s.cached[path][0], type, s.cached[path][1]]);
    return path in s.files ? answer(s.files[path], type, s.time) : answer("", "text/html", 0, 404);
  } };
  return s;
}
const small = () => ({ "index.html": '<script type="module" src="src/main.js"></script>', "replay.html": "", "src/main.js": 'import "./a.js";', "src/a.js": "old" });

// As much of CacheStorage as they use.
function cacheStore() {
  const all = new Map(), key = k => String(k.url || k);
  const found = (name, k) => { const r = all.get(name)?.get(key(k)); return r && new Response(r.data, { headers: r.headers }); };
  const open = async name => { if (!all.has(name)) all.set(name, new Map());
    return { put: async (k, r) => void all.get(name).set(key(k), { data: await r.arrayBuffer(), headers: [...r.headers] }), match: async k => found(name, k) }; };
  return { open, has: async n => all.has(n), delete: async n => all.delete(n), keys: async () => [...all.keys()], match: async (k, { cacheName }) => found(cacheName, k) };
}
const text = async (store, path) => { const n = await current(ROOT, store); return (await store.match(ROOT + path, { cacheName: n.cache }))?.text(); };

test("every file the hub runs on is kept, but for the ones left out on purpose", async () => {
  const get = async url => {
    const path = url.slice(ROOT.length) || "index.html";
    try { return answer(readFileSync(new URL(path, HERE)), TYPES[path.split(".").pop()], T1); } catch { return answer("", "text/html", 0, 404); }
  };
  const got = await collect(ROOT, get), kept = new Set(got.files.map(f => f.url.slice(ROOT.length)));
  const OUT = [/^src\/games\/highway\/(tracks|cars)\//, /^vendor\/LICENSES\.txt$/, /\.md$/, /^src\/games\/realpool\/demo\.js$/, /\.m4a$/];
  const have = ["src", "vendor"].flatMap(d => readdirSync(new URL(d, HERE), { recursive: true, withFileTypes: true })
    .filter(f => f.isFile() && !f.name.startsWith(".")).map(f => (f.parentPath ?? f.path).replaceAll("\\", "/").replace(/\/$/, "").replace(HERE.pathname.replace(/\/$/, "") + "/", "") + "/" + f.name));
  assert.ok(have.length > 500);
  assert.deepEqual(have.filter(f => !kept.has(f) && !OUT.some(o => o.test(f))), []);
  assert.deepEqual([...kept].filter(f => OUT.some(o => o.test(f)) || f.startsWith("private/")), []);
  for (const f of ["", "replay.html", "controller.html", "hand.html", "race.html", "styles.css", "icon-tab.svg"]) assert.ok(kept.has(f), f);
  const size = got.files.reduce((n, f) => n + f.data.size, 0);
  assert.ok(size < 6e6, `${size} bytes: is something big in it that needn't be?`);
});

test("files are found where they are named", () => {
  const js = 'import { a } from "./a.js"; export * from "../b.js"; import "./c.js"; const d = () => import("./d.js"), n = new URL("./n.json", import.meta.url), far = new URL("../../private/", import.meta.url); const { t } = scope("hive"); import x from "node:fs";';
  assert.deepEqual(named(js, "text/javascript", ROOT + "src/x/y.js", ROOT).map(u => u.slice(ROOT.length)),
    ["src/x/a.js", "src/b.js", "src/x/c.js", "src/x/d.js", "src/x/n.json", "src/games/hive/lang/pt-PT.js"]);
  assert.deepEqual(named('a{src:url(f.woff2)} b{background:url("data:image/png;base64,x")}', "text/css", ROOT + "vendor/x.css", ROOT), [ROOT + "vendor/f.woff2"]);
  assert.deepEqual(named('<a href="https://else.example/x.js"></a><a href="#top"></a><img src="i.svg">', "text/html", ROOT, ROOT), [ROOT + "i.svg"]);
});

test("a new version replaces the copy, whole", async () => {
  const s = site(small()), store = cacheStore(), o = { get: s.get, store };
  assert.equal(await update(ROOT, { ...o, now: 1 }), true);
  assert.equal(await text(store, "src/a.js"), "old");
  s.asked = [];
  await update(ROOT, { ...o, now: 2 });
  assert.deepEqual(s.asked, ["index.html"], "nothing new: only the page is asked for");
  s.time = T2; s.files["src/a.js"] = "new";
  await update(ROOT, { ...o, now: 3 });
  assert.equal(await text(store, "src/a.js"), "new");
  assert.equal((await current(ROOT, store)).time, T2);
});

test("an old file from the browser's cache is asked for again", async () => {
  const s = site(small(), T2), store = cacheStore();
  s.cached["src/a.js"] = ["stale", T1];
  s.files["src/a.js"] = "new";
  assert.equal(await update(ROOT, { get: s.get, store }), true);
  assert.equal(await text(store, "src/a.js"), "new");
});

test("a mix of versions, or half a copy, is never kept", async () => {
  const s = site(small()), store = cacheStore();
  await update(ROOT, { get: s.get, store, now: 1 });
  const before = await current(ROOT, store);
  s.time = T2; s.files["src/a.js"] = "new";
  // published while it's being copied: one file stays old whatever is asked
  const mixed = async (url, how) => url.endsWith("a.js") ? answer("old", TYPES.js, T1) : s.get(url, how);
  assert.equal(await update(ROOT, { get: mixed, store, now: 2 }), true);
  assert.deepEqual(await current(ROOT, store), before);
  // the internet goes halfway
  const cut = async (url, how) => { if (url.endsWith("a.js")) throw new TypeError("no internet"); return s.get(url, how); };
  assert.equal(await update(ROOT, { get: cut, store, now: 3 }), true);
  assert.deepEqual(await current(ROOT, store), before);
  // no room
  const full = { ...store, open: async n => n === COPIES + 4 ? (await store.open(n), { put: async () => { throw new Error("full"); } }) : store.open(n) };
  await update(ROOT, { get: s.get, store: full, now: 4 });
  assert.deepEqual(await current(ROOT, store), before);
  assert.equal(await store.has(COPIES + 4), false);
  assert.equal(await update(ROOT, { get: cut, store: cacheStore() }), false, "and with none before, there's none");
});

test("a site that doesn't date its files gives no copy", async () => {
  const s = site(small(), 0);
  assert.equal(await update(ROOT, { get: s.get, store: cacheStore() }), false);
});

test("not in the app, on your own computer or when saving data", () => {
  const on = { app: false, host: "ajccosta.github.io", secure: true, saveData: undefined };
  assert.equal(wanted(on), true);
  for (const off of [{ app: true }, { secure: false }, { saveData: true }, { host: "localhost" }, { host: "127.0.0.1" }, { host: "192.168.1.7" }, { host: "[::1]" }])
    assert.equal(wanted({ ...on, ...off }), false, JSON.stringify(off));
});

// --- the worker ---
const code = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
function worker(store, s) {
  const on = {}, open = new Set();
  const w = { live: open, start() {
    vm.runInNewContext(code, { addEventListener: (k, f) => on[k] = f, registration: { scope: ROOT }, skipWaiting() {}, caches: store, URL, Response, Date, Promise, Map, Set, Error, Object, JSON, Math, setTimeout: (f, ms, x) => setTimeout(f, ms / 100, x),
      clients: { claim() {}, matchAll: async () => [...open].map(id => ({ id })) }, fetch: (r, o) => s.get(r.url || r, o) });
  },
  // -> the answer's text, "failed", or undefined when the worker leaves it to the browser
  async ask(path, { page, from = "", frame } = {}) {
    let got; const later = [];
    if (page) open.add(page);
    on.fetch({ request: { url: ROOT + path, method: "GET", mode: page ? "navigate" : "cors", destination: frame ? "iframe" : "" }, clientId: from, resultingClientId: page || "",
      respondWith: p => got = p, waitUntil: p => later.push(p) });
    if (!got) return undefined;
    try { const r = await got; await Promise.all(later); return r.ok ? await r.text() : r.status; } catch { return "failed"; }
  } };
  w.start();
  return w;
}
async function visited(s = site({ ...small(), "index.html": "page 1", "src/main.js": "main 1", "src/big.json": "big 1" })) {
  const store = cacheStore(), cache = await store.open(COPIES + 1);
  for (const [p, body] of Object.entries(s.files)) if (p !== "src/big.json") await cache.put(ROOT + (p === "index.html" ? "" : p), answer(body, "text/plain", s.time));
  await (await store.open(NOTES)).put(ROOT + "offline/current", new Response(JSON.stringify({ cache: COPIES + 1, time: s.time })));
  return { s, store, w: worker(store, s) };
}
const publish = s => { s.time = T2; s.files["index.html"] = "page 2"; s.files["src/main.js"] = "main 2"; s.files["src/big.json"] = "big 2"; };

test("online, everything comes from the site; offline, from the copy", async () => {
  const { s, w } = await visited();
  publish(s);
  assert.equal(await w.ask("", { page: "p1" }), "page 2");
  assert.equal(await w.ask("src/main.js", { from: "p1" }), "main 2");
  s.down = true;
  assert.equal(await w.ask("?try=hive", { page: "p2" }), "page 1");
  assert.equal(await w.ask("index.html", { page: "p3" }), "page 1");
  assert.equal(await w.ask("src/main.js", { from: "p2" }), "main 1");
});
test("a page opened from the copy stays on it when the internet is back, even if the worker restarts", async () => {
  const { s, w } = await visited();
  s.down = true; await w.ask("", { page: "p1" });
  publish(s); s.down = false; w.start();
  assert.equal(await w.ask("src/main.js", { from: "p1" }), "main 1");
  assert.equal(await w.ask("src/main.js", { from: "its worker" }), "main 1");
  assert.equal(await w.ask("replay.html", { page: "f1", from: "p1", frame: true }), "");
  assert.equal(await w.ask("src/main.js", { from: "f1" }), "main 1");
  assert.equal(await w.ask("src/big.json", { from: "p1" }), 504, "a file not kept, of another version");
  w.live.clear();
  assert.equal(await w.ask("", { page: "p2" }), "page 2", "the next load is the new version");
});
test("the internet going mid-visit: the copy fills in only if it's the same version", async () => {
  const { s, w } = await visited();
  await w.ask("", { page: "p1" });
  s.down = true;
  assert.equal(await w.ask("src/main.js", { from: "p1" }), "main 1");
  s.down = false; publish(s); w.live.clear();
  await w.ask("", { page: "p2" });
  s.down = true;
  assert.equal(await w.ask("src/main.js", { from: "p2" }), "failed");
});
test("online, the browser's own older files don't mix in", async () => {
  const { s, w } = await visited();
  s.cached = { "index.html": ["page 1", T1], "src/main.js": ["main 1", T1] };
  publish(s);
  assert.equal(await w.ask("", { page: "p1" }), "page 2");
  assert.equal(await w.ask("src/main.js", { from: "p1" }), "main 2");
});
test("a version published while a page is open: the page's own files, if they were kept", async () => {
  const { s, w } = await visited();
  await w.ask("", { page: "p1" });
  publish(s);
  assert.equal(await w.ask("src/main.js", { from: "p1" }), "main 1");
  assert.equal(await w.ask("src/big.json", { from: "p1" }), "big 2", "not kept: what there is");
});
test("a site that hangs or is broken opens the copy; an ordinary refusal is shown", async () => {
  const { s, w } = await visited(), get = s.get;
  s.get = () => new Promise(() => {});
  assert.equal(await w.ask("", { page: "p1" }), "page 1");
  s.get = async () => answer("", "text/html", 0, 503);
  assert.equal(await w.ask("", { page: "p2" }), "page 1");
  s.get = async () => answer("", "text/html", 0, 404);
  assert.equal(await w.ask("", { page: "p3" }), 404);
  s.get = get;
});
test("other pages, private games and other sites are left alone", async () => {
  const { w } = await visited();
  assert.equal(await w.ask("signin.html?code=1", { page: "p1" }), undefined);
  assert.equal(await w.ask("private/0123abcd/index.html", { page: "p2" }), undefined);
  assert.equal(await w.ask("private/0123abcd/x.js", { from: "p2" }), undefined);
  assert.equal(await w.ask("../other/", { page: "p3" }), undefined);
});
test("a replaced copy goes once no page uses it", async () => {
  const { s, store, w } = await visited();
  s.down = true; await w.ask("", { page: "p1" });
  s.down = false; publish(s);
  await (await store.open(COPIES + 2)).put(ROOT, answer("page 2", "text/html", T2));
  await store.open(COPIES + Date.now());   // being written in another tab
  await (await store.open(NOTES)).put(ROOT + "offline/current", new Response(JSON.stringify({ cache: COPIES + 2, time: T2 })));
  await store.open("private-0123abcd");
  await w.ask("", { page: "p2" });
  assert.equal(await store.has(COPIES + 1), true);
  w.live.delete("p1");
  await w.ask("", { page: "p3" });
  assert.equal(await store.has(COPIES + 1), false);
  assert.equal((await store.keys()).length, 4);
});
test("sw.js and src/offline.js agree on the names", () => {
  assert.ok(code.includes(`COPIES = "${COPIES}", NOTES = "${NOTES}"`));
  assert.equal(Number(code.match(/SAME = ([\d_]+)/)[1].replaceAll("_", "")), SAME);
});
