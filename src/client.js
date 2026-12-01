// Client side: join a host's room over PeerJS (global `Peer`), send actions and chat, and leave.
// On the host's own device the same calls go straight to host.js.
import { state } from "./state.js";
import { $, TOKEN, peerId } from "./utils.js";
import { hostAct, addChat } from "./host.js";
import { myName, homeError, show, receive } from "./ui.js";

export function joinGame(code) {
  code = (code || "").toUpperCase().trim();
  if (!/^[A-Z0-9]{5}$/.test(code)) { homeError("Room codes are 5 letters or digits."); return; }
  if (typeof Peer === "undefined") { homeError("Online play is unavailable: PeerJS didn't load. Check your connection."); return; }
  homeError("");
  state.role = "client";
  state.joinCode = code;
  $("join").disabled = true;
  $("join").textContent = "Joining…";
  if (state.peer) state.peer.destroy();
  const peer = state.peer = new Peer();
  peer.on("open", () => connectToHost());
  peer.on("error", e => {
    if (e.type === "peer-unavailable") clientFail(`No room found with code ${code}. Check the code, or ask the host if their room is still open.`);
    else clientFail("Couldn't connect (" + e.type + "). Try again.");
  });
  peer.on("disconnected", () => { if (!state.peer.destroyed) state.peer.reconnect(); });
}

export function connectToHost() {
  const hostConn = state.hostConn = state.peer.connect(peerId(state.joinCode), { reliable: true });
  hostConn.on("open", () => { state.hostConn.send({ t: "hello", name: myName(), token: TOKEN }); $("lost").hidden = true; });
  hostConn.on("data", msg => {
    if (msg && msg.t === "room") receive(msg.room, msg.mine);
    if (msg && msg.t === "kicked") { leave(); homeError("The host removed you from the room."); }
  });
  hostConn.on("close", () => { if (state.role === "client" && state.room) { $("lost").hidden = false; if (state.room.phase === "lobby") leave("The host closed the room."); } });
}

function clientFail(msg) {
  if (state.room) { $("lost").hidden = false; return; }
  leave();
  homeError(msg);
}

export function reconnect() {
  if (state.peer && !state.peer.destroyed && state.peer.open) connectToHost();
  else { const r = state.room; state.room = null; joinGame(state.joinCode); state.room = r; }
}

export function leave(msg) {
  if (state.role === "client" && state.hostConn && state.hostConn.open) state.hostConn.send({ t: "leave" });
  const p = state.peer;
  setTimeout(() => p && p.destroy(), 150);
  state.peer = state.hostConn = null;
  state.conns.clear();
  state.role = state.room = null;
  state.mine = [];
  $("join").disabled = false;
  $("join").textContent = "Join";
  $("result").hidden = true;
  $("lost").hidden = true;
  $("hdr-code").textContent = "";
  show("home");
  homeError(msg || "");
}

// The seat acting is whichever of this device's seats has the turn (pass-and-play can hold several).
export function sendAction(seat, action) {
  if (state.role === "host") hostAct(seat, action);
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "act", action });
}

export function sendChat(text) {
  if (state.role === "host") { const s = state.room.seats.find(s => s.ctrl === "host"); addChat(s ? s.name : myName(), s ? s.color : "", text); }
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "chat", text });
}
