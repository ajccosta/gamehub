// Where a private game's package lies in this browser: every version in a cache of its own, private-<id>-<when>, with a
// note put in last that names all its files. A version counts only when the note and every file are there, so one that
// was cut short, or lost files since, is never opened; and one that arrives leaves the version a page is using alone.
// Which page uses which version is written in that version's cache too.
// Used by the hub (package.js) and by the worker that serves the files (private/sw.js). That one is a classic
// script, so this is a plain script: no imports or exports, only globalThis.privateVersions.
globalThis.privateVersions = (() => {
  const NOTE = ".package", USED = ".used/", RECENT = 60000, CUT = 600000;
  const old = id => "private-" + id;   // until December 2026: one cache, overwritten in place, with no note
  const when = cache => Number(cache.split("-")[2]);
  // The game's caches, newest first.
  const all = async id => (await caches.keys()).filter(n => n.startsWith(old(id) + "-")).sort((a, b) => when(b) - when(a));
  const read = async (cache, url) => (await caches.match(url, { cacheName: cache }))?.json();
  const json = data => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });

  // `root` is the address the games are served under, ending in private/.
  return root => {
    const at = (id, path) => new URL(`${id}/${path}`, root).href;
    // A version with all its files -> {cache, name, start, etag, files}, or null.
    async function whole(id, cache) {
      const note = await read(cache, at(id, NOTE));
      if (!note) return null;
      const here = new Set((await (await caches.open(cache)).keys()).map(r => r.url));
      return note.files.every(f => here.has(at(id, f))) ? { cache, ...note } : null;
    }
    async function newest(id) {
      for (const cache of await all(id)) { const v = await whole(id, cache); if (v) return v; }
      return null;
    }
    // Writes a version -> what newest gives for it. When that fails nothing is left of it, and the others are as they were.
    async function add(id, { name, start, etag, files }) {
      // What was cut short earlier. A recent one may be another tab's, still at it.
      for (const c of await all(id)) if (Date.now() - when(c) > CUT && !await read(c, at(id, NOTE))) await caches.delete(c);
      // After every version here, even when the device's clock was put back.
      const time = Math.max(Date.now(), ...(await all(id)).map(c => when(c) + 1));
      const cache = `${old(id)}-${time}-${Math.random().toString(36).slice(2, 8)}`, note = { name, start, etag, files: files.map(f => f.path) };
      try {
        const box = await caches.open(cache);
        await Promise.all(files.map(f => box.put(at(id, f.path), new Response(f.data, { headers: { "Content-Type": f.type } }))));
        await box.put(at(id, NOTE), json(note));
      } catch (e) { await caches.delete(cache); throw e; }
      return { cache, ...note };
    }
    const remove = async id => { for (const c of [old(id), ...await all(id)]) await caches.delete(c); };

    // Which version a page (a worker's client id) goes on with.
    const use = async (id, cache, client) => { if (await caches.has(cache)) await (await caches.open(cache)).put(at(id, USED + client), json(Date.now())); };
    async function usedBy(id, client) {
      for (const cache of await all(id)) if (await caches.match(at(id, USED + client), { cacheName: cache })) return cache;
      return null;
    }
    // Drops the versions before `now` that no open page uses. `open` has the client ids of this game's pages.
    async function tidy(id, now, open) {
      const known = new Set();
      for (const cache of await all(id)) {
        let used = false;
        for (const { url } of await (await caches.open(cache)).keys()) {
          const client = url.startsWith(at(id, USED)) && url.slice(at(id, USED).length);
          if (!client) continue;
          known.add(client);
          // A page on its way isn't among the open ones yet.
          if (open.has(client) || Date.now() - await read(cache, url) < RECENT) used = true;
        }
        if (!used && cache !== now && when(cache) <= when(now) && await read(cache, at(id, NOTE))) await caches.delete(cache);
      }
      if ([...open].every(c => known.has(c))) await caches.delete(old(id));
    }
    return { old, newest, add, remove, use, usedBy, tidy };
  };
})();
