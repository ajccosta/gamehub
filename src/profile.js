// This browser's player on the matchmaking server (relay/matchmaker-server.cjs): an id, and the secret
// that lets it act as that player, kept in IndexedDB. Ratings, results and tournaments hang off it.
// Where the server has no players (an older one), there's no player and none of that shows.
import { serverURL, peerToken } from "./net.js";
import { idbGet, idbSet } from "./idb.js";
import { state } from "./state.js";

const KEY = "player";
let me = null;   // {id, secret}
export const myPid = () => me ? me.id : undefined;
export const auth = () => me ? { pid: me.id, secret: me.secret } : null;

// A call to the server: GET without a body, POST with one. Throws on anything but success.
export async function api(route, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(serverURL(route), body ? { method: "POST", body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw Object.assign(new Error(`server said ${r.status}`), { status: r.status });
    return r.status === 204 ? null : r.json();
  } finally { clearTimeout(t); }
}

export async function loadPlayer() { me = await idbGet(KEY, null); }
// Registers this browser's player the first time, and tells the server its name when it changes.
export async function signIn(name) {
  try { me = await api("/players", { ...(me && { id: me.id, secret: me.secret }), name }); idbSet(KEY, me); } catch {}
  return me;
}

// The host tells the server how a game ended, once, when its room has two or more registered players.
// The server rates them, and moves a tournament on when the room is playing one of its matches.
export function reportResult(room, res) {
  const p = state.peer, token = p && peerToken(p), a = auth();
  if (!p || !p.open || !token || !a || room.seats.filter(s => s.pid).length < 2) return;
  api("/results", { id: p.id, token, ...a, key: String(room.startedAt), game: room.gameId, seats: room.seats.map(s => s.pid || null),
    winners: res.winners, ...(room.match && { match: room.match }) }).catch(() => {});
}
