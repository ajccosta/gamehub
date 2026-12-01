// Everything the hub draws: home (game picker), lobby, the player strip around a game, chat and results.
// The game's own board is drawn by its module's `view` (see games/index.js).
import { GAMES, gameById } from "./games/index.js";
import { describeSettings } from "./settings.js";
import { state } from "./state.js";
import { $, el, store } from "./utils.js";
import { pickGame, setSetting, kick, knockOut } from "./host.js";
import { sendAction } from "./client.js";

export function myName() {
  const n = $("name").value.trim().slice(0, 16) || "Player";
  store.set("gh-name", n);
  return n;
}
export function homeError(msg) { $("home-error").textContent = msg; $("home-error").hidden = !msg; }
export function show(screen) {
  for (const id of ["home", "lobby", "game"]) $(id).hidden = id !== screen;
  $("chat").hidden = screen === "home";
}
export function setNetNote(t) { $("net-note").textContent = t; }

export function receive(room, mine) {
  const was = state.room;
  if (!was || was.phase !== "game" || room.phase !== "game") state.resultDismissed = false;
  state.room = room;
  state.mine = mine;
  render();
}

export function render() {
  const room = state.room;
  if (!room) return;
  $("hdr-code").textContent = state.role === "host" && !state.peer ? "" : room.code;
  renderChat();
  if (room.phase === "lobby") { renderLobby(); show("lobby"); $("result").hidden = true; }
  else { show("game"); renderGame(); }
}

// One card per game. On the home screen they pick what "Create room" makes; in the lobby the host
// switches the room's game with them.
function gameCards(box, selected, onPick, interactive = true) {
  box.replaceChildren(...GAMES.map(g => {
    const b = el(interactive ? "button" : "div", "game-card" + (g.id === selected ? " on" : ""));
    if (interactive) { b.type = "button"; b.addEventListener("click", () => onPick(g.id)); b.setAttribute("aria-pressed", g.id === selected); }
    b.append(el("span", "gc-emoji", g.emoji), el("span", "gc-name", g.name), el("span", "gc-tag", g.tagline),
      el("span", "gc-players", g.minPlayers === g.maxPlayers ? `${g.minPlayers} players` : `${g.minPlayers}–${g.maxPlayers} players`));
    return b;
  }));
}
function rulesList(box, game) {
  box.replaceChildren(...game.rules.map(r => { const li = el("li"); li.innerHTML = r; return li; }));
}

export function renderHome() {
  const picked = gameById(state.pickedGame || store.get("gh-game"));
  state.pickedGame = picked.id;
  gameCards($("home-games"), picked.id, id => { state.pickedGame = id; store.set("gh-game", id); renderHome(); });
  $("create").textContent = `Create room · ${picked.name}`;
  $("home-rules-title").textContent = `How to play ${picked.name}`;
  rulesList($("home-rules"), picked);
}

function renderLobby() {
  const room = state.room, mine = state.mine, game = gameById(room.gameId);
  const host = state.role === "host";
  $("lobby-code").textContent = room.code;
  $("share").hidden = host && !state.peer;
  $("net-note").hidden = !host;
  $("host-controls").hidden = !host;
  $("wait-note").hidden = host;
  gameCards($("lobby-games"), game.id, pickGame, host);
  $("lobby-rules-title").textContent = `How to play ${game.name}`;
  rulesList($("lobby-rules"), game);
  $("seat-count").textContent = `Players (${room.seats.length}/${game.maxPlayers})`;
  $("seats").replaceChildren(...room.seats.map((s, i) => {
    const li = el("li", "seat");
    const host_ = s.ctrl === "host";
    const tag = !mine.includes(i) ? (host_ ? "host" : "") : s.ctrl.startsWith("local-") ? "this device" : host_ ? "you · host" : "you";
    li.append(swatch(s.color), el("span", "seat-name", s.name), el("span", "tag", tag));
    if (host && s.ctrl !== "host") {
      const b = el("button", "ghost small danger", "Remove");
      b.addEventListener("click", () => kick(s.ctrl));
      li.append(b);
    }
    return li;
  }));
  const st = room.settings[game.id];
  $("lobby-info").textContent = host ? "" : [game.name, describeSettings(game.settings, st, room.seats.length)].filter(Boolean).join(" · ");
  if (host) {
    renderSettings(game, st);
    const n = room.seats.length, full = n >= game.maxPlayers;
    $("add-local-row").hidden = full;
    $("start").disabled = n < game.minPlayers || n > game.maxPlayers;
    $("start").textContent = n < game.minPlayers ? `Need at least ${game.minPlayers} players`
      : n > game.maxPlayers ? `${game.name} takes at most ${game.maxPlayers}` : `Start ${game.name} · ${n} player${n > 1 ? "s" : ""}`;
  }
}

// One labelled select per settings entry, updated in place (so an open dropdown survives a re-render).
function renderSettings(game, st) {
  const box = $("settings"), n = state.room.seats.length;
  if (box.dataset.game !== game.id) { box.dataset.game = game.id; box.replaceChildren(); }
  for (const d of game.settings) {
    let field = document.getElementById("setf-" + d.key);
    if (!field) {
      field = el("div", "field"); field.id = "setf-" + d.key;
      const lb = el("label", null, d.label); lb.htmlFor = "set-" + d.key;
      const sel = el("select"); sel.id = "set-" + d.key;
      sel.addEventListener("change", () => setSetting(d.key, Number(sel.value)));
      field.append(lb, sel);
      box.append(field);
    }
    const sel = field.querySelector("select"), opts = d.options(n);
    const sig = opts.map(o => o.join("=")).join("|");
    if (sel.dataset.sig !== sig) {
      sel.dataset.sig = sig;
      sel.replaceChildren(...opts.map(([v, t]) => { const o = el("option", null, t); o.value = v; return o; }));
    }
    sel.value = String(st[d.key]);
    field.hidden = !!(d.hidden && d.hidden(st));
  }
}

function swatch(color) { const s = el("span", "swatch"); s.style.background = color; return s; }

// "You" only makes sense when this device drives a single seat; with several it's pass-and-play.
export function isYou(i) { return state.mine.length === 1 && state.mine[0] === i; }

let mounted = null; // {id, el} of the game view currently in #stage
function renderGame() {
  const room = state.room, g = room.game, game = gameById(room.gameId), mine = state.mine;
  const turn = game.turnOf(g), res = game.result(g);
  $("chips").replaceChildren(...room.seats.map((seat, i) => {
    const out = g.players && g.players[i] && g.players[i].out;
    const d = el("div", "chip" + (i === turn && !res ? " turn" : "") + (out ? " out" : "") + (!seat.online && !out ? " off" : ""));
    d.style.setProperty("--c", seat.color);
    d.append(swatch(seat.color), el("span", "nm", seat.name + (isYou(i) ? " (you)" : "")));
    const sc = game.score(g, i);
    if (sc !== "") d.append(el("span", "ct", sc));
    return d;
  }));
  $("info").textContent = [game.name, describeSettings(game.settings, room.settings[game.id], room.seats.length)].filter(Boolean).join(" · ");
  const ctx = {
    mine, seats: room.seats, you: isYou,
    act: action => { const t = game.turnOf(state.room.game); if (mine.includes(t)) sendAction(t, action); },
  };
  const st = $("status");
  st.replaceChildren();
  if (turn >= 0 && !res) st.append(swatch(room.seats[turn].color));
  const offline = turn >= 0 && !res && room.seats[turn] && !room.seats[turn].online;
  st.append(game.status(g, ctx) + (offline ? " (offline)" : ""));
  if (!mounted || mounted.id !== game.id) {
    const stage = $("stage");
    stage.replaceChildren();
    game.view.mount(stage, ctx);
    mounted = { id: game.id };
  }
  game.view.render(g, ctx);
  const rt = $("remove-turn");
  rt.hidden = !(state.role === "host" && offline);
  rt.textContent = offline ? `Remove ${room.seats[turn].name}` : "Remove player";
  rt.onclick = () => confirmTap(rt, "Tap again to remove", () => knockOut(turn));
  renderResult(game, g, res);
}

function renderResult(game, g, res) {
  $("result").hidden = !res || state.resultDismissed;
  if (!res) return;
  const seats = state.room.seats, w = res.winners;
  $("result-swatches").replaceChildren(...(w.length ? w : [-1]).map(i => { const s = el("div", "win-blob"); s.style.setProperty("--c", seats[i] ? seats[i].color : "var(--line)"); return s; }));
  $("result-title").textContent = res.title || (!w.length ? "Nobody is left."
    : w.length === 1 ? (isYou(w[0]) ? "You win!" : `${seats[w[0]].name} wins!`)
    : `${w.map(i => seats[i].name).join(" & ")} tie!`);
  $("result-lines").replaceChildren(...(res.lines || []).map(t => el("li", null, t)));
  $("again").hidden = state.role !== "host";
  $("again-note").hidden = state.role === "host";
}

// A button that needs a second tap within 3 s; the first tap shows `prompt`.
export function confirmTap(btn, prompt, action) {
  if (btn.dataset.confirm !== "1") {
    const was = btn.textContent;
    btn.dataset.confirm = "1"; btn.textContent = prompt;
    setTimeout(() => { if (btn.dataset.confirm === "1") { btn.dataset.confirm = ""; btn.textContent = was; } }, 3000);
    return;
  }
  btn.dataset.confirm = "";
  action();
}

let chatSeen = 0;
function renderChat() {
  const list = $("chat-log"), chat = state.room.chat || [];
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 30;
  list.replaceChildren(...chat.map(m => {
    const li = el("li");
    const who = el("b", null, m.name + " ");
    who.style.color = m.color || "inherit";
    li.append(who, m.text);
    return li;
  }));
  if (atBottom || chat.length !== chatSeen) list.scrollTop = list.scrollHeight;
  const unread = $("chat").open ? 0 : Math.max(0, chat.length - chatSeen);
  if ($("chat").open) chatSeen = chat.length;
  $("chat-count").textContent = unread ? String(unread) : "";
}
export function markChatRead() { chatSeen = (state.room && state.room.chat || []).length; $("chat-count").textContent = ""; }
