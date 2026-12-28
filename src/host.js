// Host side: the host's tab owns the authoritative room and acts as the server for everyone else.
// PeerJS is loaded by a classic <script> tag in index.html and used here as the global `Peer`.
// Nothing here knows any game's rules: it asks the game module (games/index.js) for everything.
//
// The room is saved to sessionStorage on every change, so reloading the host's tab (or the browser
// restoring a discarded tab) reopens the same room under the same code and everyone reconnects.
import { gameById, PROTOTYPES } from "./games/index.js";
import { readSettings } from "./settings.js";
import { state } from "./state.js";
import { newCode, peerId, colorFor, TOKEN } from "./utils.js";
import { dealTeams, emptyTeam } from "./teams.js";
import { listenPipe } from "./pipe.js";
import { healPeer, peerHealthy, stopHealing, STALE_AFTER, keepAwake, peerOptions } from "./net.js";
import { canPad, fitHere, playersHere } from "./hands.js";
import { isPad, padGone, padSaid, sweepPads } from "./controllers.js";
import { myName, homeError, setNetNote, setLost, render, receive, liveIn } from "./ui.js";
import { becomeClient, dropNearby, leave, NO_SERVER } from "./client.js";
import { msg as say } from "./i18n.js";
import { advertise, relist, unlist } from "./lobbies.js";
import { myPid, reportResult } from "./profile.js";
import { openFast, sendFast, tryFast } from "./fast.js";
import { driveAI } from "./ai/driver.js";
import { AI_NAMES, reviewable, brainsOf, defaultLevel } from "./ai/levels.js";
import { canEndGame } from "./stop.js";
import { seenBy, hushed, newsFor } from "./seen.js";
import { tidyMessage } from "./tidy.js";
import { fileCame, forgetFiles } from "./giving.js";
import { needGame, here } from "./loading.js";
import { rolesAt } from "./roles.js";
import { canWatch, fewestSeats, isWatched, people, watchSeats } from "./watch.js";

const CHAT_KEEP = 60;
const LOBBY_GRACE = 45000;           // an offline player keeps their lobby seat this long
const SAVE_KEY = "gh-host", SAVE_MAX_AGE = 6 * 3600e3;
const HANDOVER_WAIT = 5000;          // how long the new host has to say it took the room
const HISTORY_MAX = 5000;            // steps of a game kept for reviewing it afterwards
// Computer players (ctrl "ai-N", with `ai: {level, brain}`) are played by whichever tab is hosting.
const isAI = s => !!s.ai;
const isRemote = s => s.ctrl !== "host" && !s.ctrl.startsWith("local-") && !isAI(s);

// Whether seat s plays on this screen just now, its player's device being only a controller of it.
export const padNow = (room, s) => isRemote(s) && isPad(room, s);
export function hostMine(token) {
  const pad = s => padNow(state.room, s);
  return state.room.seats.map((s, i) => [s, i]).filter(([s]) => token ? s.ctrl === token && !pad(s) : pad(s) || !state.conns.has(s.ctrl) && !isRemote(s) && !isAI(s)).map(([, i]) => i);
}
export function recolor() { state.room.seats.forEach((s, i) => s.color = colorFor(i)); }
// The room as conn's version can read it: one from before shared.js gets a game that needs no log of hits.
function roomFor(conn, room) {
  const game = room.game && !conn.shared && gameById(room.gameId);
  return game && game.shared ? { ...room, game: game.shared.plain(room.game) } : room;
}
// The room as the device `token` may see it.
function sendRoom(c, token, now) {
  const room = roomFor(c, state.room), mine = hostMine(token), game = gameById(room.gameId);
  const msg = { t: "room", room: room.game ? { ...room, game: seenBy(game, room.game, mine) } : room, mine };
  const news = newsFor(game, c.heard, msg);
  c.heard = news.text;
  if (news.send) send(c, { ...msg, now });
}
export function broadcast() {
  const now = Date.now(), voice = state.room.voice;
  // Voice chat lists only devices that are here now (see voice.js).
  if (voice) for (const t of Object.keys(voice)) if (t !== "host" && !(state.conns.get(t) && state.conns.get(t).open)) delete voice[t];
  for (const [token, c] of state.conns) if (c.open) sendRoom(c, token, now);
  sweepPads(token => state.room.seats.some(s => s.ctrl === token && padNow(state.room, s)));
  save();
  advertise(true);
  report();
  receive(state.room, hostMine(null), now);
  driveAI();
}
// A finished game goes to the server once (profile.js), for ratings and tournaments. One that was only watched counts for nothing.
function report() {
  const room = state.room, game = room.phase === "game" && !room.reported && !isWatched(room) && room.game && gameById(room.gameId);
  const res = game && game.result(room.game);
  if (!res) return;
  room.reported = true;
  if (!PROTOTYPES.includes(game)) reportResult(room, res);
}
function send(c, msg) { try { c.send(msg); } catch { /* closing; the close handler deals with it */ } }
function sendLatest(c, msg) { try { sendFast(c, msg); } catch {} }

function save() {
  try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ room: state.room, localCounter: state.localCounter, devices: [...devices], at: Date.now() })); } catch {}
}
export function forgetHost() { try { sessionStorage.removeItem(SAVE_KEY); } catch {} }

// Reopen a room this tab was hosting before a reload, once its game's code is here. False when there's nothing to resume.
export function resumeHost() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SAVE_KEY)); } catch {}
  if (!saved || !saved.room || Date.now() - saved.at > SAVE_MAX_AGE) return false;
  const id = saved.room.gameId;
  if (here(id)) reopen(saved); else needGame(id).then(ok => { if (ok && !state.role) reopen(saved); });
  return true;
}
function reopen(saved) {
  state.role = "host";
  state.room = saved.room;
  state.localCounter = saved.localCounter || 0;
  for (const [token, device] of saved.devices || []) devices.set(token, device);
  for (const s of people(state.room)) if (isRemote(s)) { s.online = false; if (state.room.phase === "lobby") graceDrop(s.ctrl); }
  broadcast();
  openHost(true);
}

// `match`: {t, m}, a tournament match this room is for (tournaments.js). Whether the room is there: not when something
// else was picked while the game loaded.
export async function createGame(gameId, match) {
  const before = state.room;
  if (!here(gameId) && (!await needGame(gameId) || state.room !== before)) return false;
  state.role = "host";
  homeError("");
  const game = gameById(gameId);
  state.room = {
    phase: "lobby", code: newCode(), gameId: game.id, settings: { [game.id]: readSettings(game.settings) },
    seats: [{ name: myName(), color: colorFor(0), ctrl: "host", online: true, pid: myPid() }], game: null, chat: [],
    ...(match && { match }),
  };
  if (game.bigScreen) seatScreen(true);
  broadcast();
  openHost(false);
  return true;
}

// A game with "bigScreen" is shown on this device while others play on theirs: its own seat is kept aside in
// `room.screen` meanwhile, so it runs the room without playing.
function seatScreen(on) {
  const room = state.room, i = room.seats.findIndex(s => s.ctrl === "host");
  if (on && i >= 0) [room.screen] = room.seats.splice(i, 1);
  else if (!on && room.screen) { room.seats.unshift(room.screen); delete room.screen; }
  recolor();
}
export function setScreen(on) {
  if (state.room.phase !== "lobby" || isWatched(state.room) || !gameById(state.room.gameId).bigScreen) return;
  seatScreen(on);
  broadcast();
}

// `resumed`: the code is already out there, so never swap it for a new one; wait for it instead.
function openHost(resumed) {
  if (typeof Peer === "undefined") { setNetNote(say("Online play is unavailable (couldn't load PeerJS). You can still play on this device.")); return; }
  if (state.peer) state.peer.destroy();
  setNetNote(resumed ? say("Reopening the room…") : say("Opening the room online…"));
  keepAwake(true);
  const peer = state.peer = new Peer(peerId(state.room.code), peerOptions());
  const rebuild = () => openHost(true);
  peer.on("open", () => {
    if (peer !== state.peer) return;
    peerHealthy();
    if (!peer.pipe) peer.pipe = listenPipe(peer, accept);
    state.hostOpened = true;
    relist();
    setNetNote(say("Share the code or link. Friends join from their own browser."));
    render();
  });
  peer.on("error", e => {
    if (peer !== state.peer || e.type === "peer-unavailable") return;
    if (e.type === "unavailable-id" && !resumed && !state.hostOpened) { state.room.code = newCode(); broadcast(); openHost(false); return; }
    // After a reload the server may still hold our old registration for a few seconds: keep trying.
    setNetNote(e.type === "unavailable-id" ? say("Waiting for the room code to free up…")
      : state.hostOpened ? say("Reconnecting to the matchmaking server… Local players still work.")
      : say("{problem} Local players still work.", { problem: NO_SERVER }));
    healPeer(rebuild);
  });
  peer.on("disconnected", () => { if (peer === state.peer) healPeer(rebuild); });
  peer.on("close", () => { if (peer === state.peer) healPeer(rebuild); });
  peer.on("connection", accept);
}
// A player's link, over WebRTC, a pipe (pipe.js) or straight between the devices (nearby/).
export function accept(conn) {
  conn.lastSeen = Date.now();
  conn.on("data", msg => {
    if (state.role !== "host") { conn.close(); return; }   // the room closed while this was on its way
    conn.lastSeen = Date.now();
    onHostData(conn, msg);
  });
  conn.on("close", () => onHostClose(conn));
  conn.on("error", () => onHostClose(conn));
}
export const reopenHost = () => openHost(true);

// What may come over the fast lane.
const FAST = new Set(["ping", "live", "pad"]);
// `fast`: it came over the fast lane (fast.js).
function onHostData(conn, msg, fast = false) {
  const room = state.room;
  if (!tidyMessage(msg, gameById(room.gameId).view)) return;
  // `at` comes back as it was, for the guest to time the trip (clock.js).
  if (msg.t === "ping") (fast ? tryFast : send)(conn, { t: "pong", at: msg.at, now: Date.now(), fast: !!conn.fast });
  else if (msg.t === "took" && state.handover && conn.token === state.handover.token) handedOver();
  else if (state.handover && msg.t !== "hello" && msg.t !== "leave") return;  // the room is on its way to its new host
  else if (msg.t === "hello") {
    const token = String(msg.token || "").slice(0, 32), name = String(msg.name || "Player").slice(0, 16);
    const pid = typeof msg.pid === "string" ? msg.pid.slice(0, 16) : undefined;
    if (!token) return;
    const old = state.conns.get(token);
    if (old && old !== conn) old.close();
    conn.token = token;
    conn.playerName = name;
    conn.pid = pid;
    conn.shared = !!msg.shared;
    conn.behind = !!msg.behind;
    if (msg.device) devices.set(token, String(msg.device).slice(0, 32));
    conn.pads = !!msg.pads;   // it can be a controller of this screen
    if (msg.fast) openFast(conn, m => { conn.lastSeen = Date.now(); if (FAST.has(m.t)) onHostData(conn, m, true); });
    state.conns.set(token, conn);
    clearTimeout(state.dropTimers.get(token));
    state.dropTimers.delete(token);
    reseat();
    const here = people(room), seat = here.find(s => s.ctrl === token);
    if (seat && !conn.pads) delete seat.pad;
    if (seat) { seat.online = true; if (room.phase === "lobby") { seat.name = name; seat.pid = pid; } }
    else if (room.phase === "lobby" && here.length < gameById(room.gameId).maxPlayers) {
      here.push({ name, color: "", ctrl: token, online: true, pid }); recolor();
    }
    broadcast();
  } else if (msg.t === "behind" && conn.token) {
    conn.behind = !!msg.on;
    if (reseat()) broadcast();
  } else if (msg.t === "act" && conn.token && room.phase === "game") {
    const own = Number.isInteger(msg.seat) && room.seats[msg.seat] && room.seats[msg.seat].ctrl === conn.token;
    hostAct(own ? msg.seat : room.seats.findIndex(s => s.ctrl === conn.token), msg.action);
  } else if (msg.t === "live" && conn.token && room.phase === "game") {
    if (room.seats[msg.seat] && room.seats[msg.seat].ctrl === conn.token) hostLive(msg.seat, msg.data, conn, Number.isFinite(msg.at) ? msg.at : undefined);
  } else if (msg.t === "pad" && conn.token) {
    const at = () => room.seats.findIndex(s => s.ctrl === conn.token), seat = room.seats[at()];
    if (!seat || !seat.pad) return;
    if (msg.m && msg.m.bye) setPad(at(), false);
    else if (padNow(room, seat)) padSaid(conn, msg.m);
  } else if (msg.t === "file" && conn.token) {
    fileCame(conn.token, msg, answer => send(conn, answer));
  } else if (msg.t === "name" && conn.token) {
    if (room.seats[msg.seat] && room.seats[msg.seat].ctrl === conn.token) renameSeat(msg.seat, String(msg.name || ""));
  } else if (msg.t === "role" && conn.token) {
    if (room.seats[msg.seat] && room.seats[msg.seat].ctrl === conn.token) setRole(msg.seat, msg.role);
  } else if (msg.t === "chat" && conn.token) {
    chatFrom(conn.token, conn.playerName, msg.text);
  } else if (msg.t === "voice" && conn.token) {
    hostVoice(conn.token, msg.on && typeof msg.peer === "string" ? { peer: msg.peer.slice(0, 64), mic: !!msg.mic, since: Number(msg.since) || 0 } : null);
  } else if (msg.t === "lobby" && conn.token && room.phase === "game") {
    const seated = room.seats.some(s => s.ctrl === conn.token);
    if (canEndGame({ host: false, seated, over: !!gameById(room.gameId).result(room.game) })) backToLobby();
  } else if (msg.t === "leave" && conn.token) {
    state.conns.delete(conn.token);
    forgetFiles(conn.token);
    dropSeat(conn.token);
    conn.close();
  }
}

// A device joins or leaves the voice call, or turns its mic on or off (null: it's out).
export function hostVoice(token, v) {
  const room = state.room, voice = room.voice ||= {};
  if (JSON.stringify(voice[token] || null) === JSON.stringify(v)) return;
  if (v) voice[token] = v; else delete voice[token];
  broadcast();
}

// A dropped connection only marks the seat offline: the player usually comes straight back.
function onHostClose(conn) {
  padGone(conn);
  if (!conn.token || state.conns.get(conn.token) !== conn) return;
  state.conns.delete(conn.token);
  const seat = people(state.room).find(s => s.ctrl === conn.token);
  if (!seat) return;
  seat.online = false;
  reseat();
  if (state.room.phase === "lobby" && !seat.online) graceDrop(conn.token);
  broadcast();
}
// A player who comes back in another tab (the code scanned again) is somebody new by their token. Their device has a
// seat nobody holds any more, or one held by a tab behind this one: it goes on from there, instead of a second one
// beside it that the game would wait for. Whether a seat changed hands.
const devices = new Map();   // token -> the device it came from; only the host knows
function reseat() {
  const here = people(state.room);
  let moved = false;
  for (const seat of here) {
    const held = state.conns.get(seat.ctrl);
    if (seat.left || !devices.has(seat.ctrl) || (seat.online && !(held && held.behind))) continue;
    const back = [...state.conns].find(([token, c]) => c.open && !c.behind && devices.get(token) === devices.get(seat.ctrl) && !here.some(s => s.ctrl === token));
    if (!back) continue;
    clearTimeout(state.dropTimers.get(seat.ctrl));
    state.dropTimers.delete(seat.ctrl);
    seat.ctrl = back[0];
    seat.online = moved = true;
  }
  return moved;
}
function graceDrop(token) {
  clearTimeout(state.dropTimers.get(token));
  state.dropTimers.set(token, setTimeout(() => {
    state.dropTimers.delete(token);
    const seat = state.room && people(state.room).find(s => s.ctrl === token);
    if (seat && !seat.online && state.room.phase === "lobby") dropSeat(token);
  }, LOBBY_GRACE));
}

// Called on a timer: close connections that went quiet, so their seats show as offline.
export function hostHeartbeat() {
  const now = Date.now();
  for (const c of state.conns.values()) if (now - c.lastSeen > STALE_AFTER) { c.close(); onHostClose(c); }
  advertise();
  driveAI();
  const room = state.room, game = room && room.phase === "game" ? gameById(room.gameId) : null;
  if (game && game.tick) {
    const next = game.tick(room.game, now);
    if (next) { room.game = next; record(-1, null, next); broadcast(); }
  }
}

export function dropSeat(ctrl) {
  const room = state.room, watcher = (room.parked || []).findIndex(s => s.ctrl === ctrl);
  if (watcher >= 0) { room.parked.splice(watcher, 1); broadcast(); return; }
  const i = room.seats.findIndex(s => s.ctrl === ctrl);
  if (i < 0) return;
  if (room.phase === "lobby") { room.seats.splice(i, 1); recolor(); broadcast(); }
  else { room.seats[i].online = false; room.seats[i].left = true; knockOut(i); }
}

export function hostAct(seat, action) {
  const room = state.room;
  if (room.phase !== "game" || seat < 0 || state.handover) return;
  const now = Date.now(), next = gameById(room.gameId).act(room.game, seat, action, now);
  if (!next) return;
  room.game = next;
  record(seat, action, null, now);
  broadcast();
}

// Live data (ctx.live) goes to every other device as it is: it isn't part of the game, so it isn't
// kept, recorded or checked beyond its size. `when`: the host's clock when it was sent.
const LIVE_MAX = 300;
export function hostLive(seat, data, from, when) {
  if (state.room.phase !== "game" || (JSON.stringify(data) || "").length > LIVE_MAX) return;
  const pass = gameById(state.room.gameId).view.latest ? sendLatest : send;
  for (const c of state.conns.values()) if (c !== from && c.open) pass(c, { t: "live", seat, data, at: when });
  liveIn(seat, data, when);
  // Hits sent along with it (shared.js) needn't wait for their own message.
  const { shared } = gameById(state.room.gameId);
  if (shared) for (const a of shared.acts(data)) hostAct(seat, a);
}

export function knockOut(seat) {
  const room = state.room;
  room.game = gameById(room.gameId).removePlayer(room.game, seat, Date.now());
  record(seat, null, room.game);
  broadcast();
}

// Games with a computer player (an `ai` hook) keep their moves, for reviewing them afterwards: the
// start, then each move as {seat, action, at} (the game replays it with its own act), and anything
// else that changed the game (a player removed, a clock running out) as the state it led to.
function record(seat, action, after, at) {
  const h = state.room.history;
  if (!h || h.steps.length >= HISTORY_MAX) return;
  h.steps.push(action ? { seat, action, at } : { seat, state: after });
}

// Something said by the device `ctrl`; `name` is for somebody watching, who has no seat.
export function chatFrom(ctrl, name, text) {
  const room = state.room, i = room.seats.findIndex(s => s.ctrl === ctrl), seat = room.seats[i];
  if (room.phase === "game" && hushed(gameById(room.gameId), room.game, i)) return;
  addChat(seat ? seat.name : name, seat ? seat.color : "", text);
}
function addChat(name, color, text) {
  text = String(text || "").trim().slice(0, 200);
  if (!text) return;
  const chat = state.room.chat;
  // A running number, so devices can count what's new even after old messages are dropped.
  const id = ((chat.length && chat[chat.length - 1].id) || 0) + 1;
  chat.push({ id, name: String(name).slice(0, 16), color, text });
  if (chat.length > CHAT_KEEP) chat.splice(0, chat.length - CHAT_KEEP);
  broadcast();
}

// The room stays with the game it has until the new one's code is here.
export async function pickGame(id) {
  const room = state.room, game = gameById(id);
  if (!here(id) && !await needGame(id)) return;
  if (state.room !== room || state.role !== "host" || room.phase !== "lobby") return;
  room.gameId = game.id;
  room.settings[game.id] = readSettings(game.settings, room.settings[game.id]);
  if (isWatched(room)) { seatWatched(canWatch(game)); return; }
  // Only games with an `ai` hook can seat computers.
  if (!game.ai && room.seats.some(isAI)) { room.seats = room.seats.filter(s => !isAI(s)); recolor(); }
  // Another game starts with this device as its table, or gives the seat back.
  if (!!room.screen !== !!game.bigScreen) seatScreen(!!game.bigScreen);
  broadcast();
}

// "Just watch" (watch.js): the people here get up and computers take the seats, or they sit down again.
export function setWatching(on) {
  const room = state.room;
  if (room.phase === "lobby" && on !== isWatched(room) && (!on || canWatch(gameById(room.gameId)) && !room.match)) seatWatched(on);
}
function seatWatched(on) {
  const room = state.room, game = gameById(room.gameId), here = () => people(room).filter(s => !isAI(s));
  if (on) {
    seatScreen(false);  // nobody plays, so the device showing the game is a watcher like the rest
    room.parked = here();
    room.seats = [];
    fitSettings(game, room.settings[game.id]);
    while (room.seats.length < watchSeats(game)) pushAISeat(defaultLevel(game.ai).id, brainsOf(game.ai).at(-1).id);
  } else {
    room.seats = here();
    delete room.parked;
    if (game.bigScreen) seatScreen(true);
  }
  recolor();
  broadcast();
}
// A setting whose options go by the number of players may have lost its value: it takes the first one left.
function fitSettings(game, st) {
  for (const d of game.settings) {
    const opts = d.options(watchSeats(game));
    if (opts.length && !opts.some(([v]) => v === st[d.key])) st[d.key] = opts[0][0];
  }
}
export function setSpeed(id) { state.room.speed = id; broadcast(); }

export function setSetting(key, value) {
  state.room.settings[state.room.gameId][key] = value;
  broadcast();
}

// The host puts seat i on the next team, round and round. The others keep the ones shown for them.
export function changeTeam(i) {
  const room = state.room, n = teamsIn(room);
  if (room.phase !== "lobby" || !n || !room.seats[i]) return;
  dealTeams(room.seats, n).forEach((team, k) => { room.seats[k].team = k === i ? (team + 1) % n : team; });
  broadcast();
}
// How many teams the room's game makes of its players (0: none), and whether one of them has nobody.
export const teamsIn = room => { const game = gameById(room.gameId); return game.teams ? game.teams(room.seats.length) : 0; };
export const lacksTeam = room => { const n = teamsIn(room); return n > 0 && emptyTeam(dealTeams(room.seats, n), n); };

// True when a game that wants a device per player has extra players on the host's.
// Phones that show their own player's cards make up for it (hands.js).
export const sharesDevice = (room, game) => !!game.onePerDevice && room.seats.some(s => s.ctrl.startsWith("local-")) && !(game.hands && fitHere(game, playersHere(room.seats, state.mine).length));

export function startGame() {
  const room = state.room, game = gameById(room.gameId);
  if (room.seats.length < fewestSeats(room, game) || room.seats.length > game.maxPlayers || sharesDevice(room, game) || lacksTeam(room)) return;
  room.phase = "game";
  // Games that need every seat taken fill the empty ones with computers, until back in the lobby.
  if (game.fillSeats && game.ai) while (room.seats.length < game.maxPlayers) pushAISeat("hard", "heuristic", true);
  recolor();
  room.game = game.newGame(room.seats.map(s => ({ name: s.name, color: s.color, ...(s.ai && { ai: s.ai }), ...(Number.isInteger(s.team) && { team: s.team }) })), room.settings[game.id], Date.now());
  room.history = reviewable(game) ? { start: room.game, steps: [] } : null;
  room.startedAt = Date.now();
  room.reported = false;
  broadcast();
}

// Once a game is over, or the host stops it (stop.js), everyone goes back to the lobby together, in their seats. Anyone offline at that
// moment (a phone that locked) keeps their seat for the usual lobby grace period.
export function backToLobby() {
  const room = state.room;
  if (room.phase !== "game") return;
  const played = room.seats.map(s => ({ name: s.name, color: s.color }));
  room.seats = room.seats.filter(s => !s.left && !s.fill);
  reseat();
  const here = people(room), most = gameById(room.gameId).maxPlayers;
  for (const s of here) if (!s.online) graceDrop(s.ctrl);
  // Spectators who arrived mid-game get a seat for the next one, while there are any.
  for (const [token, c] of state.conns) if (c.open && (room.parked || here.length < most) && !here.some(s => s.ctrl === token)) here.push({ name: c.playerName, color: "", ctrl: token, online: true, pid: c.pid });
  recolor();
  // The game just played stays reviewable from the lobby until the next one ends.
  if (room.history) room.last = { gameId: room.gameId, seats: played, history: room.history };
  room.phase = "lobby";
  room.game = null;
  room.history = null;
  broadcast();
}

// Players can change their name while the room is in the lobby.
export function renameSeat(i, rawName) {
  const room = state.room, seat = room.seats[i], name = rawName.trim().slice(0, 16);
  if (room.phase !== "lobby" || !seat || !name || seat.name === name) return;
  seat.name = name;
  broadcast();
}

// What the device of seat i does, in a game with roles (roles.js). The host picks for anyone, others for themselves.
export function setRole(i, id) {
  const room = state.room, seat = room.seats[i];
  if (!seat || seat.role === id || !rolesAt(gameById(room.gameId), i).some(r => r.id === id)) return;
  seat.role = id;
  broadcast();
}

// Makes the device of the player in seat i a controller of this screen and nothing else, or gives them their own screen
// back. It lasts for the room; a game that can't be played so leaves them their screen meanwhile.
export const canBePad = s => canHost(s) && !!state.conns.get(s.ctrl).pads && !isWatched(state.room) && canPad(gameById(state.room.gameId));
export function setPad(i, on) {
  const seat = state.room.seats[i];
  if (!seat || !!seat.pad === on || !isRemote(seat) || on && !canBePad(seat)) return;
  if (on) seat.pad = true; else delete seat.pad;
  broadcast();
}

// Puts the seats of `ctrls` in that order, in the places those same seats have now; the others stay put.
export function orderSeats(ctrls) {
  const room = state.room, seats = ctrls.map(c => room.seats.find(s => s.ctrl === c));
  if (room.phase !== "lobby" || room.match || seats.includes(undefined)) return;
  let k = 0;
  room.seats = room.seats.map(s => seats.includes(s) ? seats[k++] : s);
  recolor();
  broadcast();
}

export function addLocalPlayer(rawName) {
  const room = state.room;
  const game = gameById(room.gameId);
  if (room.seats.length >= game.maxPlayers || !fitHere(game, playersHere(room.seats, state.mine).length + 1)) return;
  const name = rawName.trim().slice(0, 16) || `Player ${room.seats.length + 1}`;
  room.seats.push({ name, color: "", ctrl: "local-" + (++state.localCounter), online: true });
  recolor();
  broadcast();
}

// A computer player: `level` from ai/levels.js levelsOf(game.ai), `brain` the heuristic or one of the game's networks.
export function addAIPlayer(level, brain) {
  const room = state.room;
  if (room.phase !== "lobby" || room.seats.length >= gameById(room.gameId).maxPlayers || !gameById(room.gameId).ai) return;
  pushAISeat(level, brain);
  recolor();
  broadcast();
}
export function setAILevel(i, level) {
  const { phase, seats } = state.room;
  if (phase !== "lobby" || !seats[i] || !seats[i].ai) return;
  seats[i].ai.level = level;
  broadcast();
}
// `fill`: put there by startGame for a game with fillSeats, and gone again in the lobby.
function pushAISeat(level, brain, fill = false) {
  const room = state.room, taken = new Set(room.seats.map(s => s.name));
  const name = AI_NAMES.find(n => !taken.has(n)) || `Computer ${room.seats.length + 1}`;
  room.seats.push({ name, color: "", ctrl: "ai-" + (++state.localCounter), online: true, ai: { level, brain }, ...(fill ? { fill } : {}) });
}

export function kick(ctrl) {
  const c = state.conns.get(ctrl);
  if (c) { send(c, { t: "kicked" }); setTimeout(() => c.close(), 100); state.conns.delete(ctrl); }
  dropSeat(ctrl);
}

// The host leaving closes the room for everyone, so tell them rather than letting them retry.
export function closeRoom() {
  sweepPads(() => false);
  for (const c of state.conns.values()) send(c, { t: "bye" });
  for (const t of state.dropTimers.values()) clearTimeout(t);
  state.dropTimers.clear();
  state.hostOpened = false;
  unlist();
  stopHealing();
  forgetHost();
}

// Handing the room to another player. The room code is the host's peer id, so the new host can only
// register it once this tab lets go: it says it took the room first, so a lost message never leaves
// the room without a host. Everyone else is told who's taking over, and their usual reconnecting
// finds the new host under the same code. `staying`: this tab carries on as an ordinary player.
export const canHost = s => isRemote(s) && !s.left && !!state.conns.get(s.ctrl) && state.conns.get(s.ctrl).open;

export function handOver(token, staying) {
  const room = state.room, c = state.conns.get(token), seat = people(room).find(s => s.ctrl === token);
  if (state.handover || !seat || !canHost(seat)) return;
  // Leaving takes this device's players with it, as if each had left.
  if (!staying) for (const ctrl of people(room).filter(s => !isRemote(s) && !isAI(s)).map(s => s.ctrl)) dropSeat(ctrl);
  const handed = JSON.parse(JSON.stringify(room));
  delete handed.screen;  // this device watches the new host's room instead
  delete handed.voice;  // every device announces itself again to the new host
  for (const s of [...handed.seats, ...handed.parked || []]) s.ctrl = s.ctrl === token ? "host" : isRemote(s) || isAI(s) ? s.ctrl : TOKEN;
  for (const s of handed.seats) delete s.pad;   // they were controllers of this screen, not of the new host's
  send(c, { t: "handover", room: roomFor(c, handed) });
  for (const [t, o] of state.conns) if (t !== token) send(o, { t: "handover", to: seat.name });
  state.handover = { token, name: seat.name, staying, timer: setTimeout(handoverFailed, HANDOVER_WAIT) };
  unlist();
  setNetNote(say("Handing the room to {name}…", { name: seat.name }));
  render();
}

// Leaving hands the room to a random player who's connected, and closes it only when there's nobody.
export function hostLeave() {
  const heirs = people(state.room).filter(canHost);
  if (!heirs.length) leave();
  else handOver(heirs[Math.floor(Math.random() * heirs.length)].ctrl, false);
}

function letGo() {
  sweepPads(() => false);
  clearTimeout(state.handover.timer);
  for (const t of state.dropTimers.values()) clearTimeout(t);
  state.dropTimers.clear();
  dropNearby(...state.conns.values());
  state.conns.clear();
  state.hostOpened = false;
  unlist();
  stopHealing();
  forgetHost();
}
function handedOver() {
  const { name, staying } = state.handover;
  letGo();
  state.handover = null;
  if (staying) becomeClient(name);
  else leave();
}
function handoverFailed() {
  const { staying } = state.handover;
  state.handover = null;
  if (!staying) { leave(); return; }
  setNetNote(say("Couldn't hand the room over. You're still the host."));
  render();
}

// This tab was handed the room: host it under the same code. Everyone else reconnects to us.
export function takeRoom(room) {
  stopHealing();
  state.role = "host";
  state.room = room;
  state.localCounter = 0;
  state.hostOpened = true;
  state.nextHost = null;
  setLost(null);
  for (const s of people(room)) if (isRemote(s)) { s.online = false; if (room.phase === "lobby") graceDrop(s.ctrl); }
  broadcast();
  openHost(true);
}
