// Accounts' extras and friends, part of the matchmaking server: friends and their status, the picture,
// settings that follow an account, totals of games, downloading and deleting one's data. Anyone on the
// internet can post here, so:
// - src/friends-rules.js says exactly what a request may hold, and anything else is refused. There's no
//   database, so no query to inject into, and nothing sent is used in a path, a command or a log line;
// - every request brings the player's id and secret, checked first. It acts as that player only: no
//   request can name another account to act as, and ids are public, so knowing one gives nothing;
// - a friend code finds a person and an id doesn't. An unknown code and a malformed one answer alike, and
//   being blocked or declined looks like still waiting;
// - who is online is only in memory, never in the file or the log;
// - requests are limited per network and per account, lists and the file in size;
// - whatever goes wrong here, rooms and ratings carry on.
//
//   POST BASE/friends {pid, secret, do, ...}   do: see REQUESTS in friends-rules.js
//
// The file (friends.json) is always replaced whole, by a rename, so a copy of it taken at any time is good.
// It's apart from data.json because a player's record there is public.
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
const express = require("express");
const { limiter } = require("./network.cjs");

const LIMITS = {
  body: 10e3,            // bytes; every chamber finished and every total fits
  people: 20000,
  fileBytes: 20e6,       // past it, nothing more is added
  tabs: 8,               // pages open per player; the oldest is dropped
  saveAfter: 1000,       // ms: changes close together are written once
  requests: [{ per: 60e3, each: 600, all: 6000 }],                                   // per network
  own: [{ per: 60e3, each: 60, all: 6000 }],                                         // per account, from here on
  codes: [{ per: 3600e3, each: 30, all: 3000 }, { per: 864e5, each: 100, all: 20000 }],
  data: [{ per: 3600e3, each: 10, all: 600 }],
  // The same for a network, well under what everyone may do, so that one can't use it all up.
  codesFrom: [{ per: 3600e3, each: 200, all: 3000 }, { per: 864e5, each: 1000, all: 20000 }],
  dataFrom: [{ per: 3600e3, each: 40, all: 600 }],
  deletes: [{ per: 3600e3, each: 10, all: Infinity }],                               // nobody else can use up someone's leaving
  starts: [{ per: 864e5, each: 100, all: 3000 }],                                    // per network
};

// The book in its file. A file that can't be read stops this feature rather than being written over.
async function openStore(file, rules, limits, problem) {
  await fs.rm(file + ".tmp", { force: true });
  let book = rules.newBook(), size = 0;
  try {
    const old = await fs.readFile(file, "utf8");
    book = JSON.parse(old);
    size = Buffer.byteLength(old);
    if (!book || !book.people || typeof book.people !== "object") throw Object.assign(new Error(), { code: "not a book" });
  } catch (e) { if (e.code !== "ENOENT") throw e; }
  let timer = null, queue = Promise.resolve();
  async function write() {
    const all = JSON.stringify(book);
    await fs.rm(file + ".tmp", { force: true });
    const f = await fs.open(file + ".tmp", "wx", 0o600);
    try { await f.writeFile(all); await f.sync(); } finally { await f.close(); }
    await fs.rename(file + ".tmp", file);
    size = Buffer.byteLength(all);
  }
  const saveNow = () => { clearTimeout(timer); timer = null; const p = queue.then(write); queue = p.catch(() => {}); return p; };
  const failed = e => { problem("couldn't write the file", e); save(30e3); };
  function save(after = limits.saveAfter) { timer ||= setTimeout(() => { timer = null; saveNow().catch(failed); }, after); }
  return { book, save, saveNow, full: () => size >= limits.fileBytes };
}

// Adds POST path to the server's app. What the rest of the server lends it:
//   who({pid, secret}): the player they are, or null.   nameOf(id): undefined when there's no such player
//   hosting(peer, token): the code of the room that peer hosts here, or null.   peerIsOn(peer), listed(peer)
//   signedIn(): a Set of the players with an account
//   signOutOthers(id, secret), erase(id): a promise, once it's on disk.   dataOf(id): all it keeps on a player
// load(): a promise of {rules, games: [id], chambers: [id]}. Gives {forget(id)}, for a player nobody can be any more.
function friends(app, path, { file, origins, load, hub, limits: some, now = Date.now }) {
  const limits = { ...LIMITS, ...some };
  const problem = (what, e) => console.error(`friends: ${what} (${(e && e.code) || (e && e.name) || "error"})`);   // never who or what
  const here = new Map();                         // player -> Map(page -> {at, playing?, peer?, code?})
  let ready = null, codes = new Map();            // friend code -> player
  load().then(async ({ rules, ...known }) => {
    const store = await openStore(file, rules, limits, problem);
    for (const [id, p] of Object.entries(store.book.people)) codes.set(p.code, id);
    ready = { rules, known, games: known.games, ...store };
    const tidy = () => {
      const today = rules.dayOf(now()), gone = rules.idle(store.book, today, hub.signedIn());
      gone.forEach(forget);
      if (rules.tidy(store.book, today) || gone.length) store.save();
    };
    tidy();
    setInterval(tidy, 6 * 3600e3).unref();
    setInterval(() => {
      for (const [id, tabs] of here) {
        for (const [tab, d] of tabs) if (now() - d.at >= rules.AWAY_AFTER) tabs.delete(tab);
        if (!tabs.size) here.delete(id);
      }
    }, 60e3).unref();
  }).catch(e => problem("off", e));

  const same = key => key, may = { requests: limiter(limits.requests), starts: limiter(limits.starts),
    own: limiter(limits.own, same), deletes: limiter(limits.deletes, same) };
  const both = (own, from) => { const a = limiter(own, same), b = limiter(from); return (id, req) => a(id) && b(req); };
  may.codes = both(limits.codes, limits.codesFrom);
  may.data = both(limits.data, limits.dataFrom);
  const newCode = () => {
    const { CODE_CHARS, CODE_LENGTH } = ready.rules;
    let code;
    do code = Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join(""); while (codes.has(code));
    return code;
  };
  const byCode = typed => codes.get(ready.rules.codeIn(typed));
  // The pages a player has open, with the room each hosts when friends may join it: one that's on the open
  // list anyway, or any if they said so.
  function devicesOf(id) {
    const { open } = ready.rules.personOf(ready.book, id) || {};
    return [...(here.get(id) || new Map()).values()].map(({ at, playing, peer, code }) =>
      ({ at, playing, ...(code && hub.peerIsOn(peer) && (open || hub.listed(peer)) && { room: code }) }));
  }
  const view = id => ready.rules.personOf(ready.book, id)
    ? ready.rules.viewOf(ready.book, id, { nameOf: hub.nameOf, devicesOf, now: now() }) : { none: true };
  function forget(id) {
    here.delete(id);
    const p = ready && ready.rules.personOf(ready.book, id);
    if (!p) return false;
    codes.delete(p.code);
    ready.rules.forget(ready.book, id);
    return true;
  }

  // Each: (player, request, req) -> a status, or an object to answer with. The caller is always `id`.
  const REFUSED = { you: 409, friend: 409, blocked: 409, many: 409, full: 409, none: 404 };
  const act = (what, id, them) => {
    const got = ready.rules.FRIEND_ACTIONS[what](ready.book, id, them, ready.rules.dayOf(now()));
    if (got !== "ok") return { status: REFUSED[got], why: got };
    ready.save();
    return view(id);
  };
  const DO = {
    look: id => view(id),
    start(id, b, req) {
      if (ready.rules.personOf(ready.book, id)) return view(id);
      if (ready.full() || Object.keys(ready.book.people).length >= limits.people) return 507;
      if (!may.starts(req)) return 429;
      const code = newCode();
      ready.book.people[id] = ready.rules.newPerson(code, ready.rules.dayOf(now()));
      codes.set(code, id);
      ready.save();
      return view(id);
    },
    here(id, { tab, playing, peer, token }) {
      const p = ready.rules.personOf(ready.book, id);
      // Someone with no friends, or who appears offline, has nobody to tell: then it isn't even remembered.
      if (p && p.friends.length && !p.hidden) {
        const tabs = here.get(id) || new Map(), code = peer && token ? hub.hosting(peer, token) : null;
        tabs.delete(tab);
        if (tabs.size >= limits.tabs) tabs.delete(tabs.keys().next().value);
        tabs.set(tab, { at: now(), ...(playing !== undefined && { playing: ready.games.includes(playing) ? playing : "" }), ...(code && { peer, code }) });
        here.set(id, tabs);
      }
      return view(id);
    },
    bye(id, { tab }) {
      const tabs = here.get(id);
      if (tabs && tabs.delete(tab) && !tabs.size) here.delete(id);
      return 204;
    },
    code(id, b, req) {
      const p = ready.rules.personOf(ready.book, id);
      if (!p) return 404;
      if (!may.codes(id, req)) return 429;
      codes.delete(p.code);
      p.code = newCode();
      codes.set(p.code, id);
      ready.save();
      return view(id);
    },
    peek(id, b, req) {
      if (!may.codes(id, req)) return 429;
      const them = byCode(b.code), p = them && ready.rules.personOf(ready.book, them), name = p && hub.nameOf(them);
      return name === undefined ? 404 : { name, pic: p.pic };
    },
    add(id, b, req) {
      if (!ready.rules.personOf(ready.book, id)) return 404;
      if (!may.codes(id, req)) return 429;
      if (ready.full()) return 507;
      const them = byCode(b.code);
      return them && hub.nameOf(them) !== undefined ? act("add", id, them) : 404;
    },
    set(id, b) {
      const p = ready.rules.personOf(ready.book, id);
      if (!p) return 404;
      for (const k of ["hidden", "open", "pic"]) if (b[k] !== undefined) p[k] = b[k];
      if (p.hidden) here.delete(id);
      ready.save();
      return view(id);
    },
    keep(id, b) {
      const p = ready.rules.personOf(ready.book, id);
      if (!p) return 404;
      if (ready.full()) return 507;
      ready.rules.keep(p, b.kept, ready.known);
      ready.save();
      return view(id);
    },
    played(id, b) {
      const p = ready.rules.personOf(ready.book, id);
      if (!p) return 404;
      if (ready.full()) return 507;
      ready.rules.addPlayed(p, b.played, ready.games);
      ready.save();
      return view(id);
    },
    data(id, b, req) {
      if (!may.data(id, req)) return 429;
      const { none, ...mine } = view(id);
      // The friends' status now isn't data about this player.
      if (!none) mine.friends = mine.friends.map(({ id, name, pic }) => ({ id, name, pic }));
      return { ...hub.dataOf(id), friends: none ? null : { ...mine, lastDay: new Date(ready.book.people[id].seen * 864e5).toISOString().slice(0, 10) } };
    },
    others(id, b) { hub.signOutOthers(id, b.secret); here.delete(id); return 204; },
    async delete(id) {
      if (!may.deletes(id)) return 429;
      forget(id);
      await Promise.all([hub.erase(id), ready.saveNow().catch(e => { ready.save(); throw e; })]);
      return 204;
    },
  };
  for (const what of ["accept", "decline", "cancel", "remove", "block", "unblock"])
    DO[what] = (id, b) => ready.rules.personOf(ready.book, id) ? act(what, id, b.who) : 404;

  const route = express.Router({ caseSensitive: true, strict: true });
  route.use((req, res, next) => {
    res.set({ "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" });
    const origin = req.get("Origin");
    if (!origins.includes(origin)) return res.sendStatus(403);
    res.set({ "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST" });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    if (req.method !== "POST") return res.sendStatus(405);
    if (!may.requests(req)) return res.sendStatus(429);
    next();
  });
  route.use(express.json({ limit: limits.body, type: () => true, inflate: false }));
  route.post("/", async (req, res) => {
    try {
      if (!ready) return res.sendStatus(503);
      const b = ready.rules.readRequest(req.body);
      if (!b) return res.sendStatus(400);
      const id = hub.who(b);
      if (!id) return res.sendStatus(403);
      if (!may.own(id)) return res.sendStatus(429);
      const p = ready.rules.personOf(ready.book, id), today = ready.rules.dayOf(now());
      if (p && p.seen !== today) { p.seen = today; ready.save(); }
      const got = await DO[b.do](id, b, req);
      if (typeof got === "number") return res.sendStatus(got);
      if (got.status) return res.status(got.status).json({ why: got.why });
      res.json(got);
    } catch (e) { problem("couldn't answer", e); if (!res.headersSent) res.sendStatus(500); }
  });
  route.use((err, req, res, next) => res.sendStatus(err.status || 400));
  app.use(path, route);
  return { forget: id => { if (forget(id)) ready.save(); } };
}

module.exports = { friends, LIMITS };
