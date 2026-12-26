// Keeps a copy of the hub in this browser, so the page opens without internet (sw.js serves it, and only
// then). The copy is taken a few seconds after the page loads, when the site has a version newer than the one kept.
//
// There's no build step, so no list of files either: they are found by following what the pages, styles
// and modules name. Written with a path that isn't there in full, a file isn't found: catalogues of
// translations are (`scope("game")` names them), and big data a game fetches as needed stays out
// (The High Way's tracks and cars, 2 MB, of a game that needs its server). test/offline.test.mjs checks what's kept.
//
// A copy is of one version or isn't kept. The site has no version number, but all the files of
// a publish are dated within seconds of each other (Last-Modified); an older one came from a cache and is
// asked for again.
import { LANGUAGES, catalogue } from "./i18n.js";
import { inApp } from "./app.js";
import { $ } from "./utils.js";

export const COPIES = "hub-copy-", NOTES = "hub-offline", SAME = 30_000;   // as in sw.js
const PAGES = ["", "replay.html"];

const all = (text, re) => [...text.matchAll(re)].map(m => m[1]);
// What a file names, by its type: text -> paths, relative to itself.
const NAMES = {
  html: text => all(text, /\b(?:src|href)="([^"#:]+)"/g),
  css: text => all(text, /url\(\s*["']?([^"')]+)/g),
  javascript: text => [...all(text, /\b(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"'\s]+)["']/g),
    ...all(text, /new URL\(\s*["'](\.{1,2}\/[^"'\s]+)["']\s*,\s*import\.meta\.url/g)],
};
const NAMES_TEXT = new RegExp(Object.keys(NAMES).join("|"));
export function named(text, type, url, root) {
  const kind = Object.keys(NAMES).find(k => type.includes(k));
  if (!kind) return [];
  const found = NAMES[kind](text).map(path => new URL(path, url));
  if (kind === "javascript") for (const dir of all(text, /\bscope\("(\w*)"\)/g))
    for (const l of LANGUAGES.slice(1)) found.push(new URL("src/" + catalogue(dir, l.id), root));
  return found.map(u => u.origin + u.pathname).filter(u => u.startsWith(root) && !u.startsWith(root + "private/"));
}

const dated = r => Date.parse(r.headers.get("last-modified"));
// Every file of the hub at `root` -> {time, files: [{url, type, data, time}]}, or null when they aren't all of
// one version: it's being published right now, or the site doesn't date its files so.
export async function collect(root, get = fetch) {
  const files = new Map(), found = new Set(), waiting = [];
  const add = url => { if (!found.has(url)) { found.add(url); waiting.push(url); } };
  let newest = -Infinity, mixed = false;
  async function take(url, options) {
    const r = await get(url, options);
    if (r.status === 404) return files.delete(url);   // a catalogue not written yet, or a path in a comment
    if (!r.ok) throw new Error(url + ": " + r.status);
    const type = r.headers.get("content-type") || "", data = await r.blob(), time = dated(r);
    if (Number.isNaN(time)) { mixed = true; return; }
    files.set(url, { url, type, data, time });
    newest = Math.max(newest, time);
    for (const u of named(NAMES_TEXT.test(type) ? await data.text() : "", type, url, root)) add(u);
  }
  // Six at a time.
  const each = (list, f) => Promise.all(Array.from({ length: 6 }, async () => { while (list.length && !mixed) await f(list.shift()); }));
  const rounds = async options => { while (waiting.length && !mixed) await each(waiting.splice(0), u => take(u, options)); };
  PAGES.forEach(p => add(root + p));
  // The pages themselves are asked for anew: they say which version is the site's.
  await each(waiting.splice(0), u => take(u, { cache: "no-cache" }));
  await rounds({ priority: "low" });
  const old = () => [...files.values()].filter(f => newest - f.time > SAME).map(f => f.url);
  await each(old(), u => take(u, { cache: "reload" }));
  await rounds({ cache: "reload" });
  return mixed || old().length ? null : { time: newest, files: [...files.values()] };
}
const note = root => root + "offline/current";
export const current = async (root, store = caches) => {
  const n = await (await store.match(note(root), { cacheName: NOTES }))?.json();
  return n && await store.has(n.cache) ? n : null;
};
// Makes the copy the site's version -> whether there is a whole copy, of now or before.
export async function update(root, { get = fetch, store = caches, now = Date.now() } = {}) {
  const have = await current(root, store);
  try {
    const page = await get(root, { cache: "no-cache" });
    if (!page.ok || have && Math.abs(dated(page) - have.time) <= SAME) return !!have;
    const got = await collect(root, get);
    if (!got) return !!have;
    const name = COPIES + now, cache = await store.open(name);
    try {
      await Promise.all(got.files.map(f => cache.put(f.url, new Response(f.data, { headers: { "Content-Type": f.type, "Last-Modified": new Date(f.time).toUTCString() } }))));
    } catch (e) { await store.delete(name); throw e; }   // no room for it
    // From here on it's the one that opens; sw.js drops the one before when no page needs it.
    await (await store.open(NOTES)).put(note(root), new Response(JSON.stringify({ cache: name, time: got.time })));
    return true;
  } catch { return !!have; }   // no internet, or it went halfway
}

// The Android app has the files in it, and a page from your own computer is one being worked on: its
// changes must show, and it shouldn't open when its server is off.
const local = /^(localhost|.*\.localhost|[\d.]+|\[.*\])$/;
export const wanted = ({ app, host, secure, saveData }) => !app && secure && !saveData && !local.test(host);

export async function keepOffline(root = new URL("../", import.meta.url).href) {
  if (!wanted({ app: inApp, host: location.hostname, secure: "serviceWorker" in navigator && "caches" in window, saveData: navigator.connection?.saveData })) return;
  const work = async () => {
    if (!await update(root)) return;
    await navigator.serviceWorker.register(root + "sw.js");
    $("offline-note").hidden = false;
  };
  // One tab at a time takes the copy.
  try { await (navigator.locks ? navigator.locks.request("hub-copy", work) : work()); } catch (e) { console.warn("no copy for offline", e); }
}
