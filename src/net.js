// Connection upkeep shared by host and client: keeping the PeerJS peer registered with the signalling
// server, heartbeats, and checking everything again when the tab comes back to the foreground.
//
// Two different things can drop:
// - the signalling socket (peer "disconnected"). Open data connections keep working without it, but
//   nobody new can connect, so we reconnect the socket, or rebuild the peer if PeerJS gave up on it.
// - a data connection (closed, or silent). The client notices through heartbeats and reconnects with
//   backoff; the host marks the seat offline and keeps it for the player to come back to.
import { state } from "./state.js";
import { inRoom } from "./app.js";
import { STUN, TURN, TURN_URL, MATCHMAKER } from "./ice.js";

export const PING_EVERY = 3000;   // client -> host
export const STALE_AFTER = 12000; // no message for this long means the link is dead

// `?net=pipe` or `?net=relay` in the page's address forces that way through (link.js), for testing.
export const NET = typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("net") || "";

// An address on the matchmaking server; `socket` for a WebSocket one.
export function serverURL(route, socket) {
  const { secure, host, port, path } = MATCHMAKER;
  return `${socket ? (secure ? "wss" : "ws") : (secure ? "https" : "http")}://${host}:${port}${path}${route}`;
}
// A page served from this computer or the local network is someone trying out a copy of the hub, not a
// player. Such a page doesn't register new players on the public server (profile.js), or every fresh test
// browser would leave one there; `?players=live` in its address lets it.
const LOCAL = /^(localhost|.+\.(localhost|local|test)|127\.[\d.]+|0\.0\.0\.0|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+|\[::1\])$/;
export function mayRegister(page = globalThis.location, server = MATCHMAKER.host) {
  return !page || !LOCAL.test(page.hostname) || LOCAL.test(server) || new URLSearchParams(page.search).get("players") === "live";
}
// The secret PeerJS shares with the server for this peer: proves to it that we hold the peer's id.
export const peerToken = p => (p.options || p._options || {}).token;

// Options for every `new Peer(...)`. main.js awaits loadIce() once before opening any peer.
let iceServers = [...STUN, ...TURN];
export async function loadIce() {
  if (!TURN_URL) return;
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
    const extra = await (await fetch(TURN_URL, { signal: ctl.signal })).json();
    clearTimeout(t);
    if (Array.isArray(extra)) iceServers = [...STUN, ...TURN, ...extra];
  } catch { /* fall back to STUN and static TURN */ }
}
export const peerOptions = () => ({ ...MATCHMAKER, config: { iceServers, ...(NET === "relay" && { iceTransportPolicy: "relay" }) } });

let healTimer = null, healTries = 0;

// Get the peer back onto the signalling server. `rebuild` makes a fresh peer when the old one is gone.
export function healPeer(rebuild) {
  if (healTimer || !state.role) return;
  const wait = Math.min(15000, 500 * 2 ** healTries++);
  healTimer = setTimeout(() => {
    healTimer = null;
    const p = state.peer;
    if (!state.role) return;
    if (!p || p.destroyed) rebuild();
    else if (p.disconnected) { try { p.reconnect(); } catch { rebuild(); } }
  }, wait);
}
export function peerHealthy() { healTries = 0; }
export function stopHealing() { clearTimeout(healTimer); healTimer = null; healTries = 0; }
export function peerNeedsHealing() { const p = state.peer; return !!state.role && (!p || p.destroyed || p.disconnected); }

// While in a room, keep the screen on: phones that go to sleep drop their connections. The app also stays
// connected off the screen.
let wakeLock = null;
export async function keepAwake(on) {
  inRoom(on);
  try {
    if (on && !wakeLock && "wakeLock" in navigator && document.visibilityState === "visible") {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
