// Opens the hub without internet, from the copy src/offline.js keeps in this browser. Online the page and
// its files come from the site, so a new version shows on the next load. When the site can't be reached,
// the page is the copy's.
//
// A page doesn't get files of two versions: which one it was opened with is noted. One opened from a copy
// gets everything from that copy, even when the internet is back. One from the site is asked for anew, not
// taken from the browser's cache (GitHub lets it keep files for ten minutes), and so is a file older than it. Private games have a worker of their
// own (private/sw.js), as this one can't tell their files from the site's.
const COPIES = "hub-copy-", NOTES = "hub-offline";   // the caches; src/offline.js writes the copies
const SAME = 30_000;   // files published together are dated within this many ms of each other
const PATIENCE = 5000; // how long the site may take to answer before the copy opens
const FRESH = 600_000; // a copy this new may still be being written
const scope = registration.scope, PAGES = { "": "", "index.html": "", "replay.html": "replay.html", "controller.html": "controller.html", "hand.html": "hand.html", "race.html": "race.html" };

addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));
addEventListener("fetch", e => {
  const url = new URL(e.request.url), at = url.origin + url.pathname;
  if (e.request.method !== "GET" || !at.startsWith(scope)) return;
  const path = at.slice(scope.length);
  if (path.startsWith("private/")) return;
  if (e.request.mode !== "navigate") e.respondWith(file(e, at));
  else if (path in PAGES) e.respondWith(page(e, scope + PAGES[path]));
});

const note = name => scope + "offline/" + name;
const read = async name => (await caches.match(note(name), { cacheName: NOTES }))?.json();
const write = async (name, data) => (await caches.open(NOTES)).put(note(name), new Response(JSON.stringify(data)));
const dated = r => Date.parse(r.headers.get("last-modified"));
const same = (a, b) => Math.abs(a - b) <= SAME;
// The newest whole copy, {cache, time}, if there is one.
const copy = () => read("current");
const kept = (from, at) => caches.match(at, { cacheName: from.cache });

// Which version each page was opened with: client id -> {time, cache?, at}, `cache` when it's a copy. Written
// down too, as browsers stop a quiet worker and start it anew.
let opened;
const openedWith = () => opened ||= read("opened").then(o => new Map(Object.entries(o || {})), () => new Map());
async function live() {
  const all = await clients.matchAll({ includeUncontrolled: true, type: "all" });
  return new Set(all.map(c => c.id));
}
async function remember(e, from) {
  if (!e.resultingClientId) return;
  const map = await openedWith(), here = await live(), now = Date.now();
  for (const [id, o] of map) if (!here.has(id) && now - o.at > 86_400_000) map.delete(id);
  map.set(e.resultingClientId, { ...from, at: now });
  await write("opened", Object.fromEntries(map));
}
// Of a client that isn't noted (a worker, in some browsers): what the open pages have, if they all have the same.
async function versionOf(id) {
  const map = await openedWith();
  if (map.has(id)) return map.get(id);
  const here = await live(), all = [...map].filter(([k]) => here.has(k)).map(([, o]) => o);
  return all.length && all.every(o => o.cache === all[0].cache && same(o.time, all[0].time)) ? all[0] : null;
}

async function page(e, at) {
  const inside = e.request.destination === "iframe" && await versionOf(e.clientId);
  const newest = inside?.cache ? inside : await copy();
  const spare = newest && (!inside || same(newest.time, inside.time)) ? newest : null;
  const saved = spare && await kept(spare, at);
  const open = async () => { await remember(e, { cache: spare.cache, time: spare.time }); return saved; };
  if (inside?.cache && saved) return open();
  const asked = fetch(e.request, { cache: "no-cache" });
  let got;
  try { got = await (saved ? Promise.race([asked, new Promise((_, no) => setTimeout(no, PATIENCE, new Error("slow")))]) : asked); }
  catch (err) { asked.catch(() => {}); if (saved) return open(); throw err; }
  if (got.status >= 500 && saved) return open();
  await remember(e, { time: dated(got) });
  e.waitUntil(tidy());
  return got;
}

async function file(e, at) {
  const from = await versionOf(e.clientId);
  if (from?.cache) {
    const saved = await kept(from, at);
    if (saved) return saved;
    const got = await fetch(e.request);   // not one of the files kept (src/offline.js): only of the same version
    return !got.ok || same(dated(got), from.time) ? got : new Response("Of another version", { status: 504 });
  }
  // The copy's, when it's of the page's version: the internet went while the page was open, or a new version came.
  const spare = async () => { const c = from && await copy(); return c && same(c.time, from.time) ? kept(c, at) : null; };
  let got;
  try { got = await fetch(e.request); } catch (err) { const saved = await spare(); if (saved) return saved; throw err; }
  if (!from || !got.ok || !(Math.abs(dated(got) - from.time) > SAME)) return got;
  return dated(got) < from.time ? fetch(at, { cache: "reload" }).catch(() => got) : await spare() || got;
}

// Drops the copies a newer one replaced, once no page uses them.
async function tidy() {
  const now = await copy(), map = await openedWith(), here = await live();
  const used = new Set([now?.cache, ...[...map].filter(([id]) => here.has(id)).map(([, o]) => o.cache)]);
  for (const name of await caches.keys())
    if (name.startsWith(COPIES) && !used.has(name) && Date.now() - name.slice(COPIES.length) > FRESH) await caches.delete(name);
}
