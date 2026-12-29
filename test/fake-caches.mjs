// The browser's cache storage in memory: `all` is what's in it, cache name -> address -> response. `room` is how many
// more files fit, and `hold` makes putting one wait for good, as when the tab closes.
export function fakeCaches() {
  const all = new Map(), at = r => String(r.url ?? r);
  const it = {
    all, room: Infinity, hold: Infinity,
    has: async n => all.has(n), delete: async n => all.delete(n), keys: async () => [...all.keys()],
    match: async (r, { cacheName }) => all.get(cacheName)?.get(at(r))?.clone(),
    async open(n) {
      if (!all.has(n)) all.set(n, new Map());
      const box = all.get(n);
      return {
        keys: async () => [...box.keys()].map(url => ({ url })),
        async put(r, res) {
          if (it.hold-- <= 0) return new Promise(() => {});
          if (it.room-- <= 0) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
          box.set(at(r), res);
        },
      };
    },
  };
  return it;
}
