// Entry point: restore the saved name / invite code (or the room this tab was in before a reload),
// wire up the static buttons, and run the timers that keep connections alive.
import { state } from "./state.js";
import { $, store } from "./utils.js";
import { accept, createGame, startGame, addLocalPlayer, addAIPlayer, setScreen, resumeHost, reopenHost, hostHeartbeat, setWatching, setSpeed } from "./host.js";
import { joinGame, resumeClient, retryNow, clientHeartbeat, clientWake, tellBehind, rebuildClientPeer, leave, sendChat, sendLobby } from "./client.js";
import { healPeer, peerNeedsHealing, keepAwake, loadIce, PING_EVERY } from "./net.js";
import { isFullscreen, toggleFullscreen } from "./screen.js";
import { waitingFor } from "./loading.js";
import { loadRest, sparing } from "./games/load.js";
import { renderHome, pickHome, homeError, onRoom, renderClocks, confirmTap, askHostLeave, render, markChatRead, toggleFacing, watchRooms, myName, stageOption } from "./ui.js";
import { loadPublic, setPublic } from "./lobbies.js";
import { loadPlayer, signIn, onSignInAnswer, answerSignIn, saySeated } from "./profile.js";
import { renderAccount, finishAccount } from "./account-box.js";
import { countGame } from "./account-sync.js";
import { openFriendLink, checkIn } from "./friends.js";
import "./tournaments.js";
import "./feedback.js";
import "./tries-box.js";
import { lookIfOwner } from "./tries-owner.js";
import { onSheet, openSheet, closeSheet, sheetOpen } from "./sheets.js";
import { startApp, offerApp } from "./app.js";
import { applyPrefs, renderPrefs } from "./prefs.js";
import { openReview } from "./review.js";
import { openPlayer } from "./recording/player.js";
import { lastRecording } from "./recording/recorder.js";
import "./recording/list.js";
import { decodeGame, codeInHash } from "./share.js";
import { brainsOf, defaultLevel } from "./ai/levels.js";
import { gameById } from "./games/index.js";
import { people } from "./watch.js";
import { invitationIn, readInvitation, keepInvitation, withoutInvitation, waiting } from "./invite.js";
import { roomIn, readRoom, inviteLink } from "./room-code.js";
import { scan, showCode } from "./qr/box.js";
import { hostNearby, joinBySound, joinNearby, soundIcon } from "./nearby/box.js";
import { ready, watch } from "./private/device.js";
import { PRIVATE } from "./private/games.js";
import { startPads } from "./pad/start.js";
import { keepOffline } from "./offline.js";
import { t, msg } from "./i18n.js";

// The buttons first, before anything is waited for. A tap made even earlier is kept by early.js and done at the end
// of this file, once the player's language, choices and room are back.
$("create").addEventListener("click", () => createGame(state.pickedGame));
// A room with one computer opponent already seated, playing the game's newest network if it has one.
$("vs-ai").addEventListener("click", async () => {
  const id = state.pickedGame;
  if (!await createGame(id)) return;
  const brains = brainsOf(gameById(id).ai);
  addAIPlayer(defaultLevel(gameById(id).ai).id, brains[brains.length - 1].id);
});
$("watch-ai").addEventListener("click", async () => { if (await createGame(state.pickedGame)) setWatching(true); });
$("watch-on").addEventListener("change", e => setWatching(e.target.checked));
$("watch-speed").addEventListener("change", e => setSpeed(e.target.value));
$("join").addEventListener("click", () => joinGame($("join-code").value));
$("join-code").addEventListener("keydown", e => { if (e.key === "Enter") joinGame($("join-code").value); });
// A room's QR code, read with the camera (src/qr).
$("scan").addEventListener("click", async () => {
  const room = await scan({ title: t("Scan a room's code"), hint: msg("Point the camera at the QR code in your friend's lobby."),
    wrong: msg("That isn't the code of a GameHub room. Look for the one in your friend's lobby."), read: readRoom });
  if (!room) return;
  $("join-code").value = room.code;
  if (!room.ticket) { joinGame(room.code); return; }
  const link = await joinNearby(room.ticket);
  if (link) joinGame(room.code, link);
});
$("listen").prepend(soundIcon());
$("listen").addEventListener("click", async () => {
  const got = await joinBySound();
  if (!got) return;
  $("join-code").value = got.code;
  joinGame(got.code, got.link);
});
$("nearby").addEventListener("click", () => hostNearby(state.room.code, accept));
$("lobby-qr").addEventListener("click", () => showCode({ title: state.room.code, text: inviteLink(state.room.code),
  hint: msg("Friends scan this with Scan on GameHub's home screen, or with their phone's camera.") }));
$("add-local").addEventListener("click", () => {
  const name = $("local-name").value;
  $("local-name").value = "";
  addLocalPlayer(name);
});
$("add-ai").addEventListener("click", () => addAIPlayer($("ai-level").value, $("ai-brain").value));
$("review-game").addEventListener("click", () => {
  const room = state.room;
  openReview({ gameId: room.gameId, seats: room.seats.map(s => ({ name: s.name, color: s.color })), history: room.history });
});
$("review-last").addEventListener("click", () => openReview(state.room.last));
for (const [id, save] of [["watch-game", false], ["save-game", true], ["watch-last", false]])
  $(id).addEventListener("click", async () => openPlayer({ card: await lastRecording() }, { save }));
$("local-name").addEventListener("keydown", e => { if (e.key === "Enter") $("add-local").click(); });
$("start").addEventListener("click", startGame);
$("public-on").addEventListener("change", e => setPublic(e.target.checked));
$("screen-on").addEventListener("change", e => setScreen(e.target.checked));
$("again").addEventListener("click", sendLobby);
$("close-result").addEventListener("click", () => { state.resultDismissed = true; render(); });
$("reconnect").addEventListener("click", () => state.role === "host" ? reopenHost() : retryNow());
for (const id of ["fullscreen", "exit-stage"]) $(id).addEventListener("click", () => toggleFullscreen(stageOption()));
$("facing-on").addEventListener("change", e => toggleFacing(e.target.checked));
$("facing-toggle").addEventListener("click", () => toggleFacing());
// Leaving asks first when others would notice, and always when given a prompt (`ask`), for controls that are
// easy to hit. `btn` is what shows the question.
function askLeave(btn, ask) {
  if (state.role !== "host" || !state.room || people(state.room).length < (state.room.screen ? 1 : 2)) {
    if (ask) confirmTap(btn, ask, leave); else leave();
    return;
  }
  askHostLeave(btn);
}
for (const id of ["leave-lobby", "leave-game"]) $(id).addEventListener("click", () => askLeave($(id)));
// The icon and name in the header: back to the home page, leaving the room you're in.
$("home-link").addEventListener("click", () => {
  closeSheet();
  if ($("home").hidden) askLeave($("home-ask"), t("Leave? Tap again")); else scrollTo({ top: 0, behavior: "smooth" });
});
$("copy-link").addEventListener("click", async () => {
  const url = inviteLink(state.room.code);
  try { await navigator.clipboard.writeText(url); $("copy-link").textContent = t("Link copied"); }
  catch { $("copy-link").textContent = url; }
  setTimeout(() => $("copy-link").textContent = t("Copy invite link"), 2500);
});
$("chat-form").addEventListener("submit", e => {
  e.preventDefault();
  sendChat($("chat-input").value);
  $("chat-input").value = "";
});
// On a phone, don't pop the keyboard over the messages you opened chat to read.
onSheet("chat", { open() { markChatRead(); if (matchMedia("(pointer: fine)").matches) $("chat-input").focus(); } });
onSheet("prefs", { open: renderPrefs });
onSheet("account", { open: renderAccount });
$("chat-toast").addEventListener("click", () => openSheet("chat"));
addEventListener("beforeunload", e => { if (state.role === "host" && state.room && people(state.room).some(s => s.ctrl !== "host" && !s.ctrl.startsWith("local-") && !s.ai)) e.preventDefault(); });

await applyPrefs();

// A name typed while the page was still loading counts too.
if ($("name").value.trim()) store.set("gh-name", $("name").value.trim().slice(0, 16));
else $("name").value = store.get("gh-name") || "";
// Remembered in this browser as it's typed, so it's there next visit even if you never joined.
$("name").addEventListener("input", () => store.set("gh-name", $("name").value.trim().slice(0, 16)));
$("name").addEventListener("change", () => signIn(myName()));
// An invite link (…/#CODE) fills in the room's code, and joinInvited goes into the room. A game's own invitation
// (invite.js) picks the game and waits until it's open on this device.
function openInvite() {
  const sent = invitationIn(location.href), invitation = readInvitation(sent, PRIVATE);
  if (invitation) {
    keepInvitation(invitation);
    history.replaceState(history.state, "", withoutInvitation(location.href, invitation));
    pickHome(invitation.game.id);
    return sent;
  }
  const code = roomIn(location.hash.slice(1));
  if (!code) return null;
  $("join-code").value = code;
  return code;
}
// Straight into the room an invite link names, with no tap on Join; names can be changed in the lobby. Someone already
// in a room stays there, with the code filled in for later. The code leaves the address once it's used, so a reload
// after leaving the room doesn't go back in, and opening the same link again does.
function joinInvited() {
  const code = roomIn(location.hash.slice(1));
  if (!code || state.role) return false;
  joinGame(code);
  if (!state.role) return false;
  history.replaceState(history.state, "", location.pathname + location.search);
  return true;
}
const invited = openInvite();
// A link can pick the game (…/?try=<id>); a prototype has no card, so that is its only way in.
const trying = new URLSearchParams(location.search).get("try");
if (gameById(trying).id === trying) state.pickedGame = trying;
renderHome();
await Promise.all([loadIce(), loadPublic(), loadPlayer()]);
// This browser's player on the server, for ratings and tournaments: registered once, renamed as needed,
// or the account's player when coming back from signing in (src/account-box.js).
if (!(await finishAccount())) signIn(myName()).then(() => { renderAccount(); checkIn(); });
lookIfOwner();
openFriendLink();
onSignInAnswer(finishAccount);
// A link just opened counts for more than the room this tab was in as a guest.
const resumed = resumeHost() || joinInvited() || resumeClient();
// Whoever a friend's link brought goes straight into the game once it's open here, unless they are in a room
// or picked another game.
async function answerInvitation() {
  const id = waiting();
  if (!id || state.role || waitingFor("room") || state.pickedGame !== id || !ready(gameById(id))) return;
  if (await createGame(id)) startGame();
}
watch(answerInvitation);
answerInvitation();
// A shared game (…/#game=<code>, share.js) opens in the review.
async function openShared() {
  const code = codeInHash();
  if (!code) return;
  const data = await decodeGame(code);
  if (data) openReview(data); else homeError(msg("That game link is damaged or from a newer version."));
}
onRoom(countGame);
onRoom(saySeated);
addEventListener("hashchange", () => { if (openFriendLink()) return; openInvite(); joinInvited(); answerInvitation(); openShared(); });
openShared();
if (!state.role) watchRooms();

// Heartbeats and game clocks. The host also runs the game's `tick` here (e.g. a player running out of time).
let lastPing = 0;
setInterval(() => {
  if (!state.role) return;
  const now = Date.now();
  if (state.role === "host") hostHeartbeat();
  else if (now - lastPing >= PING_EVERY) { lastPing = now; clientHeartbeat(); }
  if (peerNeedsHealing()) healPeer(state.role === "host" ? reopenHost : rebuildClientPeer);
  renderClocks();
}, 250);

// Phones freeze background tabs and drop their sockets: check everything as soon as we're back.
document.addEventListener("visibilitychange", () => {
  if (state.role === "client") tellBehind();
  if (document.visibilityState === "visible" && !state.role) watchRooms();
  if (document.visibilityState !== "visible" || !state.role) return;
  keepAwake(true);
  if (peerNeedsHealing()) healPeer(state.role === "host" ? reopenHost : rebuildClientPeer);
  clientWake();
});
addEventListener("online", () => { if (state.role) { if (peerNeedsHealing()) healPeer(state.role === "host" ? reopenHost : rebuildClientPeer); clientWake(); } });

// What going back undoes, nearest first: the Android app's back button (app.js) and a controller's. Then the links
// the app is opened with.
const shown = id => () => !$(id).hidden, tap = id => () => $(id).click();
const leaving = id => () => { $(id).scrollIntoView({ block: "nearest" }); askLeave($(id), t("Leave? Go back again")); };
const back = [
  [() => !!document.querySelector("dialog[open]"), () => document.querySelector("dialog[open]").close()],
  [() => sheetOpen(), closeSheet],
  [isFullscreen, () => toggleFullscreen()],
  [shown("player-view"), tap("player-close")],
  [shown("review"), tap("rv-close")],
  [shown("result"), tap("close-result")],
  [shown("game"), leaving("leave-game")],
  [shown("lobby"), leaving("leave-lobby")],
];
startApp({
  back,
  signIn(got) { answerSignIn(got); finishAccount(); },
  open(hash) { if (location.hash.slice(1) === hash) { if (openFriendLink()) return; openInvite(); joinInvited(); answerInvitation(); openShared(); } else location.hash = hash; },
});
offerApp($("app-card"), invited);
// Game controllers. In a game their back button only takes back a choice: leaving is on the Leave button.
startPads(back.filter(([open]) => open !== isFullscreen).slice(0, -2).concat(back.slice(-1)));
// An early tap on the home page doesn't count when this tab goes back to the room it was in.
if (window.earlyTaps) earlyTaps.replay(on => !resumed || !$("home").contains(on));
// Once the page has settled: the other games' code, while nobody is playing or waiting for one, and then a copy of
// the hub to open without internet (offline.js), which finds most of it in the browser's cache by then.
const settled = new Promise(r => setTimeout(r, 4000));
const busy = () => waitingFor("room") || (state.room ? state.room.phase === "game" : !!state.role);   // a role and no room yet: on the way into one
const rest = settled.then(() => sparing() || loadRest(busy));
Promise.race([rest, settled.then(() => new Promise(r => setTimeout(r, 60e3)))]).then(() => keepOffline());
