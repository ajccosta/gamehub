// Host side: the host's tab owns the authoritative room and acts as the server for everyone else.
// PeerJS is loaded by a classic <script> tag in index.html and used here as the global `Peer`.
// Nothing here knows any game's rules: it asks the game module (games/index.js) for everything.
import { gameById } from "./games/index.js";
import { readSettings } from "./settings.js";
import { state } from "./state.js";
import { newCode, peerId, colorFor } from "./utils.js";
import { myName, homeError, setNetNote, render, receive } from "./ui.js";

const CHAT_KEEP = 60;

export function hostMine(token) {
  return state.room.seats.map((s, i) => [s, i]).filter(([s]) => token ? s.ctrl === token : !state.conns.has(s.ctrl) && (s.ctrl === "host" || s.ctrl.startsWith("local-"))).map(([, i]) => i);
}
export function recolor() { state.room.seats.forEach((s, i) => s.color = colorFor(i)); }
export function broadcast() {
  for (const [token, c] of state.conns) if (c.open) c.send({ t: "room", room: state.room, mine: hostMine(token) });
  receive(state.room, hostMine(null));
}

export function createGame(gameId) {
  state.role = "host";
  homeError("");
  const game = gameById(gameId);
  state.room = {
    phase: "lobby", code: newCode(), gameId: game.id, settings: { [game.id]: readSettings(game.settings) },
    seats: [{ name: myName(), color: colorFor(0), ctrl: "host", online: true }], game: null, chat: [],
  };
  broadcast();
  openHost();
}

function openHost() {
  if (typeof Peer === "undefined") { setNetNote("Online play is unavailable (couldn't load PeerJS). You can still play on this device."); return; }
  setNetNote("Opening the room online…");
  const peer = state.peer = new Peer(peerId(state.room.code));
  peer.on("open", () => { setNetNote("Share the code or link. Friends join from their own browser."); render(); });
  peer.on("error", e => {
    if (e.type === "unavailable-id") { state.peer.destroy(); state.room.code = newCode(); broadcast(); openHost(); }
    else if (e.type !== "peer-unavailable") setNetNote("Online connection problem (" + e.type + "). Local players still work.");
  });
  peer.on("disconnected", () => { if (!state.peer.destroyed) state.peer.reconnect(); });
  peer.on("connection", conn => {
    conn.on("data", msg => onHostData(conn, msg));
    conn.on("close", () => onHostClose(conn));
  });
}

function onHostData(conn, msg) {
  const room = state.room;
  if (!msg || typeof msg !== "object") return;
  if (msg.t === "hello") {
    const token = String(msg.token || "").slice(0, 32), name = String(msg.name || "Player").slice(0, 16);
    if (!token) return;
    const old = state.conns.get(token);
    if (old && old !== conn) old.close();
    conn.token = token;
    conn.playerName = name;
    state.conns.set(token, conn);
    const seat = room.seats.find(s => s.ctrl === token);
    if (seat) { seat.online = true; if (room.phase === "lobby") seat.name = name; }
    else if (room.phase === "lobby" && room.seats.length < gameById(room.gameId).maxPlayers) {
      room.seats.push({ name, color: "", ctrl: token, online: true }); recolor();
    }
    broadcast();
  } else if (msg.t === "act" && conn.token && room.phase === "game") {
    hostAct(room.seats.findIndex(s => s.ctrl === conn.token), msg.action);
  } else if (msg.t === "chat" && conn.token) {
    const seat = room.seats.find(s => s.ctrl === conn.token);
    addChat(seat ? seat.name : conn.playerName, seat ? seat.color : "", msg.text);
  } else if (msg.t === "leave" && conn.token) {
    dropSeat(conn.token);
    conn.close();
  }
}

function onHostClose(conn) {
  if (!conn.token || state.conns.get(conn.token) !== conn) return;
  state.conns.delete(conn.token);
  if (state.room.phase === "lobby") dropSeat(conn.token);
  else { const s = state.room.seats.find(s => s.ctrl === conn.token); if (s) s.online = false; broadcast(); }
}

export function dropSeat(ctrl) {
  const room = state.room;
  const i = room.seats.findIndex(s => s.ctrl === ctrl);
  if (i < 0) return;
  if (room.phase === "lobby") { room.seats.splice(i, 1); recolor(); broadcast(); }
  else { room.seats[i].online = false; knockOut(i); }
}

export function hostAct(seat, action) {
  const room = state.room;
  if (room.phase !== "game" || seat < 0) return;
  const next = gameById(room.gameId).act(room.game, seat, action);
  if (!next) return;
  room.game = next;
  broadcast();
}

export function knockOut(seat) {
  const room = state.room;
  room.game = gameById(room.gameId).removePlayer(room.game, seat);
  broadcast();
}

export function addChat(name, color, text) {
  text = String(text || "").trim().slice(0, 200);
  if (!text) return;
  const chat = state.room.chat;
  chat.push({ name: String(name).slice(0, 16), color, text });
  if (chat.length > CHAT_KEEP) chat.splice(0, chat.length - CHAT_KEEP);
  broadcast();
}

export function pickGame(id) {
  const room = state.room, game = gameById(id);
  room.gameId = game.id;
  room.settings[game.id] = readSettings(game.settings, room.settings[game.id]);
  broadcast();
}

export function setSetting(key, value) {
  state.room.settings[state.room.gameId][key] = value;
  broadcast();
}

export function startGame() {
  const room = state.room, game = gameById(room.gameId);
  if (room.seats.length < game.minPlayers || room.seats.length > game.maxPlayers) return;
  room.phase = "game";
  room.game = game.newGame(room.seats.map(s => ({ name: s.name, color: s.color })), room.settings[game.id]);
  broadcast();
}

export function backToLobby() {
  const room = state.room;
  room.seats = room.seats.filter(s => s.online);
  // Spectators who arrived mid-game get a seat for the next one.
  for (const [token, c] of state.conns) if (c.open && !room.seats.some(s => s.ctrl === token)) room.seats.push({ name: c.playerName, color: "", ctrl: token, online: true });
  recolor();
  room.phase = "lobby";
  room.game = null;
  broadcast();
}

export function addLocalPlayer(rawName) {
  const room = state.room;
  if (room.seats.length >= gameById(room.gameId).maxPlayers) return;
  const name = rawName.trim().slice(0, 16) || `Player ${room.seats.length + 1}`;
  room.seats.push({ name, color: "", ctrl: "local-" + (++state.localCounter), online: true });
  recolor();
  broadcast();
}

export function kick(ctrl) {
  const c = state.conns.get(ctrl);
  if (c) { c.send({ t: "kicked" }); setTimeout(() => c.close(), 100); state.conns.delete(ctrl); }
  dropSeat(ctrl);
}
