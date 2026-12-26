// Friends: the header button and its sheet, who's online on the home screen, and telling the server that this
// page is open so that friends see it. The rules are friends-rules.js, what the server keeps account.js.
//
// Nobody can be looked up: two people become friends when one gives the other their friend code (or link)
// and then says yes to the request. Names come from other people, so they only ever go in as text.
import { $, el, rand, store } from "./utils.js";
import { state } from "./state.js";
import { HERE_EVERY, codeIn } from "./friends-rules.js";
import { ask, askStarted, available, lacking, mine, onAccount } from "./account.js";
import { auth, myPid, signIn, signedInWith, startSignIn } from "./profile.js";
import { signInsOn } from "./accounts.js";
import { serverURL, peerToken } from "./net.js";
import { GAMES } from "./games/index.js";
import { joinGame } from "./client.js";
import { openPlayer } from "./player.js";
import { picture } from "./pictures.js";
import { onSheet, openSheet, closeSheet, sheetOpen } from "./sheets.js";
import { confirmTap, gameIcon, homeError, myName } from "./ui.js";
import { t, tr, msg, who, onLanguage } from "./i18n.js";

// ---- what the server refuses, in words
const REFUSED = {
  you: msg("That's your own friend code."),
  friend: msg("You're already friends."),
  blocked: msg("You blocked this player. Unblock them first."),
  many: msg("Your list is full. Remove someone first."),
  full: msg("Their list is full, so they can't get your request."),
  none: msg("That request is no longer there."),
  signedout: msg("This device was signed out, so nothing was done. It has a new player now."),
};
const PROBLEM = {
  404: msg("No player has that friend code."),
  429: msg("Too many tries. Wait a little and try again."),
  507: msg("The server is full, so it can't keep new friends right now."),
};
export const problem = e => REFUSED[e.why] || PROBLEM[e.status] || msg("Couldn't reach the server. Try again?");

let note = "", found = null, open = null, drawn = "";   // found: {code, name, pic}; open: whose "⋯" is open
function say(line) { note = line; $("friends-note").textContent = tr(line); $("friends-note").hidden = !line; }
// Does one thing at a time, and says when it couldn't.
let doing = false;
async function act(fn, done = "") {
  if (doing) return;
  doing = true;
  try { await fn(); say(done); } catch (e) { say(problem(e)); } finally { doing = false; render(true); }
}

// ---- the pieces
const button = (text, fn, cls = "ghost small") => { const b = el("button", cls, text); b.type = "button"; b.onclick = () => fn(b); return b; };
const gameOf = f => GAMES.find(g => g.id === f.game);
function statusText(f) {
  if (f.is === "offline") return t("Offline");
  if (f.is === "playing") { const g = gameOf(f); return g ? t("Playing {game}", { game: g.name }) : t("In a game"); }
  return f.room ? t("Has a room open") : t("Online");
}
function row(p, info, buttons, more) {
  const li = el("li", "person" + (p.is === "offline" ? " off" : "")), what = el("span", "or-what"), acts = el("span", "person-do");
  li.innerHTML = picture(p.pic);
  what.append(el("span", "or-game", who(p.name)));
  if (info) what.append(el("span", "or-info" + (p.is && p.is !== "offline" ? " on" : ""), info));
  acts.append(...buttons);
  li.append(what, acts);
  if (more) { const m = el("span", "person-do person-more"); m.append(...more); li.append(m); }
  return li;
}
const list = (title, rows) => { const ul = el("ul", "open-rooms fr-rows"); ul.append(...rows); return rows.length ? [el("h3", null, title), ul] : []; };
// Into the room a friend has open: to play, or to watch a game already going.
const goTo = f => f.room && !state.role ? [button(f.is === "playing" ? t("Watch") : t("Join"), () => { closeSheet(); joinGame(f.room); })] : [];
const rank = { playing: 0, online: 0, offline: 1 };
const byStatus = list => [...list].sort((a, b) => rank[a.is] - rank[b.is] || a.name.localeCompare(b.name));

function friendRow(f) {
  const more = button("⋯", () => { open = open === f.id ? null : f.id; render(true); });
  more.setAttribute("aria-label", t("More about {name}", { name: who(f.name) }));
  more.setAttribute("aria-expanded", open === f.id);
  return row(f, statusText(f), [...goTo(f), more], open === f.id && [
    button(t("Ratings and games"), () => openPlayer(f.id, f.name)),
    button(t("Remove"), b => confirmTap(b, t("Tap again to remove"), () => act(() => ask("remove", { who: f.id })))),
    button(t("Block"), b => confirmTap(b, t("Tap again to block"), () => act(() => ask("block", { who: f.id })))),
  ]);
}
const askRow = p => row(p, t("Wants to be friends"), [
  button(t("Accept"), () => act(() => ask("accept", { who: p.id })), "small"),
  button(t("Decline"), () => act(() => ask("decline", { who: p.id }))),
  button(t("Block"), b => confirmTap(b, t("Tap again to block"), () => act(() => ask("block", { who: p.id })))),
]);

// Once someone has a friend, signing in is what keeps them: said until it's done or waved away.
const LATER = "gh-signin-later";
function suggestion(me) {
  const ways = signInsOn();
  if (!me.friends.length || signedInWith() || !ways.length || store.get(LATER)) return [];
  const box = el("div", "fr-hint"), acts = el("div", "person-do");
  acts.append(...ways.map(([via, a]) => button(t("Sign in with {name}", { name: a.name }), () => startSignIn(via), "small")),
    button(t("Not now"), () => { store.set(LATER, "1"); render(true); }));
  box.append(el("p", "note", t("Your friends are kept for this device only. Sign in to have them on your other devices, and to keep them if this one is lost.")), acts);
  return [box];
}

const linkOf = code => location.href.split("#")[0].split("?")[0] + "#friend=" + code;
const spaced = code => code.replace(/^(.{5})/, "$1-");
async function copy(b, text) {
  const was = b.textContent;
  try { await navigator.clipboard.writeText(text); b.textContent = t("Link copied"); } catch { b.textContent = text; }
  setTimeout(() => { b.textContent = was; }, 2500);
}
function check(text, on, fn) {
  const l = el("label", "check"), i = el("input");
  i.type = "checkbox"; i.checked = on; i.onchange = () => fn(i.checked);
  l.append(i, el("span", null, text));
  return l;
}
function myPart(me) {
  const acts = el("div", "person-do");
  acts.append(button(t("Copy friend link"), b => copy(b, linkOf(me.code))),
    button(t("New code"), b => confirmTap(b, t("The old one stops working. Tap again"), () => act(() => ask("code")))));
  return [el("h3", null, t("Your friend code")), el("span", "fr-code", spaced(me.code)), acts,
    el("p", "note", t("Whoever has it can ask to be your friend and see your name and picture. Only friends you accept see when you're online.")),
    ...list(t("Waiting for an answer"), me.asked.map(p => row(p, "", [button(t("Cancel"), () => act(() => ask("cancel", { who: p.id })))]))),
    ...list(t("Blocked"), me.blocked.map(p => row(p, "", [button(t("Unblock"), () => act(() => ask("unblock", { who: p.id })))]))),
    el("h3", null, t("What friends see")),
    check(t("Appear offline"), me.hidden, on => act(async () => { if (on) goodbye(); await ask("set", { hidden: on }); })),
    check(t("Friends can join my private rooms"), me.open, on => act(() => ask("set", { open: on }))),
  ];
}
function foundPart() {
  if (!found) return [];
  const f = found;
  return [row(f, "", [
    button(t("Send request"), () => act(async () => { await askStarted("add", { code: f.code }); found = null; $("friend-code").value = ""; }, msg("Request sent.")), "small"),
    button(t("Cancel"), () => { found = null; render(true); }),
  ])];
}

// ---- drawing: only when something changed, so that a tap never lands on a button that just moved
export function render(force = false) {
  const me = mine(), on = available() || (!lacking() && sheetOpen("friends"));
  $("friends-btn").hidden = !available();
  const seen = JSON.stringify([me, on, state.role, myPid(), !!signedInWith()]);
  if (!force && seen === drawn) return;
  drawn = seen;
  const asks = me ? me.asks.length : 0;
  $("friends-count").textContent = asks || "";
  $("friends-btn").title = asks ? t("Friends, {n} {n|request|requests} waiting", { n: asks }) : t("Friends");
  $("friends-btn").setAttribute("aria-label", $("friends-btn").title);
  const here = me ? byStatus(me.friends).filter(f => f.is !== "offline") : [];
  $("friends-now").hidden = !here.length;
  $("friends-online").replaceChildren(...here.map(f => {
    const li = row(f, statusText(f), goTo(f)), g = gameOf(f);
    if (g) li.lastChild.before(gameIcon(g));
    return li;
  }));
  if (!sheetOpen("friends")) return;
  $("friend-found").replaceChildren(...foundPart());
  if (!me) { $("friends-list").replaceChildren(el("p", "note", note ? "" : t("Loading…"))); return $("friends-mine").replaceChildren(); }
  $("friends-list").replaceChildren(
    ...list(t("Friend requests"), me.asks.map(askRow)),
    ...(me.friends.length ? list(t("Your friends"), byStatus(me.friends).map(friendRow)) : [el("p", "note", t("No friends here yet. Send someone your friend link, or type in their code."))]),
    ...suggestion(me));
  $("friends-mine").replaceChildren(...myPart(me));
}
onAccount(() => render());
onLanguage(() => { render(true); say(note); });
onSheet("friends", {
  async open() {
    say(""); render(true);
    try { await (mine() ? ask("look") : askStarted()); } catch (e) { say(problem(e)); }
    render(true); checkIn();
  },
  close() { found = null; open = null; },
});

// ---- adding someone by their code or link: first who it is, then asking them
async function find(typed) {
  const code = codeIn(typed);
  found = null;
  if (!code) { say(msg("That doesn't look like a friend code.")); return render(true); }
  await act(async () => { found = { code, ...await askStarted("peek", { code }) }; });
}
$("friend-form").addEventListener("submit", e => { e.preventDefault(); find($("friend-code").value); });

// A friend's link (…/#friend=CODE) shows who it is; asking them is still a tap away.
export function openFriendLink() {
  if (!/^#friend=/i.test(location.hash)) return false;
  const typed = location.hash;
  history.replaceState(history.state, "", location.href.split("#")[0]);
  showLink(typed);
  return true;
}
async function showLink(typed) {
  if (!auth()) await signIn(myName());   // a first visit: the link opened before this browser had its player
  if (!auth() || lacking()) return homeError(msg("Friends don't work right now. Try the link again later."));
  openSheet("friends");
  $("friend-code").value = codeIn(typed);
  find(typed);
}

// ---- telling the server this page is here, and hearing how friends are
const tab = rand(8).slice(0, 8), LOOKING = 15e3;
let said = "", at = 0, away = false;
function whatsUp() {
  const room = state.room, game = room && room.phase === "game" && GAMES.find(g => g.id === room.gameId);
  const playing = room && room.phase === "game" && state.mine.length && !(game && game.result(room.game)) ? { playing: game ? game.id : "" } : {};
  const p = state.role === "host" && state.peer, token = p && p.open && peerToken(p);
  return { tab, ...playing, ...(token && { peer: p.id, token }) };
}
// Only once there's an account to say it for; before that, one look at whether there is. A page nobody is
// looking at says nothing, unless it's in a room.
export function checkIn() {
  if (lacking() || !auth() || away || (available() && !mine())) return;
  if (document.visibilityState !== "visible" && !state.role) return;
  const me = mine(), here = me && !me.hidden ? whatsUp() : null, now = JSON.stringify([myPid(), here]);
  if (now === said && Date.now() - at < (sheetOpen("friends") ? LOOKING : HERE_EVERY)) return;
  said = now; at = Date.now();
  ask(here ? "here" : "look", here || {}).catch(e => { if (e.status === 404 && here) ask("look").catch(() => {}); });
}
function goodbye() {
  const a = auth();
  if (a && mine() && !mine().hidden) navigator.sendBeacon(serverURL("/friends"), JSON.stringify({ ...a, do: "bye", tab }));
  said = "";
}
setInterval(checkIn, 5000);
document.addEventListener("visibilitychange", checkIn);
addEventListener("pagehide", () => { goodbye(); away = true; });
addEventListener("pageshow", () => { away = false; checkIn(); });
