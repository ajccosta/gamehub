// Notes from players (the hub's feedback form), part of the matchmaking server. Anyone on the internet can
// post here, so:
// - a note is one line of JSON added to a file of its own. There's no database, so no query to inject
//   into, and nothing a player sends is ever used in a path, a command, a log line or an object's key;
// - src/feedback-rules.js says exactly what a note may hold, and anything else is refused;
// - no request here gives notes back. The hub's owner reads them over SSH (relay/deploy-matchmaker.sh --feedback)
//   or on the hub, and may approve one to be shown: see shown.cjs, the only thing notes() below is for;
// - requests are limited per address, notes per address and in all each day, and the file's size, so a flood
//   can at worst stop feedback for as long as it lasts, and that day. Addresses are only counted in memory, never written or logged;
// - only the hub's own pages may post from a browser. Other programs can claim any origin, so nothing
//   relies on that: it just keeps other websites from using their visitors to post;
// - whatever goes wrong with the file, only feedback stops: rooms and ratings don't touch it.
const fs = require("node:fs/promises");
const crypto = require("node:crypto");
const express = require("express");
const { network } = require("./network.cjs");

const LIMITS = {
  body: 4096,            // bytes; a note of the longest text fits
  triesPerMinute: 6,     // per address, whatever comes of them
  addresses: 5000,       // counted at once; past it, new ones wait for the next minute
  notesPerDay: 20,       // per address
  allPerDay: 200,        // from everyone
  dayBytes: 100e3,       // from everyone; small enough that full days for as long as notes are kept fit the file,
                         // so a long flood can't fill it and shut feedback until those notes get old
  fileBytes: 20e6,       // of the file, whatever happens; then notes are refused until old ones go
  waiting: 20,           // notes waiting for the disk
};
const TIDY_EVERY = 6 * 3600e3;

// The file, held to its limits. rules: src/feedback-rules.js. now: for tests.
function openStore(file, rules, limits, now = Date.now) {
  let size = 0, todaySize = 0, torn = false, open = false, day = "", todays = new Set(), waiting = 0, queue = Promise.resolve();
  const line = n => JSON.stringify(n) + "\n";
  const turnDay = () => { const d = rules.dayOf(now()); if (d !== day) { day = d; todays = new Set(); todaySize = 0; } };

  // Reads the file, and rewrites it without the notes past their time (and any line cut short by a crash).
  // The new file is written beside it and takes its place whole, so a crash here loses nothing.
  async function tidy() {
    await fs.rm(file + ".tmp", { force: true });
    let old = "";
    try { old = await fs.readFile(file, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    turnDay();
    todays = new Set(); todaySize = 0;
    const from = rules.firstKept(now());
    let kept = "";
    for (const l of old.split("\n")) {
      let n;
      try { n = JSON.parse(l); } catch { continue; }
      if (!n || !rules.isDay(n.day) || n.day < from) continue;
      kept += l + "\n";
      if (n.day === day) { todays.add(l + "\n"); todaySize += Buffer.byteLength(l) + 1; }
    }
    if (kept !== old) {
      const f = await fs.open(file + ".tmp", "wx", 0o600);
      try { await f.writeFile(kept); await f.sync(); }
      catch (e) { await fs.rm(file + ".tmp", { force: true }); throw e; }
      finally { await f.close(); }
      await fs.rename(file + ".tmp", file);
    } else if (old) await fs.chmod(file, 0o600);
    size = Buffer.byteLength(kept);
    torn = false;
    open = true;
  }
  async function add(note) {
    if (!open) await tidy();
    turnDay();
    const l = line({ day, ...note });
    if (todays.has(l)) return "kept";   // sent again because the answer got lost
    const text = (torn ? "\n" : "") + l, bytes = Buffer.byteLength(text);
    if (todays.size >= limits.allPerDay || todaySize + bytes > limits.dayBytes) return "many";
    if (size + bytes > limits.fileBytes) return "full";
    size += bytes; todaySize += bytes;  // counted even if it fails: part of it may be there
    try { await fs.appendFile(file, text, { mode: 0o600 }); } catch (e) { torn = true; throw e; }
    torn = false;
    todays.add(l);
    return "new";
  }
  // Every note kept, oldest first: {id, day, sent}. Its id is a hash of its line, so it stands for exactly
  // these words, needs nothing more in the file, and notes from before there were ids have one too.
  async function list() {
    if (!open) await tidy();
    let all = "";
    try { all = await fs.readFile(file, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw e; }
    const from = rules.firstKept(now()), out = [];
    for (const l of all.split("\n")) {
      let n;
      try { n = JSON.parse(l); } catch { continue; }
      if (!n || !rules.isDay(n.day) || n.day < from) continue;
      const { day, ...sent } = n;
      out.push({ id: crypto.createHash("sha256").update(l).digest("hex").slice(0, 32), day, sent });
    }
    return out;
  }
  // One thing at a time on the file, in order.
  const next = job => { const p = queue.then(job); queue = p.catch(() => {}); return p; };
  return {
    tidy: () => next(tidy),
    list: () => next(list),
    async add(note) {
      if (waiting >= limits.waiting) return "busy";
      waiting++;
      try { return await next(() => add(note)); } finally { waiting--; }
    },
  };
}

// Adds POST path to the server's app. origins: the pages that may post; load(): a promise of
// {rules, known: {games, langs}}. Gives {notes()}: every note kept, for the owner's eyes.
function feedback(app, path, { file, origins, load, limits: some, now = Date.now }) {
  const limits = { ...LIMITS, ...some };
  const problem = (what, e) => console.error(`feedback: ${what} (${(e && e.code) || (e && e.name) || "error"})`);   // never what was sent
  let ready = null;
  load().then(({ rules, known }) => {
    ready = { rules, known, store: openStore(file, rules, limits, now) };
    const tidy = () => ready.store.tidy().catch(e => problem("couldn't tidy the file", e));
    setInterval(tidy, TIDY_EVERY).unref();
    return tidy();
  }).catch(e => problem("off", e));

  let tries = new Map(), notes = new Map(), notesDay = 0, told = 0;   // address -> how many
  setInterval(() => { tries = new Map(); }, 60e3).unref();
  const add1 = (map, k) => map.set(k, (map.get(k) || 0) + 1);

  const route = express.Router({ caseSensitive: true, strict: true });
  route.use((req, res, next) => {
    res.set({ "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" });
    const origin = req.get("Origin");
    if (!origins.includes(origin)) return res.sendStatus(403);
    res.set({ "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST" });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    if (req.method !== "POST") return res.sendStatus(405);
    const who = req.feedbackFrom = network(req.ip);
    if (!tries.has(who) && tries.size >= limits.addresses) return res.sendStatus(429);
    if (add1(tries, who).get(who) > limits.triesPerMinute) return res.sendStatus(429);
    next();
  });
  // Plain text too, like the other routes; not compressed, so nothing small unpacks into something big.
  route.use(express.json({ limit: limits.body, type: () => true, inflate: false }));
  route.post("/", async (req, res) => {
    try {
      if (!ready) return res.sendStatus(503);
      const { note, error } = ready.rules.readNote(req.body, ready.known);
      if (error) return res.sendStatus({ long: 413, game: 422 }[error] || 400);
      const today = Math.floor(now() / 864e5), who = req.feedbackFrom;
      if (today !== notesDay) { notesDay = today; notes = new Map(); }
      if ((notes.get(who) || 0) >= limits.notesPerDay) return res.sendStatus(429);
      add1(notes, who);                 // before waiting for the disk, so a burst can't slip past
      const got = await ready.store.add(note).catch(e => { problem("couldn't keep a note", e); return "failed"; });
      if ((got === "many" || got === "full") && told !== today) { told = today; problem("refusing notes, too much today or in all", { code: got }); }
      if (got !== "new") { const n = notes.get(who) - 1; if (n > 0) notes.set(who, n); else notes.delete(who); }
      res.sendStatus({ new: 204, kept: 204, many: 429, full: 507 }[got] || 503);
    } catch (e) { problem("couldn't answer", e); if (!res.headersSent) res.sendStatus(500); }
  });
  route.use((err, req, res, next) => res.sendStatus(err.status || 400));
  app.use(path, route);
  // The file is checked again on the way out, like anything else that came from outside.
  return { async notes() {
    if (!ready) throw Object.assign(new Error("not ready"), { code: "not ready" });
    const { rules, known, store } = ready, out = [];
    for (const { id, day, sent } of await store.list()) {
      let { note, error } = rules.readNote(sent, known);
      if (error === "game") { const { game, ...rest } = sent; ({ note } = rules.readNote(rest, known)); }   // the hub no longer has it
      if (note) out.push({ ...note, id, day });
    }
    return out;
  } };
}

module.exports = { feedback, openStore, network, LIMITS };
