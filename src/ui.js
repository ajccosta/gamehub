// Everything the hub draws: home (game picker), lobby, the player strip around a game, chat and results.
// The game's own board is drawn by its module's `view` (see games/index.js).
import { GAMES, byCategory, gameById, isNew } from "./games/index.js";
import { gameInto } from "./loading.js";
import { PRIVATE } from "./private/games.js";
import { lockBox } from "./private/box.js";
import { ready } from "./private/device.js";
import { waiting } from "./invite.js";
import { describeSettings, optionOf } from "./settings.js";
import { state } from "./state.js";
import { dealTeams } from "./teams.js";
import { LiveInbox } from "./live.js";
import { $, el, store, TOKEN } from "./utils.js";
import { pickGame, setSetting, kick, knockOut, canBePad, canHost, handOver, padNow, setPad, hostLeave, sharesDevice, changeTeam, teamsIn, lacksTeam, setAILevel, orderSeats } from "./host.js";
import { roleOf, rolesAt, thatPlay } from "./roles.js";
import { canWatch, isWatched, ownComputers, fewestSeats, people, SPEEDS, speedOf, hasSpeed } from "./watch.js";
import { levelsOf, levelOf, defaultLevel, brainsOf } from "./ai/levels.js";
import { openReview, reviewing } from "./review.js";
import { sendAction, sendLive, sendLobby, joinGame, sendName, sendRole } from "./client.js";
import { fastReady } from "./fast.js";
import { giveFile } from "./giving.js";
import { elsewhere, fitHere, playersHere, seatsShown, setScreen, showHands, tellHands } from "./hands.js";
import { canEndGame, endButton } from "./stop.js";
import { seenBy, hushed } from "./seen.js";
import { fetchRooms, roomsPublic } from "./lobbies.js";
import { isPad, onAside, padSelf } from "./controllers.js";
import { facingOn, setFacingOn, passAndPlay, facingDeg, renameSpot, showsTable } from "./facing.js";
import { renderSeating } from "./seating.js";
import { sheetOpen, closeSheet } from "./sheets.js";
import { previewOn, stopPreview } from "./preview.js";
import { refreshClub } from "./tournaments.js";
import { voiceBadge } from "./voice.js";
import { holdStage } from "./screen.js";
import { hear, deaf } from "./hear.js";
import { swatch, playerChip, showClocks, resultTitle } from "./chips.js";
import { inviteLink } from "./room-code.js";
import { qrSvg } from "./qr/encode.js";
import { recordRoom, recordLive, hasRecording } from "./recording/recorder.js";
import { t, tr, who, language, gameText, onLanguage } from "./i18n.js";
import { newsNow } from "./news.js";

// A game's picture, the same on its card, open rooms, tournaments and profiles.
export const gameIcon = game => { const i = el("span", "gc-emoji"); if (game.icon) i.innerHTML = game.icon; else i.textContent = game.emoji; return i; };
export const myName = () => $("name").value.trim().slice(0, 16) || "Player";
// The lines that stay up until something changes (they take msg("...")), kept to say again in another language.
const said = {};
const say = (id, line) => { said[id] = line; $(id).textContent = tr(line); };
export function homeError(line) { say("home-error", line); $("home-error").hidden = !line; }
export function show(screen) {
  for (const id of ["home", "lobby", "game"]) $(id).hidden = id !== screen;
  if (screen !== "home") stopPreview(); else { padSelf(); watchRooms(); }
  const noChat = screen === "home" || allHere();
  $("chat-btn").hidden = noChat;
  if (noChat && sheetOpen("chat")) closeSheet();
  if (screen !== "game") {
    holdStage(null);
    // Take the board away, so a game stopped halfway doesn't play on (or make noise) out of sight.
    if (mounted) { mounted = null; $("turner").replaceChildren(); }
    if (staged) { const { view } = staged; staged = null; if (view.gone) view.gone(); }
    deaf();
    shelve(screen);
  }
}
// What games hold that isn't saved yet (`view.shelf`) stays in reach: on the home page, in the lobby and beside a
// result. With null it goes back to the game's own screen.
function shelve(where) {
  for (const { view } of GAMES) if (view && view.shelf) view.shelf(where && $(where + "-shelf"));
}
// The game that may have the screen to itself now (its `stageFullscreen`), or null when there's no
// game, or a result or review over it.
export function stageOption() {
  const room = state.room;
  if (!room || room.phase !== "game" || !$("result").hidden || !$("player-view").hidden || reviewing()) return null;
  return gameById(room.gameId).stageFullscreen || null;
}
// Everyone in the room is on this device (and nobody is watching): there's no one to chat with.
const allHere = () => state.role === "host" && !!state.room && state.conns.size === 0 && state.room.seats.every((s, i) => state.mine.includes(i) || s.ai);
export function setNetNote(line) { say("net-note", line); }
// The connection banner: a message while reconnecting, null once everything is fine again.
export function setLost(line) {
  $("lost").hidden = !line || !state.room;
  if (line) say("lost-text", line);
}

// `now` is the host's clock when it sent the room, so timed games agree on how much time is left.
export function receive(room, mine, now) {
  const was = state.room;
  if (!was || was.phase !== "game" || room.phase !== "game") { state.resultDismissed = false; state.viewing = null; }
  if (now && state.role !== "host") state.clock.heard(now, Date.now());
  state.room = room;
  state.mine = mine;
  // Only what this device may see: a recording can be passed on.
  recordRoom({ ...room, game: seenGame(room, mine) }, mine, hostNow());
  render();
  for (const fn of onRoomChange) fn(room, mine);
}
const onRoomChange = [];
export const onRoom = fn => onRoomChange.push(fn);   // called with (room, the seats on this device) on every change
// Another device's live data for the game on screen (see ctx.live), sent at `when` by the host's clock.
const inbox = new LiveInbox();
export function liveIn(seat, data, when) {
  const room = state.room, game = room && room.phase === "game" && mounted && gameById(room.gameId);
  if (!game || !game.view.live || (game.view.latest && !inbox.fresh(seat, when))) return;
  recordLive(seat, data, when, hostNow());
  game.view.live(seat, data, when);
  if (game.hands) tellHands(seat, data);
}

export const hostNow = () => state.role === "client" ? state.clock.now(Date.now()) : Date.now();

export function render() {
  const room = state.room;
  if (!room) return;
  // A controller of the host's screen: that's all this device shows, and nothing plays behind it.
  if (padSelf()) { $("result").hidden = true; show("lobby"); return; }
  showHands();
  $("hdr-code").textContent = state.role === "host" && !state.peer ? "" : room.code;
  renderChat();
  document.body.classList.toggle("in-game", room.phase === "game");
  if (room.phase === "lobby") { renderLobby(); show("lobby"); $("result").hidden = true; }
  else { show("game"); renderGame(); holdStage(stageOption()); }
}

// One card per game. On the home screen they pick what "Create room" makes; in the lobby the host
// switches the room's game with them.
function gameCards(box, selected, onPick, interactive = true, preview = false) {
  box.replaceChildren(...byCategory([...GAMES, ...PRIVATE]).flatMap(c => [el("h3", "gc-category", t(c.name)),
    ...c.groups.flatMap(s => [...(s.name ? [el("h4", "gc-sub", t(s.name))] : []), ...s.games.map(card)])]));
  function card(g) {
    const b = el(interactive ? "button" : "div", "game-card" + (g.id === selected ? " on" : ""));
    if (interactive) { b.type = "button"; b.addEventListener("click", () => onPick(g.id, b)); b.setAttribute("aria-pressed", g.id === selected); }
    const players = g.minPlayers === g.maxPlayers ? t("{n} players", { n: g.minPlayers }) : t("{min}–{max} players", { min: g.minPlayers, max: g.maxPlayers });
    b.append(gameIcon(g), el("span", "gc-name", g.name), el("span", "gc-tag", gameText(g).t(g.tagline)),
      el("span", "gc-players", g.lock ? `${players} · ${t("Password")}` : players));
    if (isNew(g)) b.append(el("span", "new-tag gc-new", t("New!")));
    if (preview) previewOn(b, g);
    return b;
  }
}
// What's new in the hub (news.js), on the home page's edge.
function renderNews() {
  const box = $("news"), n = newsNow();
  box.hidden = !n;
  if (!n) return;
  const icon = el("span", "news-icon");
  icon.innerHTML = n.icon;
  box.replaceChildren(el("b", "new-tag", t("New!")), " ", el("span", null, tr(n.text)), icon);
}
function rulesList(box, game) {
  gameInto(box, game, () => box.replaceChildren(...game.rules.map(r => { const li = el("li"); li.innerHTML = gameText(game).t(r); return li; })), "li");
}

// Another language: draw everything again, mounting the game's view afresh (the game itself carries
// on) unless it can't be without losing something (`view.keep`).
onLanguage(() => {
  for (const id in said) say(id, said[id]);
  const room = state.room, game = room && room.phase === "game" && gameById(room.gameId);
  if (!game || !game.view.keep) forgetView();
  renderHome(); // in a room too: it's what they come back to
  if (room) render(); else watchRooms();
});

export function pickHome(id) { state.pickedGame = id; store.set("gh-game", id); renderHome(); refreshClub(); }
export function renderHome() {
  const id = state.pickedGame || store.get("gh-game"), picked = gameById(id);
  state.pickedGame = picked.id;
  renderNews();
  gameCards($("home-games"), picked.id, pickHome, true, true);
  // A private game makes rooms once it's open on this device.
  $("create").hidden = !!picked.lock;
  lockBox($("private"), picked.lock ? picked : null, { changed: () => { $("create").hidden = !ready(picked); } });
  $("create").textContent = t("Create room · {game}", { game: picked.name });
  $("vs-ai").hidden = !picked.ai || !!picked.bigScreen;   // this device would show the game, not play it
  $("watch-ai").hidden = !canWatch(picked);
  $("invited").hidden = waiting() !== picked.id;
  $("invited").textContent = t("A friend invited you to {game}.", { game: picked.name });
  $("home-rules-title").textContent = t("How to play {game}", { game: picked.name });
  rulesList($("home-rules"), picked);
}

// A seat this device plays, named in place. Renaming this device's own player also changes the name
// it's remembered by (and rejoins with).
function nameInput(s) {
  const input = el("input", "seat-name seat-edit");
  input.value = who(s.name);
  input.maxLength = 16;
  input.dataset.rename = s.ctrl;
  input.setAttribute("aria-label", t("Name"));
  input.addEventListener("keydown", e => { if (e.key === "Enter") input.blur(); });
  input.addEventListener("change", () => {
    const name = input.value.trim().slice(0, 16), i = state.room.seats.findIndex(x => x.ctrl === s.ctrl);
    if (!name || i < 0) { input.value = who(s.name); return; }
    if (s.ctrl === "host" || s.ctrl === TOKEN) { $("name").value = name; store.set("gh-name", name); }
    renameSpot(s.name, name);
    sendName(i, name);
  });
  return input;
}

// The public rooms (lobbies.js), refreshed while the home screen is on screen.
const ROOMS_EVERY = 5000;
let roomsLoop = 0;
export function watchRooms() {
  const me = ++roomsLoop, live = () => me === roomsLoop && !$("home").hidden && document.visibilityState === "visible";
  (async () => {
    while (live()) {
      let list = null;
      try { list = await fetchRooms(); } catch {}
      if (!live()) return;
      renderOpenRooms(list);
      refreshClub();
      await new Promise(r => setTimeout(r, ROOMS_EVERY));
    }
  })();
}
function renderOpenRooms(list) {
  const note = $("open-rooms-note");
  note.hidden = !!(list && list.length);
  note.textContent = list ? t("No open rooms right now. Create one, or join a friend's private room by its code.") : t("Couldn't reach the matchmaking server.");
  $("open-rooms").replaceChildren(...(list || []).map(r => {
    const game = gameById(r.game), li = el("li", "open-room"), icon = gameIcon(game);
    const what = el("span", "or-what");
    what.append(el("span", "or-game", r.host ? t("{name}'s {game}", { name: r.host, game: game.name }) : game.name), el("span", "or-info",
      [t("{n}/{max} players", { n: r.players, max: r.max }), r.phase === "game" && t("playing now")].filter(Boolean).join(" · ")));
    const b = el("button", "ghost small", r.phase === "game" ? t("Watch") : t("Join"));
    b.addEventListener("click", () => joinGame(r.code));
    li.append(icon, what, b);
    return li;
  }));
}

let drawnQr = null;
function drawQr(link) {
  if (link !== drawnQr) $("lobby-qr").innerHTML = qrSvg(drawnQr = link);
}
function renderLobby() {
  const room = state.room, mine = state.mine, game = gameById(room.gameId);
  const host = state.role === "host";
  $("lobby-code").textContent = room.code;
  $("share").hidden = host && !state.peer;
  drawQr(inviteLink(room.code));
  $("nearby").hidden = $("net-note").hidden = !host;
  $("host-controls").hidden = !host;
  $("public-on").checked = roomsPublic();
  $("screen-row").hidden = !game.bigScreen || isWatched(room);
  $("screen-on").checked = !!room.screen;
  $("wait-note").hidden = host;
  gameCards($("lobby-games"), game.id, pickGame, host);
  $("lobby-rules-title").textContent = t("How to play {game}", { game: game.name });
  rulesList($("lobby-rules"), game);
  const watched = isWatched(room), own = watched && ownComputers(game);
  $("seat-count").textContent = own ? t("Players") : t("Players ({n}/{max})", { n: room.seats.length, max: game.maxPlayers });
  $("watch-row").hidden = !host || !!room.match || !canWatch(game);
  $("watch-on").checked = watched;
  $("watch-own").hidden = !own;
  const nTeams = teamsIn(room), teams = nTeams ? dealTeams(room.seats, nTeams) : [];
  // Redrawing the seats mustn't lose a name someone is halfway through typing.
  const seatsHere = mine.filter(i => !elsewhere(room.seats[i]));
  const typing = document.activeElement && document.activeElement.dataset.rename;
  const typed = typing && { value: document.activeElement.value, at: document.activeElement.selectionStart };
  // Whoever is only watching is listed after the computers, when there's more than the host.
  const watchers = watched && room.parked.length > 1 ? room.parked : [];
  $("seats").replaceChildren(...[...room.seats, ...watchers].map((s, i) => {
    const li = el("li", "seat");
    const host_ = s.ctrl === "host", isMine = seatsHere.includes(i);
    const tag = s.ai ? computerTag(game, s.ai) : watchers.includes(s) && s.online ? t("watching") : !s.online ? t("offline") : isPad(room, s) ? t("controller") : !isMine ? (host_ ? t("host") : "") : s.ctrl.startsWith("local-") ? t("this device") : host_ ? t("you · host") : t("you");
    li.append(swatch(s.color), isMine ? nameInput(s) : el("span", "seat-name", who(s.name)), s.ai && host && watched ? levelPick(game, s.ai.level, level => setAILevel(i, level)) : el("span", "tag" + (s.online ? "" : " off"), tag));
    if (nTeams && i < room.seats.length) {
      const team = el(host ? "button" : "span", host ? "ghost small" : "tag", t("Team {n}", { n: teams[i] + 1 }));
      if (host) { team.title = t("Change team"); team.addEventListener("click", () => changeTeam(i)); }
      li.append(team);
    }
    if (i < room.seats.length && rolesAt(game, i).length > 1) li.append(rolePick(game, room.seats, i, host || mine.includes(i)));
    const voice = voiceBadge(s);
    if (voice) li.append(voice);
    if (host && (s.pad ? padNow(room, s) : canBePad(s))) {
      const p = el("button", "ghost small", s.pad ? t("Own screen") : t("Controller only"));
      p.title = s.pad ? t("Their device shows the game again") : t("Their device becomes a controller of this screen");
      p.addEventListener("click", () => setPad(i, !s.pad));
      li.append(p);
    }
    if (host && canHost(s)) {
      const h = el("button", "ghost small", t("Make host"));
      h.disabled = !!state.handover;
      h.addEventListener("click", () => confirmTap(h, t("Tap again"), () => handOver(s.ctrl, true)));
      li.append(h);
    }
    if (host && s.ctrl !== "host") {
      const b = el("button", "ghost small danger", t("Remove"));
      b.addEventListener("click", () => kick(s.ctrl));
      li.append(b);
    }
    return li;
  }));
  const again = typing && [...$("seats").querySelectorAll("[data-rename]")].find(e => e.dataset.rename === typing);
  if (again) { again.value = typed.value; again.focus(); again.setSelectionRange(typed.at, typed.at); }
  $("facing-row").hidden = !passAndPlay(seatsHere);
  $("facing-on").checked = facingOn();
  const seating = passAndPlay(seatsHere) && showsTable();
  $("seating").hidden = !seating;
  if (seating) renderSeating($("seating"), seatsHere.map(i => room.seats[i]), render, host && !room.match ? order => orderSeats(order.map(k => room.seats[seatsHere[k]].ctrl)) : null);
  const last = room.last && gameById(room.last.gameId);
  $("review-last").hidden = !(last && last.ai);
  $("watch-last").hidden = !hasRecording();
  if (last) $("review-last").textContent = t("Review the last game of {game}", { game: last.name });
  const st = room.settings[game.id];
  $("lobby-info").textContent = host ? "" : [game.name, describeSettings(game.settings, st, room.seats.length)].filter(Boolean).join(" · ");
  renderSetup(game, st, host);
  $("start").hidden = !host;
  if (host) {
    $("settings").hidden = !!game.setup;
    if (!game.setup) renderSettings(game, st);
    const n = room.seats.length, plays = thatPlay(game, room.seats).length, min = fewestSeats(room, game), full = n >= game.maxPlayers;
    $("add-local-row").hidden = full || watched || !fitHere(game, playersHere(room.seats, state.mine).length + 1);
    $("hands-hint").hidden = !game.hands || watched;
    $("add-ai-row").hidden = full || !game.ai;
    if (game.ai) aiChoices(game);
    const shared = sharesDevice(room, game);
    $("start").disabled = plays < min || n > game.maxPlayers || shared || lacksTeam(room);
    $("start").textContent = plays < min ? t("Need at least {n} {n|player|players}", { n: min })
      : shared ? t("{game} needs a device per player: remove the extra players here", { game: game.name })
      : n > game.maxPlayers ? t("{game} takes at most {n}", { game: game.name, n: game.maxPlayers })
      : lacksTeam(room) ? t("Each team needs a player")
      : watched ? t("Watch {game}", { game: game.name })
      : t("Start {game} · {n} {n|player|players}", { game: game.name, n: plays })
        + (game.fillSeats && game.ai && n < game.maxPlayers ? t(" + {n} {n|computer|computers}", { n: game.maxPlayers - n }) : "");
  }
}

// "computer · Hard", plus the network it scores positions with when it isn't the hand-written one.
function computerTag(game, ai) {
  const brain = game.ai && brainsOf(game.ai).find(b => b.id === ai.brain);
  const text = gameText(game).t;
  return [t("computer"), text(levelOf(game.ai, ai.level).name), brain && brain.id !== "heuristic" ? text(brain.name) : ""].filter(Boolean).join(" · ");
}
// A computer seat's level, to change in place.
function levelPick(game, level, pick) {
  const sel = el("select", "seat-level");
  sel.ariaLabel = t("How strong");
  sel.append(...levelsOf(game.ai).map(l => { const o = el("option", null, gameText(game).t(l.name)); o.value = l.id; return o; }));
  sel.value = levelOf(game.ai, level).id;
  sel.addEventListener("change", () => pick(sel.value));
  return sel;
}
// What a seat's device does (roles.js): to pick, or just told.
function rolePick(game, seats, i, can) {
  const now = roleOf(game, seats, i);
  if (!can) return el("span", "tag", tr(now.name));
  const sel = el("select", "seat-level seat-role");
  sel.ariaLabel = t("What {name}'s device does", { name: who(seats[i].name) });
  sel.append(...rolesAt(game, i).map(r => { const o = el("option", null, tr(r.name)); o.value = r.id; return o; }));
  sel.value = now.id;
  sel.addEventListener("change", () => { sendRole(i, sel.value); render(); });
  return sel;
}
// The level and brain pickers for adding a computer, refilled when the game changes (keeping the picks).
function aiChoices(game) {
  const fill = (sel, list, def) => {
    const drawn = game.id + " " + language();
    if (sel.dataset.game === drawn) return;
    const was = sel.value;
    sel.dataset.game = drawn;
    sel.replaceChildren(...list.map(x => { const o = el("option", null, gameText(game).t(x.name)); o.value = x.id; return o; }));
    sel.value = list.some(x => x.id === was) ? was : def;
  };
  fill($("ai-level"), levelsOf(game.ai), defaultLevel(game.ai).id);
  const brains = brainsOf(game.ai);
  fill($("ai-brain"), brains, "heuristic");
  $("ai-brain").hidden = brains.length < 2;
}

// For a game with roles: this device's seat (undefined: it only watches), and picking its role.
const ownRole = () => { const seat = state.mine[0]; return { seat, role: id => sendRole(seat, id) }; };

// The game's own lobby panel (its `setup`), if it has one, built again when the game, the host or the language changes.
function renderSetup(game, st, host) {
  const box = $("lobby-setup"), ctx = { host, set: setSetting, ...ownRole() }, key = game.setup ? `${game.id} ${host} ${language()}` : "";
  box.hidden = !game.setup;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren();
    if (game.setup) game.setup.mount(box, ctx);
  }
  if (game.setup) game.setup.render(st, ctx);
}

// One labelled select per settings entry, updated in place (so an open dropdown survives a re-render).
// Entries with a `group` are chips under that group's heading instead, to switch on and combine.
function renderSettings(game, st) {
  const box = $("settings"), n = state.room.seats.length;
  const drawn = game.id + " " + language(), text = gameText(game).t;
  if (box.dataset.game !== drawn) { box.dataset.game = drawn; box.replaceChildren(); }
  const groups = new Map();
  for (const d of game.settings) {
    if (d.group) { settingChip(box, d, st, n, groups, text); continue; }
    let field = document.getElementById("setf-" + d.key);
    if (!field) {
      field = el("div", "field"); field.id = "setf-" + d.key;
      const lb = el("label", null, text(d.label)); lb.htmlFor = "set-" + d.key;
      const sel = el("select"); sel.id = "set-" + d.key;
      sel.addEventListener("change", () => setSetting(d.key, optionOf(d.options(state.room.seats.length), sel.value)));
      field.append(lb, sel);
      box.append(field);
    }
    const sel = field.querySelector("select"), opts = d.options(n);
    const sig = opts.map(o => o.join("=")).join("|");
    if (sel.dataset.sig !== sig) {
      sel.dataset.sig = sig;
      sel.replaceChildren(...opts.map(([v, name]) => { const o = el("option", null, name); o.value = v; return o; }));
    }
    sel.value = String(st[d.key]);
    field.hidden = !!(d.hidden && d.hidden(st));
  }
  // Under each group, what the chips that are on do.
  for (const [g, on] of groups) $("setn-" + g).replaceChildren(...on.map(d => {
    const p = el("p"); p.append(el("b", null, `${d.icon || ""} ${text(d.label)}: `), d.hint ? text(d.hint) : ""); return p;
  }));
}
// A chip steps through the entry's options (off, on, or more levels) on each tap, and is lit whenever
// it isn't on the first (off), whatever the default.
function settingChip(box, d, st, n, groups, text) {
  const gid = d.group.replace(/\W+/g, "-");
  let field = document.getElementById("setg-" + gid);
  if (!field) {
    field = el("div", "field"); field.id = "setg-" + gid;
    const row = el("div", "set-chips"); row.id = "setr-" + gid;
    const note = el("div", "note set-notes"); note.id = "setn-" + gid;
    field.append(el("label", null, text(d.group)), row, note);
    box.append(field);
  }
  if (!groups.has(gid)) groups.set(gid, []);
  let b = document.getElementById("setc-" + d.key);
  if (!b) {
    b = el("button", "ghost small set-chip"); b.id = "setc-" + d.key; b.type = "button";
    if (d.hint) b.title = text(d.hint);
    b.addEventListener("click", () => {
      const opts = d.options(state.room.seats.length), cur = state.room.settings[state.room.gameId][d.key];
      const i = opts.findIndex(([v]) => v === cur);
      setSetting(d.key, opts[(i + 1) % opts.length][0]);
    });
    $("setr-" + gid).append(b);
  }
  const opts = d.options(n), v = st[d.key], on = v !== opts[0][0], opt = opts.find(([k]) => k === v);
  b.textContent = `${d.icon ? d.icon + " " : ""}${text(d.label)}${on && opts.length > 2 && opt ? `: ${opt[1]}` : ""}`;
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", on);
  b.hidden = !!(d.hidden && d.hidden(st));
  if (on && !b.hidden) groups.get(gid).push(d);
}

export function toggleFacing(on = !facingOn()) { setFacingOn(on); render(); }

// "You" only makes sense when this device drives a single seat; with several it's pass-and-play.
export function isYou(i) { return state.mine.length === 1 && state.mine[0] === i; }

let playing = null; // {game, g, ctx} as last drawn, for the controllers (src/pad)
export const onStage = () => mounted && !reviewing() ? playing : null;
let mounted = null; // {id} of the game view currently in #stage
let staged = null; // the game whose view was last put there, until it has left the screen
// Another copy of a view was mounted elsewhere (the home screen's preview): mount it afresh next time.
export function forgetView() { mounted = null; }
// The game as this device may see it: a guest is sent just that, and the host's tab, which holds all of
// it, shows its players no more than their share.
const seenGame = (room = state.room, mine = shownSeats(room)) => state.role === "host" ? seenBy(gameById(room.gameId), room.game, mine) : room.game;
// The seats it's drawn for: not those whose player has it on a phone (hands.js).
const shownSeats = room => { const game = gameById(room.gameId); return seatsShown(game, room.seats, state.mine, game.hands ? game.turnOf(room.game) : -1); };
onAside(() => render());
// What the phones here draw.
setScreen({
  now() {
    const room = state.room, game = room && room.phase === "game" && gameById(room.gameId);
    return game && game.hands && room.game ? { game, g: room.game, seats: room.seats, mine: state.mine, clock: hostNow() } : null;
  },
  redraw: () => render(),
  act(seat, action) { if (state.mine.includes(seat)) sendAction(seat, action); },
  live(seat, data) { if (state.mine.includes(seat)) liveOut(seat, data, true); },
  nameOf: owner => (state.room && state.room.seats.find(s => s.ctrl === owner) || { name: "" }).name,
  players() {
    const room = state.room;
    return state.role !== "host" || !room ? [] : room.seats.flatMap((s, i) => (s.pad ? padNow(room, s) : canBePad(s)) ? [{ owner: s.ctrl, name: s.name, pad: !!s.pad, turn: on => setPad(i, on) }] : []);
  },
});
// Live data from this device. The host's comes back to it through liveIn, a guest's doesn't: `ownView` when the view
// here hasn't got it yet.
function liveOut(seat, data, ownView) {
  const game = gameById(state.room.gameId);
  sendLive(seat, data, !!game.view.latest);
  if (state.role === "host" || !game.hands) return;
  if (ownView && mounted && game.view.live) game.view.live(seat, data, hostNow());
  tellHands(seat, data);
}
function renderGame() {
  const room = state.room, all = state.mine, mine = shownSeats(room), g = seenGame(room, mine), game = gameById(room.gameId);
  const isYou = i => all.length === 1 && mine[0] === i;
  const turn = game.turnOf(g), res = game.result(g);
  const viewing = viewedSeat(game, g, turn);
  const pick = game.pickPlayer && (i => { state.viewing = i === turn ? null : i; render(); });
  $("chips").replaceChildren(...room.seats.map((seat, i) => {
    const d = playerChip(game, g, seat, i, { turn, over: !!res, you: isYou, viewing, pick }), voice = voiceBadge(seat);
    if (voice) d.querySelector(".nm").after(voice);
    return d;
  }));
  renderClocks();
  // The strip is one scrolling line: keep whoever's turn it is in sight.
  const strip = $("chips"), chip = strip.children[turn];
  if (chip && !res && (chip.offsetLeft < strip.scrollLeft || chip.offsetLeft + chip.offsetWidth > strip.scrollLeft + strip.clientWidth))
    strip.scrollLeft = chip.offsetLeft - 8;
  $("info").textContent = [game.name, describeSettings(game.settings, room.settings[game.id], room.seats.length, g)].filter(Boolean).join(" · ");
  const ctx = {
    mine, seats: room.seats, you: isYou, viewing, now: hostNow, redraw: render,
    // Acts as `seat` (default: whoever's turn it is), if that seat is on this device.
    act: (action, seat = game.turnOf(state.room.game)) => { if (mine.includes(seat)) sendAction(seat, action); },
    // Passes `data` to the other devices' view.live without changing the game (where a mallet is).
    role: ownRole().role,
    live: (data, seat) => { if (mine.includes(seat)) liveOut(seat, data); },
    // How long a message takes to the host and back, for a game that keeps count: { usual, worst } ms and whether it goes
    // on the fast lane. Null on the host, or when not known yet.
    link: () => { const trip = state.role === "client" && state.clock.trip; return trip ? { ...trip, fast: !!state.hostConn && fastReady(state.hostConn) } : null; },
    // Sends a file to the host's device; its view.files takes it. Gives back how that is going (parcels.js).
    give: (blob, about, seat, ready) => mine.includes(seat) ? giveFile(blob, about, seat, ready) : null,
  };
  const st = $("status");
  st.replaceChildren();
  if (turn >= 0 && !res) st.append(swatch(room.seats[turn].color));
  const offline = turn >= 0 && !res && room.seats[turn] && !room.seats[turn].online;
  st.append(game.status(g, ctx) + (offline ? t(" (offline)") : ""));
  // The review screen has the game's view meanwhile (views keep one board each): resume after it.
  if (reviewing()) { mounted = null; deaf(); renderResult(game, g, res); return; }
  // Its players change when one becomes a controller of this screen, or stops being one.
  const pads = all.filter(i => elsewhere(room.seats[i])).join();
  if (!mounted || mounted.id !== game.id || mounted.pads !== pads) {
    const stage = $("turner");
    stage.replaceChildren();
    stage.dataset.game = game.id;
    game.view.mount(stage, ctx);
    mounted = { id: game.id, pads };
    staged = game;
  }
  playing = { game, g, ctx, over: !!res };
  // Pass-and-play: turn the screen toward whoever's playing, and turn a still board back.
  const facing = mine.filter(i => !elsewhere(room.seats[i])), deg = facingDeg(room.seats, facing, res ? -1 : turn), back = game.stillBoard ? -deg : 0;
  $("game").style.setProperty("--face", deg + "deg");
  $("game").classList.toggle("sideways", Math.abs(deg) === 90);
  $("stage").style.setProperty("--face", back + "deg");
  $("stage").classList.toggle("sideways", Math.abs(back) === 90);
  const ft = $("facing-toggle");
  ft.hidden = !passAndPlay(facing);
  ft.setAttribute("aria-pressed", facingOn());
  ft.textContent = facingOn() ? t("Face player: on") : t("Face player: off");
  game.view.render(g, ctx);
  // Whom the game waits for while they're offline, for the host to take out: whoever's turn it is, or
  // anybody at all where it takes everybody (needsAll).
  const gone = offline ? turn : game.needsAll && !res ? room.seats.findIndex((s, i) => !s.online && !g.players[i].out) : -1;
  const rt = $("remove-turn");
  rt.hidden = !(state.role === "host" && gone >= 0);
  if (rt.dataset.confirm !== "1") {   // the second tap is for the player the first one named
    rt.textContent = gone >= 0 ? t("Remove {name}", { name: room.seats[gone].name }) : t("Remove player");
    rt.onclick = () => confirmTap(rt, t("Tap again to remove"), () => knockOut(gone));
  }
  renderEnd(!!res);
  const busy = !!(game.view.busy && game.view.busy());
  hear(game, g, { raw: room.game, mine: all, turn, res, busy, clock: hostNow });
  renderSpeed(room, game);
  // Let the board finish animating the last move before covering it with the result.
  renderResult(game, g, res && !busy ? res : null);
}

// How fast the computers move in a watched game, for the host to pick (updated in place, so it stays open).
function renderSpeed(room, game) {
  const sel = $("watch-speed");
  $("speed-row").hidden = !(state.role === "host" && isWatched(room) && hasSpeed(game));
  if (sel.dataset.lang !== language()) {
    sel.dataset.lang = language();
    sel.replaceChildren(...SPEEDS.map(s => { const o = el("option", null, t(s.name)); o.value = s.id; return o; }));
  }
  sel.value = speedOf(room).id;
}

// Back to the lobby without leaving the room: "Stop game" for the host, or for anyone once it's over.
function renderEnd(over) {
  const b = $("end-game"), end = endButton({ host: state.role === "host", seated: state.mine.length > 0, over });
  b.hidden = !end;
  if (!end) return;
  // Keep the question up while it waits for the second tap: moves redraw this all the time.
  if (over) b.dataset.confirm = "";
  if (b.dataset.confirm !== "1") b.textContent = end.label;
  b.onclick = () => end.confirm ? confirmTap(b, end.confirm, sendLobby) : sendLobby();
}

// Games that draw one board per player show the one picked in the strip, else whoever's turn it is.
function viewedSeat(game, g, turn) {
  if (!game.pickPlayer) return null;
  const n = state.room.seats.length, v = state.viewing;
  if (v !== null && v >= 0 && v < n) return v;
  if (turn >= 0) return turn;
  return state.mine.length ? state.mine[0] : 0;
}

// Updates the clock pills in place; main.js calls this a few times a second during timed games.
export function renderClocks() {
  const room = state.room;
  if (!room || room.phase !== "game") return;
  const game = gameById(room.gameId);
  if (game.clock) showClocks($("chips"), game, seenGame(), hostNow());
}

function renderResult(game, g, res) {
  $("result").hidden = !res || state.resultDismissed;
  shelve($("result").hidden ? null : "result");
  if (!res) return;
  const seats = state.room.seats, w = res.winners;
  $("result-swatches").replaceChildren(...(w.length ? w : [-1]).map(i => { const s = el("div", "win-blob"); s.style.setProperty("--c", seats[i] ? seats[i].color : "var(--line)"); return s; }));
  $("result-title").textContent = resultTitle(res, seats, isYou);
  $("result-lines").replaceChildren(...(res.lines || []).map(line => el("li", null, line)));
  $("review-game").hidden = !game.ai || !state.room.history;
  $("result-recording").hidden = !hasRecording();
  // Spectators follow whoever sends the room back.
  const may = canEndGame({ host: state.role === "host", seated: state.mine.length > 0, over: true });
  $("again").hidden = !may;
  $("again-note").hidden = may;
}

// A button that needs a second tap within 3 s; the first tap shows `prompt`.
export function confirmTap(btn, prompt, action) {
  if (btn.dataset.confirm !== "1") {
    btn.dataset.was = btn.textContent;
    btn.dataset.confirm = "1"; btn.textContent = prompt;
    setTimeout(() => { if (btn.dataset.confirm === "1") { btn.dataset.confirm = ""; btn.textContent = btn.dataset.was; } }, 3000);
    return;
  }
  // Put the label back now: the button outlives the room (e.g. Leave), and the next tap must ask again.
  btn.dataset.confirm = ""; btn.textContent = btn.dataset.was;
  action();
}

// The host leaving a room: `btn` asks first when there are others in it. Someone else connected
// takes over as host; with nobody to take it, leaving closes the room.
export function askHostLeave(btn) {
  const seats = people(state.room);
  if (seats.length < 2) return hostLeave();
  confirmTap(btn, seats.some(canHost) ? t("Someone else becomes host. Tap again") : t("Leaving ends it for everyone. Tap again"), hostLeave);
}

// Chat lives in a sheet off the header. While it's closed, the button counts what you haven't read and
// the newest message pops up briefly under the header. Messages carry a running id from the host.
let readUpTo = -1, shownUpTo = -1, toastTimer = 0;
const lastId = chat => chat.length ? chat[chat.length - 1].id || 0 : 0;
function renderChat() {
  const list = $("chat-log"), chat = state.room.chat || [], open = sheetOpen("chat"), field = $("chat-input");
  const hush = state.room.phase === "game" ? hushed(gameById(state.room.gameId), state.room.game, state.mine[0] ?? -1) : null;
  field.disabled = !!hush;
  field.placeholder = hush || t("Say something");
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 30;
  list.replaceChildren(...chat.map(m => {
    const li = el("li");
    const from = el("b", null, who(m.name) + " ");
    from.style.color = m.color || "inherit";
    li.append(from, m.text);
    return li;
  }));
  if (atBottom || lastId(chat) !== shownUpTo) list.scrollTop = list.scrollHeight;
  // What was already said when you arrived doesn't count as new.
  if (readUpTo < 0 || open || readUpTo > lastId(chat)) readUpTo = lastId(chat);
  const newest = chat[chat.length - 1];
  if (!open && shownUpTo >= 0 && newest && newest.id > shownUpTo && !$("chat-btn").hidden && !fromHere(newest)) toast(newest);
  shownUpTo = lastId(chat);
  const unread = chat.filter(m => m.id > readUpTo).length;
  $("chat-count").textContent = unread ? String(unread) : "";
}
const fromHere = m => state.mine.some(i => state.room.seats[i] && state.room.seats[i].name === m.name);
// A short message in the same corner as chat.
export const notice = text => toast({ name: "", text });
function toast(m) {
  const box = $("chat-toast"), from = el("b", null, m.name && who(m.name) + " ");
  from.style.color = m.color || "inherit";
  box.replaceChildren(from, m.text);
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.hidden = true, 4000);
}
export function markChatRead() {
  readUpTo = lastId(state.room && state.room.chat || []);
  $("chat-count").textContent = "";
  $("chat-toast").hidden = true;
  const list = $("chat-log");
  list.scrollTop = list.scrollHeight;
}
