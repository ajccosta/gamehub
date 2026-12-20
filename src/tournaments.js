// Tournaments and the leaderboard on the home screen, kept by the matchmaking server (profile.js has
// the calls, league.js the rules). Matches are ordinary rooms: a match's first player opens one and
// tells the server its code, the other joins it, and the host reports how it ended like any game.
// Everything here stays hidden while the server has no tournaments (an older one).
import { FORMATS, matchOf, standings, champion } from "./league.js";
import { api, auth, myPid, signIn } from "./profile.js";
import { createGame } from "./host.js";
import { joinGame } from "./client.js";
import { myName, homeError } from "./ui.js";
import { openSheet, closeSheet, onSheet, sheetOpen } from "./sheets.js";
import { gameById } from "./games/index.js";
import { state } from "./state.js";
import { $, el, store } from "./utils.js";

const EVERY = 5000;
let shown = null;   // the tournament open in its sheet
let timer = 0;

// Every match is two players, so only games two can play.
const playable = game => game.minPlayers <= 2;

// Called with the open rooms' refresh while the home screen shows.
export async function refreshClub() {
  let list = null, board = null;
  const game = gameById(state.pickedGame);
  try { [list, board] = await Promise.all([api("/tournaments"), api(`/ratings?game=${game.id}`)]); } catch {}
  $("club").hidden = !list;
  if (!list) return;
  renderList(list);
  renderBoard(game, board || []);
}

function renderList(list) {
  $("tournaments-note").hidden = list.length > 0;
  $("tournaments").replaceChildren(...list.map(t => {
    const game = gameById(t.game), li = el("li", "open-room"), icon = el("span", "gc-emoji"), what = el("span", "or-what");
    if (game.icon) icon.innerHTML = game.icon; else icon.textContent = game.emoji;
    what.append(el("span", "or-game", t.name), el("span", "or-info",
      [game.name, FORMATS[t.format] ? FORMATS[t.format].name : t.format, `${t.players} ${t.players === 1 ? "player" : "players"}`,
        { open: "open to join", play: "playing", done: "finished" }[t.phase]].join(" · ")));
    const b = el("button", "ghost small", "View");
    b.addEventListener("click", () => openTournament(t.code));
    li.append(icon, what, b);
    return li;
  }));
  const game = gameById(state.pickedGame);
  $("t-new").textContent = `New ${game.name} tournament`;
  $("t-new").disabled = !playable(game);
  $("t-new-note").hidden = playable(game);
  $("t-new-note").textContent = `${game.name} needs more than two players, and tournament matches are one on one.`;
}

function renderBoard(game, board) {
  $("ratings-title").textContent = `Leaderboard · ${game.name}`;
  $("ratings-note").hidden = board.length > 0;
  $("ratings").replaceChildren(...board.slice(0, 20).map(r => {
    const li = el("li", r.id === myPid() ? "you" : "");
    li.append(el("span", "rt-name", r.name), el("span", "rt-r", String(r.r)), el("span", "rt-n", `${r.n} ${r.n === 1 ? "game" : "games"}`));
    return li;
  }));
}

async function newTournament() {
  homeError("");
  const game = gameById(state.pickedGame);
  if (!auth()) await signIn(myName());
  if (!auth()) { homeError("Couldn't reach the matchmaking server."); return; }
  try {
    const t = await api("/tournaments", { ...auth(), name: `${myName()}'s ${game.name} cup`, game: game.id, format: $("t-format").value });
    openTournament(t.code, t);
  } catch { homeError("Couldn't make the tournament. Try again in a moment."); }
}

export async function openTournament(code, t) {
  shown = t || null;
  if (shown) renderTournament(); else $("t-body").replaceChildren(el("p", "note", "Loading…"));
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

const ROUND_NAMES = ["Final", "Semi-finals", "Quarter-finals"];
function roundName(t, r) {
  if (t.format !== "knockout") return `Round ${r}`;
  let size = 1;
  while (size < t.order.length) size *= 2;
  return ROUND_NAMES[Math.log2(size) - r] || `Round ${r}`;
}

function renderTournament() {
  const t = shown, me = myPid(), game = gameById(t.game), name = id => (t.players.find(p => p.id === id) || {}).name || "—";
  const mine = t.players.some(p => p.id === me), owner = t.owner === me;
  $("t-title").textContent = t.name;
  const out = [el("p", "note", [game.name, FORMATS[t.format].name, `code ${t.code}`].join(" · "))];
  const buttons = el("div", "row");
  const button = (label, onClick, cls = "small") => { const b = el("button", cls, label); b.addEventListener("click", onClick); buttons.append(b); return b; };

  if (t.phase === "open") {
    out.push(el("p", "", `Waiting to start. ${t.players.length} joined: ${t.players.map(p => p.name).join(", ")}.`));
    if (!mine) button("Join", () => act("join"));
    else if (!owner) button("Leave", () => act("leave"), "ghost small");
    if (owner) button("Start", () => act("start")).disabled = t.players.length < 2;
  }
  const m = me && matchOf(t, me);
  if (m) {
    const other = name(m.players.find(id => id !== me)), hosting = m.players[0] === me;
    out.push(el("p", "", `Your ${roundName(t, m.round).toLowerCase()} match is against ${other}.`));
    if (hosting) button(m.room ? "Open your match room again" : "Open your match room", () => playMatch(t, m));
    else if (m.room) button(`Join ${other}'s room`, () => { closeSheet(); joinGame(m.room); });
    else button(`Waiting for ${other} to open the room…`, () => {}).disabled = true;
  }
  const won = champion(t);
  if (won) out.push(el("p", "t-champion", `🏆 ${name(won)} won the tournament.`));
  if (owner && t.phase !== "done") button("Cancel the tournament", () => act("cancel"), "ghost small");
  if (buttons.children.length) out.push(buttons);

  if (t.phase !== "open" && t.format !== "knockout") {
    const table = el("ol", "t-standings");
    table.append(...standings(t).map(r => {
      const li = el("li", r.id === me ? "you" : "");
      li.append(el("span", "rt-name", r.name), el("span", "rt-r", String(r.points)), el("span", "rt-n", `${r.played} played`));
      return li;
    }));
    out.push(el("label", "", "Standings"), table);
  }
  const rounds = el("div", "t-rounds" + (t.format === "knockout" ? " bracket" : ""));
  for (let r = 1; r <= t.round; r++) {
    const col = el("div", "t-round");
    col.append(el("label", "", roundName(t, r)), ...t.matches.filter(x => x.round === r).map(x => {
      const box = el("div", "t-match" + (x.players.includes(me) ? " you" : ""));
      for (const id of x.players) box.append(el("span", "t-p" + (x.winner === id ? " won" : x.winner && x.winner !== "draw" ? " lost" : ""), id ? name(id) : "bye"));
      if (x.winner === "draw") box.append(el("span", "t-note", "draw"));
      else if (!x.winner) box.append(el("span", "t-note", x.room ? `room ${x.room}` : "to play"));
      return box;
    }));
    rounds.append(col);
  }
  if (t.round) out.push(rounds);
  $("t-body").replaceChildren(...out);
}

// This player hosts the match: a room for it, whose code goes to the server once it's open online.
function playMatch(t, m) {
  closeSheet();
  createGame(t.game, { t: t.code, m: m.id });
  const start = Date.now(), code = t.code, wait = setInterval(() => {
    const room = state.room;
    if (!room || !room.match || room.match.t !== code || Date.now() - start > 60e3) { clearInterval(wait); return; }
    if (!state.hostOpened) return;
    clearInterval(wait);
    api(`/tournaments/${code}`, { ...auth(), do: "room", match: m.id, room: room.code }).catch(() => {});
  }, 500);
}

// Wiring, once.
$("t-format").replaceChildren(...Object.entries(FORMATS).map(([id, f]) => { const o = el("option", "", f.name); o.value = id; return o; }));
$("t-format").value = store.get("gh-format") || "knockout";
$("t-format").addEventListener("change", () => store.set("gh-format", $("t-format").value));
$("t-new").addEventListener("click", newTournament);
onSheet("tournament", {
  open() { clearInterval(timer); timer = setInterval(() => reload(), EVERY); },
  close() { clearInterval(timer); shown = null; },
});
