// The notes on the hub's home page that came from players, part of the matchmaking server: feedback
// (feedback.cjs) the hub's owner approved. Anyone on the internet can ask here, so:
// - nothing is shown unless the owner approved that very note: approving names it by a hash of its words.
//   What anyone can read is made from the approved copy alone, field by field (readShown in
//   feedback-rules.js): never who wrote it, their name, when, or that it answers another note;
// - who the owner is, is one sign-in ("google:<id>") set on the server (OWNER). Every request brings a
//   player's id and secret, and that player must be the one that sign-in, checked with Google, belongs to
//   now. Without OWNER nobody is; no player becomes it by being first, or alone. Everyone else gets the same 403;
// - feedback-rules.js says exactly what a request may hold. There's no database, and nothing sent is used in a
//   path, a command, a log line or an object's key;
// - requests are limited per network and per account, and the notes shown in number;
// - whatever goes wrong here, feedback, rooms and ratings carry on.
//
//   GET  BASE/shown -> [{id, text, lang, game?}], newest first
//   POST BASE/shown {pid, secret, do, ...}   do: see REQUESTS in feedback-rules.js
//     -> {waiting: [{id, day, kind, text, lang, game?, about?, may?, name?}], more, shown: [as above]}
//        more: how many older ones wait beyond those listed
//
// The file (shown.json): {shown: [{id, from, text, lang, game?}], done: [[hash, day]]}. done are the notes
// declined or taken down, remembered until the note itself is deleted. Changes are made one at a time, and
// count only once the new file has replaced the old one whole; a shown note is a copy, so it outlives the
// 180 days feedback is kept, until it's taken down.
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
const express = require("express");
const { limiter } = require("./network.cjs");

const LIMITS = {
  body: 4096,            // bytes; the longest text fits
  shown: 50,
  listed: 100,           // waiting notes in one answer
  queue: 20,             // changes waiting for the disk
  reads: [{ per: 60e3, each: 240, all: 12000 }],      // per network; a school is one
  requests: [{ per: 60e3, each: 60, all: 3000 }],     // per network, whoever asks
  own: [{ per: 60e3, each: 60, all: 60 }],            // the owner
};
const isOwner = s => typeof s === "string" && /^[a-z]{1,16}:[\w-]{1,128}$/.test(s);

// A file that can't be read stops this feature rather than being written over.
async function openStore(file, rules, known) {
  await fs.rm(file + ".tmp", { force: true });
  let book = { shown: [], done: [] };
  try {
    const bad = () => { throw Object.assign(new Error(), { code: "not a book" }); };
    const old = JSON.parse(await fs.readFile(file, "utf8"));
    if (!old || !Array.isArray(old.shown) || !Array.isArray(old.done)) bad();
    book = {
      shown: old.shown.map(n => { const v = rules.readShown(n, known); return v && typeof n.from === "string" ? { ...v, from: n.from } : bad(); }),
      done: old.done.map(d => Array.isArray(d) && typeof d[0] === "string" && rules.isDay(d[1]) ? [d[0], d[1]] : bad()),
    };
  } catch (e) { if (e.code !== "ENOENT") throw e; }
  return {
    get book() { return book; },
    async replace(next) {
      await fs.rm(file + ".tmp", { force: true });
      const f = await fs.open(file + ".tmp", "wx", 0o600);
      try { await f.writeFile(JSON.stringify(next)); await f.sync(); } finally { await f.close(); }
      await fs.rename(file + ".tmp", file);
      book = next;
    },
  };
}

// Adds path to the server's app. origins: the pages that may post; load(): a promise of {rules, known};
// notes(): every note kept (feedback.cjs); owner: OWNER; hub: who({pid, secret}) -> the player they are or
// null, playerOf(sign-in) -> its player.
function shown(app, path, { file, origins, load, notes, owner, hub, limits: some, now = Date.now }) {
  const limits = { ...LIMITS, ...some };
  const problem = (what, e) => console.error(`shown: ${what} (${(e && e.code) || (e && e.name) || "error"})`);   // never what was sent
  if (owner && !isOwner(owner)) console.error("shown: OWNER isn't a sign-in like google:123, so nobody is the owner");
  const owns = id => !!id && isOwner(owner) && hub.playerOf(owner) === id;
  const may = { reads: limiter(limits.reads), requests: limiter(limits.requests), own: limiter(limits.own, id => id) };
  let ready = null;
  load().then(async ({ rules, known }) => { ready = { rules, known, store: await openStore(file, rules, known) }; }).catch(e => problem("off", e));

  const open = () => ready.store.book.shown.map(n => ready.rules.readShown(n, ready.known)).reverse();
  // The notes neither shown nor done with, newest first.
  async function waiting() {
    const { shown, done } = ready.store.book, handled = new Set([...shown.map(n => n.from), ...done.map(d => d[0])]);
    return (await notes()).filter(n => !handled.has(n.id)).reverse();
  }
  async function look() {
    const all = await waiting();
    return { waiting: all.slice(0, limits.listed), more: Math.max(0, all.length - limits.listed), shown: open() };
  }
  // What each does to the book -> the new one, or {status, why}. The book it's given is never changed.
  const no = (status, why) => ({ status, why });
  const today = () => ready.rules.dayOf(now());
  const DO = {
    async approve({ shown, done }, { id, text }) {
      const note = (await waiting()).find(n => n.id === id);
      if (!note) return no(409, "gone");
      if (shown.length >= limits.shown) return no(409, "full");
      const { lang, game } = note;
      return { shown: [...shown, { id: crypto.randomBytes(8).toString("hex"), from: id, text, lang, ...(game && { game }) }], done };
    },
    async decline({ shown, done }, { id }) {
      return (await waiting()).some(n => n.id === id) ? { shown, done: [...done, [id, today()]] } : no(409, "gone");
    },
    edit({ shown, done }, { id, text }) {
      return shown.some(n => n.id === id) ? { shown: shown.map(n => n.id === id ? { ...n, text } : n), done } : no(409, "gone");
    },
    down({ shown, done }, { id }) {
      const n = shown.find(n => n.id === id);
      return n ? { shown: shown.filter(m => m !== n), done: [...done, [n.from, today()]] } : no(409, "gone");
    },
  };
  let queue = Promise.resolve(), queued = 0;
  async function change(b) {
    if (queued >= limits.queue) return no(503, "busy");
    queued++;
    const p = queue.then(async () => {
      const next = await DO[b.do](ready.store.book, b);
      if (next.status) return next;
      const from = ready.rules.firstKept(now());
      await ready.store.replace({ ...next, done: next.done.filter(d => d[1] >= from) });
      return null;
    });
    queue = p.catch(() => {});
    try { return await p; } finally { queued--; }
  }

  const route = express.Router({ caseSensitive: true, strict: true });
  route.use((req, res, next) => {
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    if (req.method === "GET") {
      res.set("Access-Control-Allow-Origin", "*");
      return may.reads(req) ? next() : res.sendStatus(429);
    }
    const origin = req.get("Origin");
    res.set("Vary", "Origin");
    if (!origins.includes(origin)) return res.sendStatus(403);
    res.set({ "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET, POST" });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    if (req.method !== "POST") return res.sendStatus(405);
    if (!may.requests(req)) return res.sendStatus(429);
    next();
  });
  route.get("/", (req, res) => ready ? res.json(open()) : res.sendStatus(503));
  route.use(express.json({ limit: limits.body, type: () => true, inflate: false }));
  route.post("/", async (req, res) => {
    try {
      if (!ready) return res.sendStatus(503);
      const b = ready.rules.readRequest(req.body);
      if (!b) return res.sendStatus(400);
      const id = hub.who(b);
      if (!owns(id)) return res.sendStatus(403);
      if (!may.own(id)) return res.sendStatus(429);
      const refused = b.do === "look" ? null : await change(b);
      if (refused) return res.status(refused.status).json({ why: refused.why });
      res.json(await look());
    } catch (e) { problem("couldn't answer", e); if (!res.headersSent) res.sendStatus(503); }
  });
  route.use((err, req, res, next) => res.sendStatus(err.status || 400));
  app.use(path, route);
}

module.exports = { shown, LIMITS };
