// Serves private games out of this browser's cache, where src/private/package.js unpacks them: a request
// for private/<id>/<path> is that file of the package. Everything else goes to the network untouched.
// A page opens with the newest whole version (src/private/versions.js) and gets every file of it from that one, also
// when a newer version arrives meanwhile.
importScripts("../src/private/versions.js");
const scope = registration.scope, versions = privateVersions(scope);
const pages = new Map();   // client id -> its cache; the worker may be stopped at any time, so versions.js keeps it too
const lacking = new Set();   // games whose copy from before versions had caches of their own turned out to lack a script

addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));

async function pin(id, client, cache) {
  if (!client || pages.get(client) === cache) return;
  pages.set(client, cache);
  // Without room to write it down the page still opens.
  if (cache !== versions.old(id)) await versions.use(id, cache, client).catch(() => {});
}
async function tidy(id, now) {
  const open = (await clients.matchAll({ type: "all", includeUncontrolled: true })).filter(c => c.url.startsWith(`${scope}${id}/`)).map(c => c.id);
  await versions.tidy(id, now, new Set(open));
}
const before = async id => await caches.has(versions.old(id)) ? versions.old(id) : null;
// The version for a page that opens, and for one that's open: a page from before versions had caches of their own has none written down.
const forNew = async id => (await versions.newest(id))?.cache ?? await before(id);
const forOpen = async (id, client) => pages.get(client) ?? await versions.usedBy(id, client) ?? await before(id) ?? await forNew(id);

// Not on this device (any more), or not whole: the hub gets it anew. In the hub's frame (src/private/view.js) it's asked to,
// anywhere else the way goes there. `opened`: the frame had the game before, and it was loaded again.
const lost = (search, opened = false) => new Response(`<!doctype html><meta charset="utf-8"><title>Game Hub</title>
<script>if (parent === self) location.replace(${JSON.stringify(scope + search).replaceAll("<", "\\u003c")}); else parent.postMessage({ hub: "again", opened: ${opened} }, location.origin);</script>
<a href="${scope}" target="_top">Game Hub</a>`, { headers: { "Content-Type": "text/html" } });

addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  const id = url.href.startsWith(scope) && url.href.slice(scope.length).match(/^([0-9a-f]{8})\//)?.[1];
  if (!id) return;
  const opens = e.request.mode === "navigate";
  e.respondWith((async () => {
    const cache = opens ? await forNew(id) : await forOpen(id, e.clientId), was = cache === versions.old(id);
    // Loading such a page again asks the hub for the game, once: with nothing else to be had it opens as it is.
    if (opens && was && lacking.delete(id)) return lost(url.search, true);
    const file = cache && await caches.match(url.href.split(/[?#]/)[0], { cacheName: cache });
    if (!file && was && e.request.destination === "script") lacking.add(id);
    if (!file) return opens ? lost(url.search) : new Response("Not in the package", { status: 404 });
    if (!opens) await pin(id, e.clientId, cache);
    await pin(id, e.resultingClientId, cache);
    if (opens && !was) e.waitUntil(tidy(id, cache));
    return file;
  })());
});
