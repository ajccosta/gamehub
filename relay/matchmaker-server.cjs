// The hub's matchmaking server, run on the VM by relay/deploy-matchmaker.sh. Two jobs:
// - a PeerJS server, where players' browsers meet to link up (the room code is the host's peer id);
// - the list of open rooms on the home screen. A host whose room is public lists it here while it's
//   open; a private room is never listed and is only found by its code.
//
//   GET  BASE/lobbies   -> [{code, game, host, players, max, phase}]
//   POST BASE/lobbies   {id, token, room}  lists or refreshes that host's room; room: null unlists it
//
// Only the peer that holds a room's id, connected here right now with its own PeerJS token, can list
// it, and a listing lasts exactly as long as that peer stays connected. Browsers slow the timers of
// background tabs to about one a minute, so a host's refreshes can't be what keeps it listed: TTL only
// catches a page that stopped updating its listing without leaving.
const http = require("node:http");
const express = require("express");
const { ExpressPeerServer } = require("peer");

const PORT = Number(process.env.PORT) || 9000;
const BASE = process.env.BASE || "/gh";
const ID_PREFIX = "gamehub-v1-";        // peerId() in src/utils.js
const TTL = 15 * 60e3;                  // hosts refresh every minute
// PeerJS clients ping every 5 s, but a background tab may only manage one a minute: allow three.
const ALIVE_TIMEOUT = 180e3;
const MAX_ROOMS = 1000;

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
app.use(`${BASE}/lobbies`, (req, res, next) => {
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
app.use((err, req, res, next) => res.sendStatus(err.status || 400));

const peerServer = ExpressPeerServer(server, { path: "/", proxied: true, concurrent_limit: 5000, alive_timeout: ALIVE_TIMEOUT });
peerServer.on("connection", client => peers.set(client.getId(), client));
// A peer that reconnects gets a new client before the old socket's goodbye arrives: keep the new one.
peerServer.on("disconnect", client => {
  const id = client.getId();
  if (peers.get(id) === client) { peers.delete(id); rooms.delete(id); }
});
app.use(BASE, peerServer);

setInterval(prune, TTL).unref();
server.listen(PORT, () => console.log(`matchmaker on :${PORT}${BASE}`));
