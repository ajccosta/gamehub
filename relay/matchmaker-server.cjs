// The hub's matchmaking server, run on the VM by relay/deploy-matchmaker.sh. Its jobs:
// - a PeerJS server, where players' browsers meet to link up (the room code is the host's peer id);
// - the list of open rooms on the home screen. A host whose room is public lists it here while it's
//   open; a private room is never listed and is only found by its code;
// - pipes, the last way through for players whose devices can't link up at all, not even through
//   the TURN relay (networks that let only web traffic out). See "Pipes" below;
// - reports from joining players on how they got through, or why they couldn't, logged to the
//   journal for relay/deploy-matchmaker.sh --reports;
// - players, their ratings and recent games, and tournaments, kept in a file (DATA) so they outlive a
//   restart. Games themselves still run in their host's tab: a host only tells the server how one
//   ended. The rules for ratings and brackets are src/league.js, which the hub draws them with too;
// - players' notes to the hub's owner, kept in a file of their own (relay/feedback.cjs), and the ones the
//   owner approved, shown on the home page (relay/shown.cjs);
// - friends, who of them is online, and what else hangs off an account (relay/friends.cjs), in another.
//
//   GET  BASE/lobbies   -> [{code, game, host, players, max, phase}]
//   POST BASE/lobbies   {id, token, room}  lists or refreshes that host's room; room: null unlists it
//   POST BASE/report    {ok, via, ms, ...}  a flat object of short values; no addresses or names
//   WS   BASE/pipe      see "Pipes"
//   POST BASE/players   {id?, secret?, name}  registers a player, or renames one -> {id, secret}
//   POST BASE/players/signin {via, token, nonce, id?, secret?, name}  -> {id, secret}: see "Sign-ins"
//   POST BASE/players/signout {pid, secret}  forgets this browser's secret
//   GET  BASE/players/:id                     -> {id, name, since, account, ratings, history}: league.js has the shape;
//                                                account: whether it's signed in with one (never which)
//   GET  BASE/ratings?game=                   -> [{id, name, r, n}], best first; game=all for the overall one
//   POST BASE/results   {id, token, pid, secret, key, game, seats: [pid], winners: [seat], match?: {t, m}}
//   POST BASE/seats     {pid, secret, room, game, key}  a player's own device: they sit in that room's game
//   GET  BASE/tournaments                     -> [summary], GET BASE/tournaments/:code -> the tournament
//   POST BASE/tournaments {pid, secret, name, game, games?, format}    creates one -> the tournament
//   POST BASE/feedback  {kind, text, lang, game?, about?, may?, name?}  keeps a note, for the owner only
//   GET  BASE/shown     -> [{id, text, lang, game?}]  the notes the owner approved, newest first
//   POST BASE/shown     {pid, secret, do, ...}  the owner (OWNER) sees, approves and declines notes: relay/shown.cjs
//   POST BASE/friends   {pid, secret, do, ...}  see relay/friends.cjs
//   POST BASE/tournaments/:code {pid, secret, do, match?, room?, games?}  join, leave, start, cancel, room, games
//
// A player's secret (only its hash is kept) is what lets a browser act as that player. A result comes
// from a room's host, connected here right now, who must be one of the players in it; the server
// can't see the game, so it takes the host's word for who won. Who played is each player's own word: a
// seat counts only if its player's device said, during the game, that they were in it (see "Seats").
//
// Only the peer that holds a room's id, connected here right now with its own PeerJS token, can list
// it, and a listing lasts exactly as long as that peer stays connected. Browsers slow the timers of
// background tabs to about one a minute, so a host's refreshes can't be what keeps it listed: TTL only
// catches a page that stopped updating its listing without leaving.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const { WebSocketServer } = require("ws");
const { ExpressPeerServer } = require("peer");
const { limiter } = require("./network.cjs");

const PORT = Number(process.env.PORT) || 9000;
const BASE = process.env.BASE || "/gh";
const ID_PREFIX = "gamehub-v1-";        // peerId() in src/utils.js
const TTL = 15 * 60e3;                  // hosts refresh every minute
// PeerJS clients ping every 5 s, but a background tab may only manage one a minute: allow three.
const ALIVE_TIMEOUT = 180e3;
const MAX_ROOMS = 1000;
// For limiter() in network.cjs: in each `per`, `each` from one network and `all` from everyone.
// Every new visitor is a sign-up, and a school or a mobile operator is one network, so a whole class
// arriving at once must fit.
const REPORTS = [{ per: 60e3, each: 20, all: 600 }];
const SIGNUPS = [{ per: 60e3, each: 40, all: 200 }, { per: 864e5, each: 500, all: 3000 }];
const SEATS = [{ per: 60e3, each: 300, all: 6000 }];
const RESULTS = [{ per: 60e3, each: 120, all: 3000 }];
const MAX_PLAYERS = 50000;              // the file is rewritten whole, so it can't grow for ever
const DATA = process.env.DATA || `${__dirname}/data.json`;
const MAX_TOURNAMENTS = 500, MAX_RESULTS = 5000;
const OPEN_FOR = 7 * 864e5, KEPT_FOR = 30 * 864e5;   // unstarted / finished tournaments, then forgotten

const app = express();
app.set("trust proxy", "loopback");
const server = http.createServer(app);
const peers = new Map();   // peer id -> its connected PeerJS client
const rooms = new Map();   // host peer id -> {room, at}

const text = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, n);
// What an object holds under a name someone sent: "toString" or "__proto__" finds nothing.
const own = (o, k) => Object.hasOwn(o, k) ? o[k] : undefined;
// Express 4 doesn't catch what an async handler throws, and that would end the process: every async
// route goes through this, so it answers an error like the others.
const safely = handler => async (req, res, next) => { try { await handler(req, res, next); } catch (e) { next(e); } };
const count = v => Math.max(0, Math.min(99, Math.floor(Number(v) || 0)));
function tidy(room, id) {
  if (!room || typeof room !== "object") return null;
  const code = text(room.code, 5).toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code) || ID_PREFIX + code.toLowerCase() !== id) return null;
  return { code, game: text(room.game, 24), host: text(room.host, 16), players: count(room.players), max: count(room.max),
    phase: room.phase === "game" ? "game" : "lobby" };
}
function prune(now = Date.now()) { for (const [id, r] of rooms) if (now - r.at > TTL || !peers.has(id)) rooms.delete(id); }

// Plain-text bodies too, so a browser can post without a CORS preflight (and with sendBeacon).
app.use(["lobbies", "report", "players", "ratings", "results", "seats", "tournaments"].map(r => `${BASE}/${r}`), (req, res, next) => {
  res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
}, express.json({ limit: "4kb", type: () => true }));
app.get(`${BASE}/lobbies`, (req, res) => { prune(); res.json([...rooms.values()].map(r => r.room)); });
app.post(`${BASE}/lobbies`, (req, res) => {
  const { id, token, room } = req.body || {};
  const client = peers.get(id);
  if (!client || client.getToken() !== token) return res.sendStatus(403);
  if (room === null) { rooms.delete(id); return res.sendStatus(204); }
  const clean = tidy(room, id);
  if (!clean) return res.sendStatus(400);
  if (!rooms.has(id) && rooms.size >= MAX_ROOMS) { prune(); if (rooms.size >= MAX_ROOMS) return res.sendStatus(503); }
  rooms.set(id, { room: clean, at: Date.now() });
  res.sendStatus(204);
});

// Keep only short plain values, so a report can't fill the journal or carry anything personal.
function flat(o) {
  const out = {};
  if (!o || typeof o !== "object") return out;
  for (const [k, v] of Object.entries(o).slice(0, 16)) {
    const key = text(k, 16);
    if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) out[key] = v;
    else if (typeof v === "string") out[key] = text(v, 40);
    else if (Array.isArray(v)) out[key] = v.slice(0, 8).map(x => text(x, 24));
  }
  return out;
}
const mayReport = limiter(REPORTS);
app.post(`${BASE}/report`, (req, res) => {
  if (mayReport(req)) console.log("report " + JSON.stringify(flat(req.body)));
  res.sendStatus(204);
});

// Players, results and tournaments.
let league = null;   // src/league.js, loaded below
// secrets: pid -> [hash], one per browser signed in as that player (an older file has one string).
// accounts: "google:<sub>" -> pid, for players who signed in with an account.
let db = { players: {}, secrets: {}, accounts: {}, tournaments: {}, results: [] };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA, "utf8")) }; } catch (e) { if (e.code !== "ENOENT") console.error("data: " + e.message); }
let saving = null, writing = Promise.resolve();
function save() { saving ||= setTimeout(() => saveNow().catch(e => console.error("data: " + e.message)), 2000); }
// One write at a time, since they share the temporary file. The promise is kept once it's on disk.
function saveNow() {
  clearTimeout(saving);
  saving = null;
  const done = writing.then(async () => {
    await fs.promises.writeFile(DATA + ".tmp", JSON.stringify(db));
    await fs.promises.rename(DATA + ".tmp", DATA);
  });
  writing = done.catch(() => {});
  return done;
}
const hash = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const newId = n => crypto.randomBytes(n).toString("base64url").slice(0, n);
const MAX_SECRETS = 8;   // browsers per player; the oldest is dropped
const secretsOf = id => [own(db.secrets, id) || []].flat();
const owns = (id, secret) => typeof id === "string" && typeof secret === "string" && secretsOf(id).includes(hash(secret));
const who = b => b && owns(b.pid, b.secret) ? b.pid : null;
const ready = (req, res, next) => league ? next() : res.sendStatus(503);
const summary = t => ({ code: t.code, name: t.name, game: t.game, games: t.games ? t.games.length : 1, format: t.format, phase: t.phase, players: t.players.length,
  owner: (t.players.find(p => p.id === t.owner) || {}).name || "" });
function forget(now = Date.now()) {
  for (const [code, t] of Object.entries(db.tournaments))
    if (now - t.created > (t.phase === "open" ? OPEN_FOR : KEPT_FOR) && t.phase !== "play") delete db.tournaments[code];
}

// Why this request can't have a new player: the status to answer, or 0 if it can.
const maySignUp = limiter(SIGNUPS);
const refused = req => Object.keys(db.players).length >= MAX_PLAYERS ? 503 : maySignUp(req) ? 0 : 429;
function newPlayer(name) {
  const id = newId(10);
  db.players[id] = league.newPlayer(name, Date.now());
  return id;
}
function addSecret(id) {
  const secret = newId(22);
  db.secrets[id] = [...secretsOf(id), hash(secret)].slice(-MAX_SECRETS);
  return secret;
}
app.post(`${BASE}/players`, ready, (req, res) => {
  const b = req.body || {}, name = text(b.name, 16).trim() || "Player";
  let id = owns(b.id, b.secret) ? b.id : null, secret = id ? b.secret : null;
  if (!id) {
    const no = refused(req);
    if (no) return res.sendStatus(no);
    id = newPlayer(name); secret = addSecret(id);
  }
  db.players[id].name = name;
  save();
  res.json({ id, secret });
});

// Sign-ins. Playing never needs one: an account only lets someone be the same player (ratings,
// recent games, tournaments) on another browser or after clearing this one. The hub gets a signed
// token from the account's provider (src/accounts.js) and the server checks it here, against the
// provider's published keys, so no call goes to the provider for any player. Only the provider's
// fixed user id ("sub") is kept, never an email, name or picture.
//   A known account gets its player and a new secret for this browser. A new one takes over the
// browser's own player if it brought one (so its ratings carry on), or else a new player.
// A provider: {issuers, audience (its client id, from the environment), keys (URL of its JWKS)}.
const PROVIDERS = {
  google: { issuers: ["https://accounts.google.com", "accounts.google.com"], audience: process.env.GOOGLE_CLIENT_ID,
    keys: process.env.GOOGLE_KEYS_URL || "https://www.googleapis.com/oauth2/v3/certs" },
};
const SKEW = 300;   // seconds of clock difference allowed
const keyCache = {};   // provider -> {at, keys: Map(kid -> KeyObject)}
const getJSON = url => new Promise((ok, fail) => {
  (url.startsWith("https:") ? require("node:https") : http).get(url, r => {
    let s = "";
    r.on("data", d => { s += d; if (s.length > 1e5) r.destroy(); }).on("end", () => { try { ok(JSON.parse(s)); } catch (e) { fail(e); } });
  }).on("error", fail).setTimeout(5000, function () { this.destroy(new Error("timeout")); });
});
async function keysOf(via, kid) {
  const c = keyCache[via];
  if (c && c.keys.has(kid) && Date.now() - c.at < 6 * 3600e3) return c.keys.get(kid);
  if (c && Date.now() - c.at < 60e3) return c.keys.get(kid);   // fetched just now: an unknown kid stays unknown
  const { keys = [] } = await getJSON(PROVIDERS[via].keys);
  const out = new Map();
  for (const k of keys) try { if (k.kty === "RSA" && k.kid) out.set(k.kid, crypto.createPublicKey({ key: k, format: "jwk" })); } catch {}
  keyCache[via] = { at: Date.now(), keys: out };
  return out.get(kid);
}
const seen = new Map();   // hash of a token already used -> its expiry, so each token signs in once
// The provider's user id when the token is good, else null.
async function verify(via, token, nonce) {
  const p = own(PROVIDERS, via);
  if (!p || !p.audience || typeof token !== "string" || typeof nonce !== "string" || !nonce) return null;
  const [h, b, sig] = token.split(".");
  if (!sig) return null;
  let head, claims;
  try { head = JSON.parse(Buffer.from(h, "base64url")); claims = JSON.parse(Buffer.from(b, "base64url")); } catch { return null; }
  if (!head || !claims || head.alg !== "RS256") return null;
  const key = await keysOf(via, head.kid).catch(() => null);
  if (!key || !crypto.verify("sha256", Buffer.from(h + "." + b), key, Buffer.from(sig, "base64url"))) return null;
  const now = Date.now() / 1000, aud = [claims.aud].flat();
  if (!p.issuers.includes(claims.iss) || !aud.includes(p.audience) || !(claims.exp + SKEW > now) || claims.iat - SKEW > now
    || claims.nonce !== nonce || typeof claims.sub !== "string" || !claims.sub) return null;
  for (const [k, exp] of seen) if (exp + SKEW < now) seen.delete(k);
  const th = hash(token);
  if (seen.has(th)) return null;
  seen.set(th, claims.exp);
  return claims.sub;
}
app.post(`${BASE}/players/signin`, ready, safely(async (req, res) => {
  const b = req.body || {}, via = text(b.via, 16), name = text(b.name, 16).trim() || "Player";
  if (!own(PROVIDERS, via)) return res.sendStatus(400);
  const sub = await verify(via, b.token, b.nonce);
  if (!sub) return res.sendStatus(403);
  const account = via + ":" + sub, linked = new Set(Object.values(db.accounts));
  const known = own(db.accounts, account);
  let id = own(db.players, known) ? known : null;
  // The account wins: the player this browser had can't be anyone's again, so it leaves its friends' lists.
  if (id && b.id !== id && owns(b.id, b.secret) && !linked.has(b.id) && secretsOf(b.id).length === 1 && friends) friends.forget(b.id);
  if (!id && owns(b.id, b.secret) && !linked.has(b.id)) id = b.id;
  if (!id) { const no = refused(req); if (no) return res.sendStatus(no); id = newPlayer(name); }
  db.accounts[account] = id;
  const secret = addSecret(id);
  save();
  res.json({ id, secret, name: db.players[id].name });
}));
app.post(`${BASE}/players/signout`, (req, res) => {
  const b = req.body || {};
  if (!who(b)) return res.sendStatus(403);
  db.secrets[b.pid] = secretsOf(b.pid).filter(s => s !== hash(b.secret));
  save();
  res.sendStatus(204);
});
app.get(`${BASE}/players/:id`, (req, res) => {
  const p = own(db.players, req.params.id);
  p ? res.json({ id: req.params.id, ...p, account: Object.values(db.accounts).includes(req.params.id) }) : res.sendStatus(404);
});
app.get(`${BASE}/ratings`, ready, (req, res) => res.json(league.leaderboard(db.players, text(req.query.game, 24))));

// Seats: which games each player's own device says they are in, in memory only. A game is its room (the
// host's peer), its key (when it started) and what it is; the word is good for one result. A device says it
// again now and then, so a restart here loses little.
const SEATED_FOR = 12 * 3600e3, MAX_SEATED = 4;   // games at once per player; the oldest is dropped
const seated = new Map();                         // player -> Map(game -> when it was last said)
const gameKey = (peer, key, game) => JSON.stringify([peer, key, game]);
const isSeated = (id, game) => { const at = seated.get(id)?.get(game); return at !== undefined && Date.now() - at < SEATED_FOR; };
setInterval(() => {
  for (const [id, games] of seated) {
    for (const [g, at] of games) if (Date.now() - at >= SEATED_FOR) games.delete(g);
    if (!games.size) seated.delete(id);
  }
}, 3600e3).unref();
const maySit = limiter(SEATS), mayFinish = limiter(RESULTS);
app.post(`${BASE}/seats`, (req, res) => {
  const b = req.body || {}, pid = who(b);
  if (!pid) return res.sendStatus(403);
  if (typeof b.room !== "string" || !/^[A-Z0-9]{5}$/.test(b.room) || typeof b.key !== "string" || !/^\d{1,20}$/.test(b.key)
    || typeof b.game !== "string" || !/^[a-z0-9-]{1,24}$/.test(b.game)) return res.sendStatus(400);
  if (!maySit(req)) return res.sendStatus(429);
  const games = seated.get(pid) || new Map(), g = gameKey(ID_PREFIX + b.room.toLowerCase(), b.key, b.game);
  games.delete(g);
  games.set(g, Date.now());
  if (games.size > MAX_SEATED) games.delete(games.keys().next().value);
  seated.set(pid, games);
  res.sendStatus(204);
});

app.post(`${BASE}/results`, ready, (req, res) => {
  const b = req.body || {}, host = peers.get(b.id), pid = who(b);
  if (!host || host.getToken() !== b.token || !pid) return res.sendStatus(403);
  if (!mayFinish(req)) return res.sendStatus(429);
  const played = gameKey(b.id, b.key, b.game);
  const ids = Array.isArray(b.seats) ? b.seats.slice(0, 12).map(x => typeof x === "string" && own(db.players, x) && (x === pid || isSeated(x, played)) ? x : null) : [];
  const winners = Array.isArray(b.winners) ? b.winners.filter(i => Number.isInteger(i) && i >= 0 && i < ids.length) : [];
  const key = text(b.id, 40) + ":" + text(b.key, 20), game = text(b.game, 24);
  if (!game || game === league.ALL) return res.sendStatus(400);
  if (!ids.includes(pid) || db.results.some(r => r.key === key)) return res.sendStatus(409);
  // Only registered players are rated, and each once (a seat played by nobody registered drops out).
  const seats = ids.map((id, i) => ({ id, won: winners.includes(i) })).filter((s, i) => s.id && ids.indexOf(s.id) === i);
  if (seats.length < 2) return res.sendStatus(204);
  for (const s of seats) seated.get(s.id)?.delete(played);
  const at = Date.now(), wins = seats.flatMap((s, i) => s.won ? [i] : []);
  // A tournament match: whoever of its two players won it, or a draw.
  let m = b.match && typeof b.match === "object" && own(db.tournaments, b.match.t), match = m && m.matches.find(x => x.id === b.match.m);
  if (!(match && league.matchGame(m, match) === game && match.players.every(id => seats.some(s => s.id === id)) && match.players.includes(pid))) m = match = null;
  league.recordGame(db.players, { game, at, ids: seats.map(s => s.id), winners: wins, t: m ? m.code : undefined });
  db.results = [...db.results, { key, game, at, ids: seats.map(s => s.id), winners: wins }].slice(-MAX_RESULTS);
  if (match) {
    const won = match.players.filter(id => seats.find(s => s.id === id).won);
    db.tournaments[m.code] = league.reportMatch(m, match.id, won.length === 1 ? won[0] : "draw") || m;
  }
  save();
  res.sendStatus(204);
});

app.get(`${BASE}/tournaments`, (req, res) => {
  forget();
  res.json(Object.values(db.tournaments).sort((a, b) => b.created - a.created).slice(0, 100).map(summary));
});
app.get(`${BASE}/tournaments/:code`, (req, res) => {
  const t = own(db.tournaments, req.params.code.toUpperCase());
  t ? res.json(t) : res.sendStatus(404);
});
app.post(`${BASE}/tournaments`, ready, (req, res) => {
  const b = req.body || {}, pid = who(b);
  if (!pid) return res.sendStatus(403);
  forget();
  if (Object.keys(db.tournaments).length >= MAX_TOURNAMENTS) return res.sendStatus(503);
  let code;
  do code = "T" + newCode(4); while (db.tournaments[code]);
  const t = league.newTournament({ code, name: text(b.name, 32).trim() || "Tournament", game: text(b.game, 24), games: gameList(b.games), format: text(b.format, 16),
    owner: { id: pid, name: db.players[pid].name }, at: Date.now() });
  if (!t) return res.sendStatus(400);
  db.tournaments[code] = t;
  save();
  res.json(t);
});
const gameList = games => Array.isArray(games) ? games.slice(0, 64).map(g => text(g, 24)) : undefined;
// What a player can do to a tournament: each gives the tournament as it is after, or null if not allowed.
const TOURNAMENT_ACTIONS = {
  join: (t, pid) => league.joinTournament(t, { id: pid, name: db.players[pid].name }),
  leave: (t, pid) => league.leaveTournament(t, pid),
  start: (t, pid) => t.owner === pid ? league.startTournament(t, crypto.randomInt(2 ** 31)) : null,
  cancel: (t, pid) => t.owner === pid && t.phase !== "done" ? "gone" : null,
  games: (t, pid, b) => league.setGames(t, pid, gameList(b.games)),
  room: (t, pid, b) => /^[A-Z0-9]{5}$/.test(String(b.room)) ? league.setMatchRoom(t, String(b.match), pid, b.room) : null,
};
app.post(`${BASE}/tournaments/:code`, ready, (req, res) => {
  const b = req.body || {}, pid = who(b), t = own(db.tournaments, req.params.code.toUpperCase()), act = own(TOURNAMENT_ACTIONS, b.do);
  if (!pid) return res.sendStatus(403);
  if (!t || !act) return res.sendStatus(404);
  const next = act(t, pid, b);
  if (!next) return res.sendStatus(409);
  if (next === "gone") delete db.tournaments[t.code]; else db.tournaments[t.code] = next;
  save();
  next === "gone" ? res.sendStatus(204) : res.json(next);
});
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = n => Array.from(crypto.randomBytes(n), b => CODE_CHARS[b % CODE_CHARS.length]).join("");
// Deployed beside this file; in the repository it's the hub's own copy.
import(`${__dirname}/league.mjs`).catch(() => import(`${__dirname}/../src/league.js`))
  .then(m => { league = m; Object.values(db.players).forEach(league.upgradePlayer); }, e => console.error("league: " + e.message));

// Players' notes. If anything here can't start, the rest of the server carries on without it.
// Deployed, the rules and the ids there are lie beside this file; in the repository they're the hub's own.
const loadFeedback = async () => {
  try { return { rules: await import(`${__dirname}/feedback-rules.mjs`), known: JSON.parse(fs.readFileSync(`${__dirname}/known.json`, "utf8")) }; } catch {}
  const [rules, { known }] = await Promise.all([import(`${__dirname}/../src/feedback-rules.js`), import(`${__dirname}/known.mjs`)]);
  return { rules, known };
};
let feedback = null;
try {
  feedback = require("./feedback.cjs").feedback(app, `${BASE}/feedback`, { file: process.env.FEEDBACK || path.join(path.dirname(DATA), "feedback.jsonl"),
    origins: (process.env.ORIGINS || "https://ajccosta.github.io").split(" "), load: loadFeedback });
} catch (e) { console.error("feedback: off: " + e.message); }
// The approved ones. OWNER is the owner's sign-in, "google:<their id there>", set on the server alone
// (relay/deploy-matchmaker.sh --owner); without it nobody is the owner.
try {
  if (feedback) require("./shown.cjs").shown(app, `${BASE}/shown`, { file: process.env.SHOWN || path.join(path.dirname(DATA), "shown.json"),
    origins: (process.env.ORIGINS || "https://ajccosta.github.io").split(" "), load: loadFeedback, notes: feedback.notes,
    owner: process.env.OWNER, hub: { who, playerOf: account => own(db.accounts, account) } });
} catch (e) { console.error("shown: off: " + e.message); }

// Friends and accounts' extras. Like the notes, whatever fails here leaves the rest running.
const loadFriends = async () => {
  const known = async () => { try { return JSON.parse(fs.readFileSync(`${__dirname}/known.json`, "utf8")); } catch { return (await import(`${__dirname}/known.mjs`)).known; } };
  const rules = await import(`${__dirname}/friends-rules.mjs`).catch(() => import(`${__dirname}/../src/friends-rules.js`));
  return { rules, ...await known() };
};
// Everything there is on a player in this file, for them alone.
const dataOf = id => ({ id, ...db.players[id], signedInWith: Object.keys(db.accounts).filter(a => db.accounts[a] === id), browsers: secretsOf(id).length,
  tournaments: Object.values(db.tournaments).filter(t => t.players.some(p => p.id === id)).map(t => ({ code: t.code, name: t.name, game: t.game, owner: t.owner === id })) });
let friends = null;
try {
  friends = require("./friends.cjs").friends(app, `${BASE}/friends`, { file: process.env.FRIENDS || path.join(path.dirname(DATA), "friends.json"),
    origins: (process.env.ORIGINS || "https://ajccosta.github.io").split(" "), load: loadFriends,
    hub: {
      who, dataOf, nameOf: id => (own(db.players, id) || {}).name,
      hosting: (id, token) => { const c = peers.get(id), code = id.slice(ID_PREFIX.length).toUpperCase();
        return c && c.getToken() === token && id.startsWith(ID_PREFIX) && /^[A-Z0-9]{5}$/.test(code) ? code : null; },
      peerIsOn: id => peers.has(id), listed: id => rooms.has(id),
      signOutOthers: (id, secret) => { db.secrets[id] = [hash(secret)]; save(); },
      erase: id => { league.forgetPlayer(db, id, newId(10)); return saveNow().catch(e => { save(); throw e; }); },
      signedIn: () => new Set(Object.values(db.accounts)),
    } });
} catch (e) { console.error("friends: off: " + e.message); }

app.use((err, req, res, next) => res.sendStatus(err.status || 400));

// Two kinds of socket share the server (PeerJS's and pipes), so each is handed its upgrades by path.
let peerSockets = null;
const createWebSocketServer = () => (peerSockets = new WebSocketServer({ noServer: true }));
const peerServer = ExpressPeerServer(server, { path: "/", proxied: true, concurrent_limit: 5000, alive_timeout: ALIVE_TIMEOUT, createWebSocketServer });
// A peer that sends something that isn't PeerJS's (bad JSON, a broken frame) is an "error" event here,
// which ends the process when nobody listens. It says nothing worth keeping, and anyone can cause it.
peerServer.on("error", () => {});
peerServer.on("connection", client => peers.set(client.getId(), client));
// A peer that reconnects gets a new client before the old socket's goodbye arrives: keep the new one.
peerServer.on("disconnect", client => {
  const id = client.getId();
  if (peers.get(id) === client) { peers.delete(id); rooms.delete(id); }
});
app.use(BASE, peerServer);

// Pipes. A host keeps one socket here while its room is open; a player's socket to that host is
// forwarded both ways. Both prove who they are with their PeerJS id and token, as for lobbies.
//   host:   BASE/pipe?id=<host peer id>&token=<its token>
//   player: BASE/pipe?to=<host peer id>&id=<player peer id>&token=<its token>
// The player gets "open" once the host knows about it, then the host's messages as they were sent.
// The host gets {o: id} when a player arrives, {f: id, d: text} for each of its messages and
// {c: id} when it goes; it sends {t: id, d: text} to a player and {x: id} to close one.
const PIPE = `${BASE}/pipe`;
const pipes = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
const hosts = new Map();   // host peer id -> {ws, players: Map(player peer id -> ws)}
const say = (ws, m) => ws.send(typeof m === "string" ? m : JSON.stringify(m));
pipes.on("connection", (ws, req) => {
  ws.on("error", () => {});
  const q = new URL(req.url, "http://x").searchParams, id = q.get("id") || "", to = q.get("to");
  const owner = peers.get(id);
  if (!owner || owner.getToken() !== q.get("token")) return ws.close(4403, "unknown peer");
  if (!to) {
    const h = { ws, players: new Map() }, old = hosts.get(id);
    hosts.set(id, h);
    if (old) old.ws.close(4409, "replaced");
    ws.on("message", raw => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      const p = m && h.players.get(m.x || m.t);
      if (!p) return;
      if (m.x) p.close(1000, "closed by host");
      else if (typeof m.d === "string") say(p, m.d);
    });
    ws.on("close", () => {
      if (hosts.get(id) === h) hosts.delete(id);
      for (const p of h.players.values()) p.close(4410, "host gone");
    });
    return;
  }
  const h = hosts.get(to);
  if (!h) return ws.close(4404, "no such host");
  const old = h.players.get(id);
  h.players.set(id, ws);
  if (old) old.close(4409, "replaced");
  say(h.ws, { o: id });
  say(ws, "open");
  ws.on("message", raw => say(h.ws, { f: id, d: String(raw) }));
  ws.on("close", () => { if (h.players.get(id) === ws) { h.players.delete(id); say(h.ws, { c: id }); } });
});
// Proxies and phone networks drop sockets that stay quiet.
setInterval(() => { for (const ws of pipes.clients) ws.ping(); }, 25e3).unref();

server.on("upgrade", (req, socket, head) => {
  const path = req.url.split("?")[0];
  const wss = path === PIPE ? pipes : path.startsWith(`${BASE}/peerjs`) ? peerSockets : null;
  if (!wss) return socket.destroy();
  wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws, req));
});

setInterval(prune, TTL).unref();
server.listen(PORT, () => console.log(`matchmaker on :${PORT}${BASE}`));
