// The hub's matchmaking server, run on the VM by relay/deploy-matchmaker.sh. Its jobs:
// - a PeerJS server, where players' browsers meet to link up (the room code is the host's peer id);
// - the list of open rooms on the home screen. A host whose room is public lists it here while it's
//   open; a private room is never listed and is only found by its code;
// - pipes, the last way through for players whose devices can't link up at all, not even through
//   the TURN relay (networks that let only web traffic out). See "Pipes" below;
// - reports from joining players on how they got through, or why they couldn't, logged to the
//   journal for relay/deploy-matchmaker.sh --reports.
//
//   GET  BASE/lobbies   -> [{code, game, host, players, max, phase}]
//   POST BASE/lobbies   {id, token, room}  lists or refreshes that host's room; room: null unlists it
//   POST BASE/report    {ok, via, ms, ...}  a flat object of short values; no addresses or names
//   WS   BASE/pipe      see "Pipes"
//
// Only the peer that holds a room's id, connected here right now with its own PeerJS token, can list
// it, and a listing lasts exactly as long as that peer stays connected. Browsers slow the timers of
// background tabs to about one a minute, so a host's refreshes can't be what keeps it listed: TTL only
// catches a page that stopped updating its listing without leaving.
const http = require("node:http");
const express = require("express");
const { WebSocketServer } = require("ws");
const { ExpressPeerServer } = require("peer");

const PORT = Number(process.env.PORT) || 9000;
const BASE = process.env.BASE || "/gh";
const ID_PREFIX = "gamehub-v1-";        // peerId() in src/utils.js
const TTL = 15 * 60e3;                  // hosts refresh every minute
// PeerJS clients ping every 5 s, but a background tab may only manage one a minute: allow three.
const ALIVE_TIMEOUT = 180e3;
const MAX_ROOMS = 1000;
const REPORTS_PER_MINUTE = 20;          // per address

const app = express();
app.set("trust proxy", "loopback");
const server = http.createServer(app);
const peers = new Map();   // peer id -> its connected PeerJS client
const rooms = new Map();   // host peer id -> {room, at}

const text = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, n);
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
app.use([`${BASE}/lobbies`, `${BASE}/report`], (req, res, next) => {
  res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
}, express.json({ limit: "2kb", type: () => true }));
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
let sent = new Map();   // address -> reports this minute
setInterval(() => { sent = new Map(); }, 60e3).unref();
app.post(`${BASE}/report`, (req, res) => {
  const n = (sent.get(req.ip) || 0) + 1;
  sent.set(req.ip, n);
  if (n <= REPORTS_PER_MINUTE) console.log("report " + JSON.stringify(flat(req.body)));
  res.sendStatus(204);
});
app.use((err, req, res, next) => res.sendStatus(err.status || 400));

// Two kinds of socket share the server (PeerJS's and pipes), so each is handed its upgrades by path.
let peerSockets = null;
const createWebSocketServer = () => (peerSockets = new WebSocketServer({ noServer: true }));
const peerServer = ExpressPeerServer(server, { path: "/", proxied: true, concurrent_limit: 5000, alive_timeout: ALIVE_TIMEOUT, createWebSocketServer });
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
