// The "Try this" note on the home page, and the sheet with all of them (tries.js has the notes). What
// players wrote is only ever set as text, never as HTML.
import { $, el } from "./utils.js";
import { api } from "./profile.js";
import { GAMES } from "./games/index.js";
import { gameIcon } from "./ui.js";
import { onSheet, sheetOpen } from "./sheets.js";
import { feedbackAbout } from "./feedback.js";
import { TRIES, SAID, readNotes, isTried, setTried } from "./tries.js";
import { LANGUAGES, t, tr, language, onLanguage } from "./i18n.js";

const known = { games: GAMES.map(g => g.id), langs: LANGUAGES.map(l => l.id) };
let players = [];   // the approved ones
const all = () => [...TRIES, ...players];
export const readAnswer = answer => readNotes(answer, known);
export function showPlayers(notes) { players = notes; render(); }
// What a note is called where only a line fits: ours by their title, a player's by how it starts.
export function nameOfNote(id) {
  const n = all().find(n => n.id === id);
  return !n ? t("a note that's gone") : n.title ? tr(n.title) : n.text.length > 40 ? n.text.slice(0, 40).trimEnd() + "…" : n.text;
}

export function noteHead(n) {
  const game = !n.title && GAMES.find(g => g.id === n.game), head = el("div", "try-head"), icon = el("span", "try-icon");
  if (game) icon.append(gameIcon(game)); else icon.innerHTML = n.icon || SAID;   // our own pictures
  const names = el("div");
  names.append(el("b", "try-title", n.title ? tr(n.title) : game ? game.name : t("The hub in general")));
  if (!n.title) names.append(el("span", "note", t("From a player")));
  head.append(icon, names);
  return head;
}
function noteText(n) {
  const p = el("p", "try-text", n.title ? tr(n.text) : n.text);
  if (n.lang && n.lang !== language()) p.lang = n.lang;
  return p;
}
function buttons(n, id) {
  const row = el("div", "row try-row"), done = isTried(n.id), b = el("button", done ? "ghost small" : "small", done ? t("Tried it") : t("I tried it"));
  b.type = "button"; b.dataset.tried = n.id;
  b.setAttribute("aria-pressed", done);
  b.onclick = () => {
    setTried(n.id, !done);
    render();
    const next = $(id).querySelector(`[data-tried="${n.id}"]`) || $(id).querySelector("button");   // keep the keyboard's place
    if (next) next.focus({ preventScroll: true });
  };
  const tell = el("button", "ghost small", t("Tell us how it went"));
  tell.type = "button";
  tell.onclick = () => feedbackAbout(n, nameOfNote(n.id));
  row.append(b, tell);
  return row;
}

function render() {
  const notes = all(), left = notes.filter(n => !isTried(n.id)), first = left[0], box = $("try-note");
  box.replaceChildren(...first ? [noteHead(first), noteText(first), buttons(first, "try-note")] : [el("p", "try-text", t("You've tried them all. Thank you!"))]);
  $("try-all").textContent = t("See all ({n})", { n: notes.length });
  if (sheetOpen("tries")) renderAll();
}
function renderAll() {
  $("tries-list").replaceChildren(...all().map(n => {
    const li = el("li", isTried(n.id) ? "try-note tried" : "try-note");
    li.append(noteHead(n), noteText(n), buttons(n, "tries-list"));
    return li;
  }));
}

let asked = 0;
async function load() {
  if (Date.now() - asked < 60e3) return;
  asked = Date.now();
  try { showPlayers(readAnswer(await api("/shown"))); } catch {}   // ours are there all the same
}
onLanguage(render);
onSheet("tries", { open() { renderAll(); load(); document.dispatchEvent(new Event("tries-open")); } });
render();
load();
