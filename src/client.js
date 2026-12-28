// Client side: join a host's room over PeerJS (global `Peer`), send actions and chat, and leave.
// The link to the host itself comes from link.js, which falls back to a pipe when WebRTC can't connect.
// On the host's own device the same calls go straight to host.js.
//
// A client only gives up on a room when the host says so ("bye", "kicked") or the player leaves.
// Anything else (a closed or silent connection, a lost signalling socket, a reload) reconnects on
// its own with backoff, and the join code is kept in sessionStorage so a reloaded tab rejoins.
import { state } from "./state.js";
import { deaf } from "./hear.js";
import { $, TOKEN, deviceId, peerId } from "./utils.js";
import { hostAct, hostLive, chatFrom, closeRoom, backToLobby, takeRoom, renameSeat, setRole, hostVoice } from "./host.js";
import { dial } from "./link.js";
import { myPid } from "./profile.js";
import { healPeer, peerHealthy, stopHealing, keepAwake, peerOptions, PING_EVERY, STALE_AFTER } from "./net.js";
import { myName, homeError, show, receive, setLost, render, liveIn, hostNow } from "./ui.js";
import { HostClock, PING_BURST } from "./clock.js";
import { LiveOutbox } from "./live.js";
import { openFast, sendFast, tryFast } from "./fast.js";
import { fileAnswered, giveAgain, dropFiles } from "./giving.js";
import { recordLive, stopRecording } from "./recording/recorder.js";
import { t, msg as say } from "./i18n.js";
import { gameById } from "./games/index.js";
import { tidyMessage } from "./tidy.js";
import { isTouch } from "./facing.js";
import { loadGame, loaded } from "./games/load.js";
import { needGame, dropWait } from "./loading.js";
import { inTurn } from "./held.js";
import { padHeard, padLink } from "./controllers.js";

const JOIN_KEY = "gh-join";
const OPEN_TIMEOUT = 20000;  // phones on mobile data can take a while to find a route
const TAKE_WITHIN = 3000;    // a room handed to us is taken by then or not at all: the host waits 5 s (host.js)
const FIRST_JOIN_TRIES = 3; // "no such room" this many times before a fresh join gives up

// `link`: a link to the host that's already open (nearby/box.js), instead of finding them through the server.
export function joinGame(code, link) {
  code = (code || "").toUpperCase().trim();
  if (!/^[A-Z0-9]{5}$/.test(code)) { homeError(say("Room codes are 5 letters or digits.")); return; }
  if (!link && typeof Peer === "undefined") { homeError(say("Online play is unavailable: PeerJS didn't load. Check your connection.")); return; }
  homeError("");
  dropWait("room");
  state.role = "client";
  state.clock = new HostClock();
  state.joinCode = code;
  state.retries = 0;
  try { sessionStorage.setItem(JOIN_KEY, code); } catch {}
  $("join").disabled = true;
  $("join").textContent = t("Joining…");
  keepAwake(true);
  if (link) talk(link); else openPeer();
}
// Linked to the host without the server. A peer still opens beside it when there's internet, for voice chat and
// for coming back through the server if the link is lost.
const linkedNearby = () => !!state.hostConn && !!state.hostConn.nearby && state.hostConn.open;

// Rejoin the room this tab was in before a reload.
export function resumeClient() {
  let code = null;
  try { code = sessionStorage.getItem(JOIN_KEY); } catch {}
  if (!code) return false;
  joinGame(code);
  return !!state.role;
}

function openPeer() {
  if (state.peer) state.peer.destroy();
  const peer = state.peer = new Peer(peerOptions());
  peer.on("open", () => { if (peer === state.peer) { peerHealthy(); if (!linkedNearby()) connectToHost(); } });
  peer.on("error", e => {
    if (peer !== state.peer || state.role !== "client") return;
    if (e.type === "peer-unavailable") linkLost("no-room");
    else if (e.type === "browser-incompatible") fail(say("This browser can't make peer-to-peer connections."));
    // Never got onto the matchmaking server: say so, as some networks block it.
    else { healPeer(openPeer); linkLost(peer.open ? undefined : "no-server"); }
  });
  peer.on("disconnected", () => { if (peer === state.peer) healPeer(openPeer); });
  peer.on("close", () => { if (peer === state.peer) healPeer(openPeer); });
}
export const rebuildClientPeer = openPeer;

// On a phone, the tab behind another one: the player's seat goes to the one they're looking at (host.js reseat). On a
// computer two tabs can be two players.
const behind = () => !!document.hidden && isTouch();
export function tellBehind() { if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "behind", on: behind() }); }

function connectToHost() {
  clearTimeout(state.retryTimer);
  if (state.hostConn) { const old = state.hostConn; state.hostConn = null; old.close(); }
  talk(dial(state.peer, peerId(state.joinCode)));
}
// Makes `conn` the link to the host, and says hello once it's open.
function talk(conn) {
  state.hostConn = conn;
  const opening = setTimeout(() => { if (conn === state.hostConn && !conn.open) linkLost(); }, OPEN_TIMEOUT);
  const opened = () => {
    clearTimeout(opening);
    if (conn !== state.hostConn) return;
    state.lastHeard = Date.now();
    deaf(state.room && state.room.game);  // what happened while away isn't news
    conn.send({ t: "hello", name: myName(), token: TOKEN, device: deviceId(), pid: myPid(), fast: true, shared: true, behind: behind(), pads: true });
    padLink(true);
    state.clock.relink();
    giveAgain();
    for (const ms of PING_BURST) setTimeout(() => { if (conn === state.hostConn && conn.open) ping(conn); }, ms);
  };
  if (conn.open) opened(); else conn.on("open", opened);
  const pong = msg => { if (Number.isFinite(msg.at) && Number.isFinite(msg.now)) state.clock.round(msg.at, msg.now, Date.now()); };
  const live = msg => liveIn(msg.seat, msg.data, msg.at);
  const heard = msg => tidyMessage(msg, state.room && gameById(state.room.gameId).view);
  // A room and what happens in it wait for its game's code (held.js). They're cleaned when their turn comes, as how
  // depends on the game.
  const gameOf = msg => gameById(msg.room && msg.room.gameId);
  const inRoom = inTurn({
    needs: msg => msg.t === "room" && !loaded(gameOf(msg)),
    wait: msg => needGame(gameOf(msg).id, "room", () => !!state.room),
    gone() { if (conn === state.hostConn && state.role === "client") leave(); },
    handle(raw) {
      const msg = conn === state.hostConn && heard(raw);
      if (!msg) return;
      if (msg.t === "live") live(msg);
      else { state.retries = 0; state.nextHost = null; setLost(null); receive(msg.room, msg.mine, msg.now); }
    },
  });
  const ofRoom = raw => !!raw && (raw.t === "room" || raw.t === "live");
  conn.on("data", raw => {
    if (conn !== state.hostConn) return;
    if (ofRoom(raw)) { state.lastHeard = Date.now(); inRoom(raw); return; }
    const msg = heard(raw);
    if (!msg) return;
    state.lastHeard = Date.now();
    if (msg.t === "pong") {
      pong(msg);
      if (msg.fast) openFast(conn, m => {
        if (conn !== state.hostConn) return;
        if (m && m.t === "live") inRoom(m); else if (!heard(m)) return; else if (m.t === "pong") pong(m); else if (m.t === "pad") padHeard(m.m);
      });
    }
    else if (msg.t === "pad") padHeard(msg.m);
    else if (msg.t === "file") fileAnswered(msg);
    else if (msg.t === "handover" && msg.room) {
      // We're the new host: say so, then take the room once that's on its way.
      const take = () => {
        conn.send({ t: "took" });
        state.hostConn = null;
        dropWait("room");
        clearTimeout(state.retryTimer);
        try { sessionStorage.removeItem(JOIN_KEY); } catch {}
        setTimeout(() => takeRoom(msg.room), 300);
      };
      const { id } = gameOf(msg), by = Date.now() + TAKE_WITHIN;
      if (loaded(gameOf(msg))) take();
      else loadGame(id).then(() => { if (conn === state.hostConn && Date.now() < by) take(); }, () => {});
    }
    else if (msg.t === "handover") { state.nextHost = String(msg.to || "Someone").slice(0, 16); state.retries = 0; }
    else if (msg.t === "kicked") leave(say("The host removed you from the room."));
    else if (msg.t === "bye") leave(say("The host closed the room."));
  });
  conn.on("close", () => { if (conn === state.hostConn) linkLost(); });
  conn.on("error", () => { if (conn === state.hostConn) linkLost(); });
}

export const NO_SERVER = say("Couldn't reach the matchmaking server. Check your connection, or try mobile data or another Wi-Fi.");

// Lost the host: retry with backoff. Before we've ever been in the room, "no such room" is final
// after a few tries (the code is wrong, or the host left while we were away).
function linkLost(why) {
  padLink(false);
  if (state.role !== "client" || linkedNearby()) return;
  if (why === "no-room" && !state.room && state.retries >= FIRST_JOIN_TRIES - 1) {
    fail(say("No room found with code {code}. Check the code, or ask the host if their room is still open.", { code: state.joinCode }));
    return;
  }
  if (why === "no-server" && !state.room && state.retries >= FIRST_JOIN_TRIES - 1) { fail(NO_SERVER); return; }
  if (!state.room && state.retries >= 5) { fail(say("Couldn't reach the room. Check your connection and try again.")); return; }
  if (state.room) setLost(state.nextHost ? takingOver(state.nextHost) : why === "no-room" ? say("The host is offline. Waiting for them to come back…") : say("Lost connection to the host. Reconnecting…"));
  clearTimeout(state.retryTimer);
  const wait = Math.min(10000, 800 * 2 ** state.retries++);
  state.retryTimer = setTimeout(retry, wait);
}

const takingOver = name => say("{name} is taking over as host. Reconnecting…", { name });

// After handing the room to `nextHost`, this tab stays in it as an ordinary player.
export function becomeClient(nextHost) {
  state.role = "client";
  state.clock = new HostClock();
  state.joinCode = state.room.code;
  state.retries = 0;
  state.nextHost = nextHost;
  state.mine = [];
  try { sessionStorage.setItem(JOIN_KEY, state.joinCode); } catch {}
  setLost(takingOver(nextHost));
  render();
  openPeer();
}

export function retry() {
  if (state.role !== "client") return;
  clearTimeout(state.retryTimer);
  const p = state.peer;
  if (p && p.open && !p.disconnected) connectToHost();
  else if (!p || p.destroyed) openPeer();
  else { try { p.reconnect(); } catch { openPeer(); } }
}
export function retryNow() { state.retries = 0; retry(); }

// Called on a timer: ping the host, and treat a silent link as lost.
export function clientHeartbeat() {
  const c = state.hostConn;
  if (!c || !c.open) return;
  if (Date.now() - state.lastHeard > STALE_AFTER) { state.hostConn = null; c.close(); linkLost(); return; }
  ping(c);
}
// Keeps the link alive, and times it for the host's clock (clock.js), on both lanes.
function ping(c) {
  const msg = { t: "ping", at: Date.now() };
  try { c.send(msg); tryFast(c, msg); } catch {}
}
// When the tab comes back, check straight away instead of waiting for the next ping to time out.
export function clientWake() {
  if (state.role !== "client") return;
  const c = state.hostConn;
  if (!c || !c.open || Date.now() - state.lastHeard > PING_EVERY * 2) retryNow();
}

// Leaving takes the peer down and its links with it; nearby ones are on their own. What was just said to them
// goes out first.
export function dropNearby(...conns) {
  for (const c of conns) if (c && c.nearby) setTimeout(() => c.close(), 150);
}

function fail(msg) {
  leave();
  homeError(msg);
}

export function leave(msg) {
  dropWait("room");
  if (state.role === "client" && state.hostConn && state.hostConn.open) try { state.hostConn.send({ t: "leave" }); } catch {}
  if (state.role === "host") closeRoom();
  try { sessionStorage.removeItem(JOIN_KEY); } catch {}
  clearTimeout(state.retryTimer);
  stopHealing();
  keepAwake(false);
  const p = state.peer;
  setTimeout(() => p && p.destroy(), 150);
  dropNearby(state.hostConn, ...state.conns.values());
  state.peer = state.hostConn = null;
  state.conns.clear();
  stopRecording();
  dropFiles();
  state.role = state.room = state.nextHost = null;
  state.mine = [];
  state.retries = 0;
  $("join").disabled = false;
  $("join").textContent = t("Join");
  $("result").hidden = true;
  setLost(null);
  $("hdr-code").textContent = "";
  document.body.classList.remove("in-game");
  show("home");
  homeError(msg || "");
}

// The seat acting is one of this device's seats (pass-and-play can hold several); the host checks it.
export function sendAction(seat, action) {
  if (state.role === "host") hostAct(seat, action);
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "act", action, seat });
}

// `latest`: only the newest matters, so it may go on the fast lane (live.js).
export function sendLive(seat, data, latest) {
  const now = hostNow();
  if (state.role !== "host") recordLive(seat, data, now, now);   // (the host hears its own in liveIn)
  (latest ? newest : inOrder).send(seat, data, now, latest);
}
const inOrder = new LiveOutbox((seat, data, when) => shipLive(seat, data, when, false));
const newest = new LiveOutbox((seat, data, when) => shipLive(seat, data, when, true));
function shipLive(seat, data, at, latest) {
  const c = state.hostConn;
  if (state.role === "host") hostLive(seat, data, null, at);
  else if (c && c.open) try { (latest ? sendFast : (c, m) => c.send(m))(c, { t: "live", seat, data, at }); } catch {}
}

export function sendName(seat, name) {
  if (state.role === "host") renameSeat(seat, name);
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "name", seat, name });
}

// Shown at once here; the host's next word on the room is what counts.
export function sendRole(seat, role) {
  if (state.role === "host") setRole(seat, role);
  else if (state.hostConn && state.hostConn.open && state.room.seats[seat]) { state.room.seats[seat].role = role; state.hostConn.send({ t: "role", seat, role }); }
}

export function sendChat(text) {
  if (state.role === "host") chatFrom("host", myName(), text);
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "chat", text });
}

export function sendLobby() {
  if (state.role === "host") backToLobby();
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "lobby" });
}
// Joins or leaves voice chat ({peer, mic}, or null to leave).
export function sendVoice(v) {
  if (state.role === "host") hostVoice("host", v);
  else if (state.hostConn && state.hostConn.open) state.hostConn.send({ t: "voice", on: !!v, ...v });
}
