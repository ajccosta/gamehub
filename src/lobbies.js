// Open rooms: the list on the home screen, kept by the matchmaking server (relay/matchmaker-server.cjs).
// A host lists its room there while it's public; a private room is only found by its code. Whether this
// device's rooms are public is remembered in IndexedDB.
import { MATCHMAKER } from "./ice.js";
import { idbGet, idbSet } from "./idb.js";
import { state } from "./state.js";
import { gameById } from "./games/index.js";

const { secure, host, port, path } = MATCHMAKER;
const URL_ = `${secure ? "https" : "http"}://${host}:${port}${path}/lobbies`;
// The listing lasts while this peer is connected to the server; refreshing is only a safety net (the
// server forgets one after 15 minutes), so it doesn't matter when a background tab's timers slow down.
const REFRESH = 60000;
const PUBLIC_KEY = "public-rooms";

let isPublic = true;
export const loadPublic = async () => { isPublic = await idbGet(PUBLIC_KEY, true) !== false; };
export const roomsPublic = () => isPublic;
export function setPublic(on) { isPublic = on; idbSet(PUBLIC_KEY, on); advertise(); }

// What the list shows about a room, or null when it shouldn't be listed.
function listing() {
  const room = state.room;
  if (!isPublic || state.role !== "host" || !room || state.handover) return null;
  const game = gameById(room.gameId), hostSeat = room.seats.find(s => s.ctrl === "host");
  return { code: room.code, game: game.id, host: hostSeat ? hostSeat.name : "", players: room.seats.filter(s => !s.left).length,
    max: game.maxPlayers, phase: room.phase };
}

let sent = null, sentAt = 0;   // last listing the server has (JSON), and when
function post(room) {
  const p = state.peer, token = p && (p.options || p._options || {}).token;
  if (!p || !p.open || !token) return false;
  fetch(URL_, { method: "POST", body: JSON.stringify({ id: p.id, token, room }), keepalive: true }).catch(() => { sent = null; });
  return true;
}

// The host calls this on every room change and on its heartbeat; it only talks to the server when
// the listing changed or is due a refresh.
export function advertise() {
  const now = Date.now(), want = listing(), json = JSON.stringify(want);
  if (json === sent && (!want || now - sentAt < REFRESH)) return;
  if (!want && sent === null) { sent = json; return; }      // never listed: nothing to take down
  if (post(want)) { sent = json; sentAt = now; }
}
// The host's peer (re)registered with the server, which forgot any listing it had: send it again.
export function relist() { sent = null; advertise(); }
// Leaving or handing the room over: take it off the list now (the server would also drop it once
// this peer disconnects).
export function unlist() {
  if (sent && sent !== "null") post(null);
  sent = null;
}

export async function fetchRooms() {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const list = await (await fetch(URL_, { signal: ctl.signal, cache: "no-store" })).json();
    return Array.isArray(list) ? list : [];
  } finally { clearTimeout(t); }
}
