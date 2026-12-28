// This browser's player on the matchmaking server (relay/matchmaker-server.cjs): an id, and the secret
// that lets it act as that player, kept in IndexedDB. Ratings, results and tournaments hang off it.
// Where the server has no players (an older one), there's no player and none of that shows.
import { serverURL, peerToken, mayRegister } from "./net.js";
import { idbGet, idbSet } from "./idb.js";
import { state } from "./state.js";
import { SIGN_INS } from "./accounts.js";
import { rand, store, TOKEN } from "./utils.js";
import { openOutside, signInMark } from "./app.js";

const KEY = "player";
let me = null;   // {id, secret, via?}: via is the account it's signed in with, if any
export const myPid = () => me ? me.id : undefined;
export const signedInWith = () => me && me.via ? SIGN_INS[me.via] : null;
export const auth = () => me ? { pid: me.id, secret: me.secret } : null;

// A call to the server: GET without a body, POST with one. Throws on anything but success.
export async function api(route, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(serverURL(route), body ? { method: "POST", body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw Object.assign(new Error(`server said ${r.status}`), { status: r.status, why: ((await r.json().catch(() => null)) || {}).why });
    return r.status === 204 ? null : r.json();
  } finally { clearTimeout(t); }
}

export async function loadPlayer() { me = await idbGet(KEY, null); }
// Registers this browser's player the first time, and tells the server its name when it changes.
// A test page keeps a player it already has but doesn't register a new one (net.js, mayRegister).
// Asking again while the first time is still on its way waits for that one, so nobody gets two players.
let starting = null;
export function signIn(name) {
  if (me) return register(name);
  return starting ||= register(name).finally(() => { starting = null; });
}
async function register(name) {
  if (!me && !mayRegister()) {
    console.info("Test page: not registering a player on the live server. Add ?players=live to the address to do it.");
    return null;
  }
  try {
    const r = await api("/players", { ...(me && { id: me.id, secret: me.secret }), name });
    me = me && me.id === r.id ? { ...me, ...r } : r;   // a new player isn't signed in to anything
    idbSet(KEY, me);
  } catch {}
  return me;
}

// Signing in with an account (src/accounts.js), only ever on the player's tap. The provider's page
// opens in a pop-up, or in this page if pop-ups are blocked; either way it comes back to signin.html,
// which leaves the answer in localStorage for finishSignIn. state and nonce tie that answer to this
// request: the server checks the nonce is the one inside the provider's signed token. The Android app
// signs in through the phone's browser and gets the answer back in a link (src/app.js, answerSignIn).
const PENDING = "gh-signin", RESULT = "gh-signin-result";
export function startSignIn(via) {
  const a = SIGN_INS[via], pending = { via, state: signInMark + rand(12), nonce: rand(12), popup: true };
  const url = a.auth + "?" + new URLSearchParams({ client_id: a.clientId, redirect_uri: new URL("signin.html", location.href).href,
    response_type: "id_token", scope: "openid", state: pending.state, nonce: pending.nonce, prompt: "select_account" });
  store.set(PENDING, JSON.stringify(pending));
  store.set(RESULT, "");
  if (openOutside(url)) return;
  if (!window.open(url, "gh-signin", "popup,width=480,height=640")) {
    store.set(PENDING, JSON.stringify({ ...pending, popup: false }));
    location.assign(url);
  }
}
// Finishes a sign-in signin.html has answered -> {ok, name: the player's name on the server}, or null
// when there's none waiting or the player backed out.
export async function finishSignIn(name) {
  let pending = null, got = null;
  try { pending = JSON.parse(store.get(PENDING)); got = JSON.parse(store.get(RESULT)); } catch {}
  if (!pending || !got) return null;
  store.set(PENDING, ""); store.set(RESULT, "");
  if (!got.token || got.state !== pending.state) return got.error === "access_denied" ? null : { ok: false };
  try {
    const r = await api("/players/signin", { via: pending.via, token: got.token, nonce: pending.nonce, ...(me && { id: me.id, secret: me.secret }), name });
    me = { id: r.id, secret: r.secret, via: pending.via };
    idbSet(KEY, me);
    return { ok: true, name: r.name };
  } catch { return { ok: false }; }
}
// The answer {token, state, error}, when it comes in a link rather than from signin.html.
export const answerSignIn = got => store.set(RESULT, JSON.stringify(got));
// Calls back when signin.html answers a pop-up (localStorage tells other tabs of the same site).
export function onSignInAnswer(fn) { addEventListener("storage", e => { if (e.key === RESULT && e.newValue) fn(); }); }
// This browser stops being that player and gets a new, unrated one; the account keeps the old one.
export async function signOut(name) {
  const a = auth();
  if (a) await api("/players/signout", a).catch(() => {});
  me = null;
  await idbSet(KEY, null);
  return signIn(name);
}

// The host tells the server how a game ended, once, when its room has two or more registered players.
// The server rates them, and moves a tournament on when the room is playing one of its matches.
export function reportResult(room, res) {
  const p = state.peer, token = p && peerToken(p), a = auth();
  if (!p || !p.open || !token || !a || room.seats.filter(s => s.pid).length < 2) return;
  api("/results", { id: p.id, token, ...a, key: String(room.startedAt), game: room.gameId, seats: room.seats.map(s => s.pid || null),
    winners: res.winners, ...(room.match && { match: room.match }) }).catch(() => {});
}
// Each player's own device tells the server which game they are sitting in, since a result counts only for
// those who said so (the host too, who may hand the room on before the end). Called on every change of the
// room: it speaks once a game, again now and then (the server keeps it in memory only), and after a while if
// it couldn't. mine: the seats on this device.
const SAY_AGAIN = 10 * 60e3, TRY_AGAIN = 15e3;
let said = { game: "", next: 0 };
export async function saySeated(room, mine, now = Date.now()) {
  const a = auth();
  if (!a || !room || room.phase !== "game" || !room.startedAt) return;
  // Also when they play from here on the host's screen (controllers.js).
  if (!room.seats.some((s, i) => s.pid === a.pid && (mine.includes(i) || s.ctrl === TOKEN)) || room.seats.filter(s => s.pid).length < 2) return;
  const game = `${room.code} ${room.startedAt} ${a.pid}`;
  if (said.game === game && now < said.next) return;
  const mark = said = { game, next: now + TRY_AGAIN };
  try { await api("/seats", { ...a, room: room.code, game: room.gameId, key: String(room.startedAt) }); }
  catch (e) {   // refused, or an older server: asking again won't help. Otherwise, in a while, even if the room is quiet
    if (!(e.status >= 400 && e.status < 429)) { setTimeout(() => saySeated(state.room, state.mine), TRY_AGAIN + 50); return; }
  }
  mark.next = now + SAY_AGAIN;
}
