// Tournaments and the leaderboard on the home screen, kept by the matchmaking server (profile.js has
// the calls, league.js the rules). Matches are ordinary rooms: a match's first player opens one and
// tells the server its code, the other joins it, and the host reports how it ended like any game.
// Everything here stays hidden while the server has no tournaments (an older one).
import { FORMATS, matchOf, standings, champion, gamesOf, mixed, matchGame, ALL, isGone } from "./league.js";
import { api, auth, myPid, signIn } from "./profile.js";
import { createGame } from "./host.js";
import { joinGame } from "./client.js";
import { myName, homeError, gameIcon } from "./ui.js";
import { openSheet, closeSheet, onSheet, sheetOpen } from "./sheets.js";
import { GAMES, PROTOTYPES, gameById } from "./games/index.js";
import { privateById } from "./private/games.js";
import { openPlayer } from "./player.js";
import { state } from "./state.js";
import { $, el, store } from "./utils.js";
import { t as tx, tr, msg, who as shownName, onLanguage } from "./i18n.js";

const EVERY = 5000;
let shown = null;   // the tournament open in its sheet
let timer = 0;

// Every match is two players on their own devices, so only games two can play without a third to show them.
const playable = game => game.minPlayers <= 2 && game.maxPlayers >= 2 && !game.bigScreen;
const mixing = () => $("t-mix").value === "mix";
// The name newTournament gives one, which the server keeps in English.
const MIXED = "mixed";
function cupName(name) {
  const [, by, game] = name.match(/^(.+)'s (.+) cup$/) || [];
  return !by ? name : game === MIXED ? tx("{name}'s mixed cup", { name: by }) : tx("{name}'s {game} cup", { name: by, game });
}

// Called with the open rooms' refresh while the home screen shows.
export async function refreshClub() {
  let list = null, board = null;
  const game = gameById(state.pickedGame);
  try { [list, board] = await Promise.all([api("/tournaments"), api(`/ratings?game=${boardPool(game)}`)]); } catch {}
  // The hub doesn't hear who wins a private game or a prototype, so they have no tournaments or ratings.
  $("club").hidden = !list || !!privateById(state.pickedGame) || PROTOTYPES.includes(game);
  if ($("club").hidden) return;
  renderList(list);
  renderBoard(game, board || []);
}

function renderList(list) {
  $("tournaments-note").hidden = list.length > 0;
  $("tournaments").replaceChildren(...list.map(t => {
    const game = gameById(t.game), li = el("li", "open-room"), icon = gameIcon(game), what = el("span", "or-what");
    what.append(el("span", "or-game", cupName(t.name)), el("span", "or-info",
      [t.games > 1 ? tx("{n} {n|game|games}##kinds of game", { n: t.games }) : game.name, FORMATS[t.format] ? tr(FORMATS[t.format].name) : t.format, tx("{n} {n|player|players}", { n: t.players }),
        { open: tx("open to join"), play: tx("playing"), done: tx("finished") }[t.phase]].join(" · ")));
    const b = el("button", "ghost small", tx("View"));
    b.addEventListener("click", () => openTournament(t.code));
    li.append(icon, what, b);
    return li;
  }));
  const game = gameById(state.pickedGame), ok = mixing() || playable(game);
  $("t-mix-one").textContent = game.name;
  $("t-new").textContent = mixing() ? tx("New mixed tournament") : tx("New {game} tournament", { game: game.name });
  $("t-new").disabled = !ok;
  $("t-new-note").hidden = ok;
  // A mixed tournament is on points, so no knockout.
  for (const o of $("t-format").options) o.disabled = mixing() && !FORMATS[o.value].draws;
  if ($("t-format").selectedOptions[0].disabled) $("t-format").value = Object.keys(FORMATS).find(f => FORMATS[f].draws);
  $("t-new-note").textContent = game.bigScreen ? tx("{game} needs one more device to show it, so it has no tournaments.", { game: game.name }) : tx("{game} needs more than two players, and tournament matches are one on one.", { game: game.name });
}

// The leaderboard: the picked game's, or the overall one (ALL) across every game.
const boardPool = game => store.get("gh-board") === ALL ? ALL : game.id;
function renderBoard(game, board) {
  const all = boardPool(game) === ALL;
  $("ratings-title").textContent = all ? tx("Leaderboard · all games") : tx("Leaderboard · {game}", { game: game.name });
  $("ratings-game").textContent = game.name;
  for (const b of $("ratings-pool").children) b.classList.toggle("on", (b.dataset.pool === "all") === all);
  $("ratings-note").textContent = all ? tx("Nobody is rated yet. Games between players on different devices count.")
    : tx("Nobody is rated at this game yet. Games between players on different devices count.");
  $("ratings-note").hidden = board.length > 0;
  $("ratings").replaceChildren(...board.slice(0, 20).map(r => {
    const li = el("li", r.id === myPid() ? "you" : ""), name = el("button", "rt-name link", shownName(r.name));
    name.type = "button";
    name.onclick = () => openPlayer(r.id, r.name);
    li.append(name, el("span", "rt-r", String(r.r)), el("span", "rt-n", tx("{n} {n|game|games}", { n: r.n })));
    return li;
  }));
}

async function newTournament() {
  homeError("");
  const game = gameById(state.pickedGame);
  if (!auth()) await signIn(myName());
  if (!auth()) { homeError(msg("Couldn't reach the matchmaking server.")); return; }
  try {
    // A mixed one starts with every game two can play; its owner narrows them down in its sheet.
    const games = mixing() ? GAMES.filter(playable).map(g => g.id) : undefined;
    const t = await api("/tournaments", { ...auth(), name: `${myName()}'s ${games ? MIXED : game.name} cup`, game: game.id, games, format: $("t-format").value });
    openTournament(t.code, t);
  } catch { homeError(msg("Couldn't make the tournament. Try again in a moment.")); }
}

export async function openTournament(code, t) {
  shown = t || null;
  if (shown) renderTournament(); else $("t-body").replaceChildren(el("p", "note", tx("Loading…")));
  openSheet("tournament");
  if (!t) await reload(code);
}
async function reload(code = shown && shown.code) {
  try { shown = await api(`/tournaments/${code}`); }
  catch (e) { if (e.status === 404) { closeSheet(); refreshClub(); } return; }
  if (sheetOpen("tournament")) renderTournament();
}
async function act(what, extra) {
  if (!auth()) await signIn(myName());
  try {
    const t = await api(`/tournaments/${shown.code}`, { ...auth(), do: what, ...extra });
    if (!t) { closeSheet(); refreshClub(); return; }
    shown = t;
    renderTournament();
  } catch { reload(); }
}

const ROUND_NAMES = [() => tx("Final"), () => tx("Semi-finals"), () => tx("Quarter-finals")];
function roundName(t, r) {
  const round = tx("Round {n}", { n: r });
  if (mixed(t)) { const m = t.matches.find(x => x.round === r); return round + (m ? ` · ${gameById(matchGame(t, m)).name}` : ""); }
  if (t.format !== "knockout") return round;
  let size = 1;
  while (size < t.order.length) size *= 2;
  return ROUND_NAMES[Math.log2(size) - r]?.() || round;
}

function renderTournament() {
  const t = shown, me = myPid(), game = gameById(t.game), name = id => isGone(id) ? tx("Deleted player") : shownName((t.players.find(p => p.id === id) || {}).name) || "—";
  const mine = t.players.some(p => p.id === me), owner = t.owner === me;
  $("t-title").textContent = cupName(t.name);
  const out = [el("p", "note", [mixed(t) ? tx("{n} games, a random one each round", { n: gamesOf(t).length }) : game.name, tr(FORMATS[t.format].name), tx("code {code}", { code: t.code })].join(" · "))];
  const buttons = el("div", "row");
  const button = (label, onClick, cls = "small") => { const b = el("button", cls, label); b.addEventListener("click", onClick); buttons.append(b); return b; };

  if (t.phase === "open") {
    out.push(el("p", "", tx("Waiting to start. {n} joined: {names}.", { n: t.players.length, names: t.players.map(p => shownName(p.name)).join(", ") })));
    if (!mine) button(tx("Join"), () => act("join"));
    else if (!owner) button(tx("Leave"), () => act("leave"), "ghost small");
    if (owner) button(tx("Start"), () => act("start")).disabled = t.players.length < 2;
  }
  const m = me && matchOf(t, me);
  if (m) {
    const other = name(m.players.find(id => id !== me)), hosting = m.players[0] === me;
    out.push(el("p", "", mixed(t) ? tx("Your round {n} match is {game} against {name}.", { n: m.round, game: gameById(matchGame(t, m)).name, name: other })
      : tx("Your {round} match is against {name}.", { round: roundName(t, m.round).toLowerCase(), name: other })));
    if (hosting) button(m.room ? tx("Open your match room again") : tx("Open your match room"), () => playMatch(t, m));
    else if (m.room) button(tx("Join {name}'s room", { name: other }), () => { closeSheet(); joinGame(m.room); });
    else button(tx("Waiting for {name} to open the room…", { name: other }), () => {}).disabled = true;
  }
  const won = champion(t);
  if (won) out.push(el("p", "t-champion", "🏆 " + tx("{name} won the tournament.", { name: name(won) })));
  if (owner && t.phase !== "done") button(tx("Cancel the tournament"), () => act("cancel"), "ghost small");
  if (buttons.children.length) out.push(buttons);
  if (mixed(t)) out.push(...gamePicker(t, owner && t.phase === "open"));

  if (t.phase !== "open" && t.format !== "knockout") {
    const table = el("ol", "t-standings");
    table.append(...standings(t).map(r => {
      const li = el("li", r.id === me ? "you" : ""), who = el("button", "rt-name link", shownName(r.name));
      who.type = "button";
      who.onclick = () => openPlayer(r.id, r.name);
      li.append(who, el("span", "rt-r", String(r.points)), el("span", "rt-n", tx("{n} played", { n: r.played })));
      return li;
    }));
    out.push(el("label", "", tx("Standings")), table);
  }
  const rounds = el("div", "t-rounds" + (t.format === "knockout" ? " bracket" : ""));
  for (let r = 1; r <= t.round; r++) {
    const col = el("div", "t-round");
    col.append(el("label", "", roundName(t, r)), ...t.matches.filter(x => x.round === r).map(x => {
      const box = el("div", "t-match" + (x.players.includes(me) ? " you" : ""));
      for (const id of x.players) box.append(el("span", "t-p" + (x.winner === id ? " won" : x.winner && x.winner !== "draw" ? " lost" : ""), id ? name(id) : tx("bye")));
      if (x.winner === "draw") box.append(el("span", "t-note", tx("draw##result")));
      else if (!x.winner) box.append(el("span", "t-note", x.room ? tx("room {code}", { code: x.room }) : tx("to play")));
      return box;
    }));
    rounds.append(col);
  }
  if (t.round) out.push(rounds);
  $("t-body").replaceChildren(...out);
}

// A mixed tournament's games: chips its owner can switch on and off until it starts (two at least).
function gamePicker(t, editing) {
  const on = new Set(gamesOf(t)), list = el("div", "t-games");
  for (const game of editing ? GAMES.filter(playable) : gamesOf(t).map(gameById)) {
    const chip = el(editing ? "button" : "span", "t-game" + (on.has(game.id) ? " on" : ""));
    chip.append(gameIcon(game), el("span", "", game.name));
    if (editing) {
      chip.type = "button";
      chip.setAttribute("aria-pressed", on.has(game.id));
      chip.disabled = on.has(game.id) && on.size <= 2;
      chip.addEventListener("click", () => act("games", { games: GAMES.filter(g => on.has(g.id) !== (g.id === game.id)).map(g => g.id) }));
    }
    list.append(chip);
  }
  return [el("label", "", editing ? tx("Games ({n}): tap to leave one out or put it back", { n: on.size }) : tx("Games ({n})", { n: on.size })), list];
}

// This player hosts the match: a room for it, whose code goes to the server once it's open online.
async function playMatch(t, m) {
  closeSheet();
  if (!await createGame(matchGame(t, m), { t: t.code, m: m.id })) return;
  const start = Date.now(), code = t.code, wait = setInterval(() => {
    const room = state.room;
    if (!room || !room.match || room.match.t !== code || Date.now() - start > 60e3) { clearInterval(wait); return; }
    if (!state.hostOpened) return;
    clearInterval(wait);
    api(`/tournaments/${code}`, { ...auth(), do: "room", match: m.id, room: room.code }).catch(() => {});
  }, 500);
}

// Wiring, once.
$("t-format").replaceChildren(...Object.entries(FORMATS).map(([id, f]) => { const o = el("option", "", tr(f.name)); o.value = id; return o; }));
onLanguage(() => {
  for (const o of $("t-format").options) o.textContent = tr(FORMATS[o.value].name);
  if (shown && sheetOpen("tournament")) renderTournament();
});
$("t-format").value = store.get("gh-format") || "knockout";
$("t-format").addEventListener("change", () => store.set("gh-format", $("t-format").value));
$("t-mix").value = store.get("gh-mix") || "one";
$("t-mix").addEventListener("change", () => { store.set("gh-mix", $("t-mix").value); refreshClub(); });
$("ratings-pool").addEventListener("click", e => {
  const b = e.target.closest("[data-pool]");
  if (b) { store.set("gh-board", b.dataset.pool === "all" ? ALL : ""); refreshClub(); }
});
$("my-profile").addEventListener("click", async () => {
  if (!auth()) await signIn(myName());
  if (myPid()) openPlayer(myPid(), myName());
});
$("t-new").addEventListener("click", newTournament);
onSheet("tournament", {
  open() { clearInterval(timer); timer = setInterval(() => reload(), EVERY); },
  close() { clearInterval(timer); shown = null; },
});
