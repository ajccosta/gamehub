// The feedback sheet: a player's idea, problem or comment about the hub or a game, sent to the matchmaking
// server (relay/feedback.cjs), which keeps it for the hub's owner to read and shows it on the
// home page if they approve it (tries-owner.js). What a note may hold is in feedback-rules.js. What was typed stays in this browser until it has been sent.
import { $, el, store } from "./utils.js";
import { api } from "./profile.js";
import { state } from "./state.js";
import { GAMES, gameById } from "./games/index.js";
import { onSheet, openSheet } from "./sheets.js";
import { KINDS, MAX_TEXT, KEEP_DAYS, NEWER, clean, oneLine, isNoteId } from "./feedback-rules.js";
import { t, tr, msg, num, language, onLanguage } from "./i18n.js";

const KEY = "gh-feedback";
const here = () => state.room ? state.room.gameId : "";   // the game being played or set up; "" is the hub
// about: the note on the home page it answers (tries.js), if any; title: what that one is called.
const blank = () => ({ kind: KINDS[0].id, game: here(), text: "", about: "", title: "" });
const saved = (() => { try { return JSON.parse(store.get(KEY)); } catch { return null; } })();
let draft = blank(), named = false, sending = false, sent = false, line = "";
if (saved && typeof saved.text === "string" && saved.text) {
  draft.text = saved.text;
  if (KINDS.some(k => k.id === saved.kind)) draft.kind = saved.kind;
  draft.game = GAMES.some(g => g.id === saved.game) ? saved.game : "";
  if (isNoteId(saved.about) && typeof saved.title === "string") Object.assign(draft, { about: saved.about, title: saved.title });
}
const keep = () => store.set(KEY, draft.text ? JSON.stringify(draft) : "");

// Why a note wasn't taken, by the server's answer; anything else is WHY.other.
const WHY = {
  413: msg("That's too long. Shorten it a little and send it again."),
  429: msg("That's a lot of notes for now. What you wrote is kept here: try again later."),
  offline: msg("You're offline. What you wrote is kept here: send it when you're back online."),
  other: msg("Couldn't send it. What you wrote is kept here: try again later."),
};

// Opens the form for a note on the home page. What was being written stays, now about that note.
export function feedbackAbout(n, title) {
  if (!sending) { sent = false; Object.assign(draft, { about: n.id, title, game: n.game || "" }); keep(); }
  openSheet("feedback");
}

// A server older than the hub doesn't know all of a note's fields: by its answer, the ones to go without.
const WITHOUT = { 400: NEWER, 422: ["game"] };
const post = note => api("/feedback", note).catch(e => {
  const drop = (WITHOUT[e.status] || []).filter(k => k in note);
  if (!drop.length) throw e;
  return post(Object.fromEntries(Object.entries(note).filter(([k]) => !drop.includes(k))));
});

async function send() {
  const text = clean(draft.text), name = oneLine($("name").value);
  if (sending || !text || text.length > MAX_TEXT) return;
  const note = { kind: draft.kind, text, lang: language(), ...(draft.game && { game: draft.game }), ...(draft.about && { about: draft.about }), may: "public", ...(named && name && { name }) };
  sending = true; line = ""; update();
  try {
    await post(note);
    draft = blank(); named = false; sent = true; keep();
  } catch (e) {
    line = WHY[e.status] || (navigator.onLine === false ? WHY.offline : WHY.other);
  }
  sending = false;
  render();
  if (sent) $("feedback-again").focus({ preventScroll: true });
}

const field = (label, id, input) => {
  const f = el("div", "field"), l = el("label", null, label);
  l.htmlFor = input.id = id;
  f.append(l, input);
  return f;
};
function render() {
  const form = $("feedback-form"), name = oneLine($("name").value);
  if (sent) {
    const again = el("button", "ghost", t("Write another"));
    again.type = "button"; again.id = "feedback-again";
    again.onclick = () => { sent = false; render(); $("feedback-text").focus(); };
    form.replaceChildren(again);
    return update();
  }
  const kinds = el("div", "seg");
  kinds.setAttribute("role", "group");
  kinds.setAttribute("aria-label", t("Kind of note"));
  for (const k of KINDS) {
    const b = el("button", "ghost small", t(k.name));
    b.type = "button"; b.dataset.kind = k.id;
    b.onclick = () => { draft.kind = k.id; keep(); update(); };
    kinds.append(b);
  }
  const about = el("select"), games = GAMES.some(g => g.id === draft.game) || !draft.game ? GAMES : [gameById(draft.game), ...GAMES];
  about.append(new Option(t("The hub in general"), ""), ...games.map(g => new Option(g.name, g.id)));
  about.value = draft.game;
  about.onchange = () => { draft.game = about.value; keep(); };
  // Typing past the limit is allowed, and said, so a long paste isn't cut without a word.
  const text = el("textarea");
  text.rows = 5; text.value = draft.text;
  text.oninput = () => { draft.text = text.value; line = ""; keep(); update(); };
  const box = field(t("Your note"), "feedback-text", text), count = el("p", "note");
  count.id = "feedback-count";
  text.setAttribute("aria-describedby", count.id);
  box.append(count);
  const note = el("p", "row feedback-note");
  if (draft.about) {
    const off = el("button", "ghost small", t("Not about this"));
    off.type = "button";
    off.onclick = () => { draft.about = draft.title = ""; keep(); render(); $("feedback-text").focus(); };
    note.append(el("b", null, t("About the note “{note}”", { note: tr(draft.title) })), off);
  }
  form.replaceChildren(...draft.about ? [note] : [], kinds, field(t("About"), "feedback-about", about), box);
  if (name) {
    const l = el("label", "check"), c = el("input");
    c.type = "checkbox"; c.checked = named; c.onchange = () => { named = c.checked; };
    l.append(c, el("span", null, t("Add my name, {name}", { name })));
    form.append(l);
  }
  const go = el("button");
  go.type = "submit"; go.id = "feedback-send";
  form.append(el("p", "note", t("If the hub's owner approves it, your note may be shown to everyone on the home page, without your name and perhaps reworded. Until then only the owner can read it.")),
    el("p", "note", t("Please leave out personal details. We keep the note, what it's about, the hub's language and the day for up to {n} days, then delete them; one shown on the home page stays there until it's taken down. We don't keep your network address with it.", { n: num(KEEP_DAYS) })
    + (name ? " " + t("Your name goes only if you tick the box.") : "")), go);
  update();
}
// What changes while typing and sending, without touching the field being typed in.
function update() {
  const said = $("feedback-status"), text = sent ? t("Sent. Thank you!") : tr(line);
  if (said.textContent !== text) said.textContent = text;
  said.className = sent ? "feedback-sent" : "error";
  said.hidden = !text;
  if (sent) return;
  const n = clean(draft.text).length, over = n > MAX_TEXT, count = $("feedback-count"), go = $("feedback-send");
  count.textContent = over ? t("{n} of {max} characters: too long", { n: num(n), max: num(MAX_TEXT) }) : t("{n} of {max} characters", { n: num(n), max: num(MAX_TEXT) });
  count.className = over ? "error" : "note";
  $("feedback-text").setAttribute("aria-invalid", over);
  for (const b of $("feedback-form").querySelectorAll("[data-kind]")) {
    b.classList.toggle("on", b.dataset.kind === draft.kind);
    b.setAttribute("aria-pressed", b.dataset.kind === draft.kind);
  }
  for (const e of $("feedback-form").elements) e.disabled = sending;
  go.textContent = sending ? t("Sending…") : t("Send");
  go.disabled = sending || !n || over;
}

$("feedback-form").addEventListener("submit", e => { e.preventDefault(); send(); });
onLanguage(() => { if (!$("feedback").hidden) render(); });
onSheet("feedback", { open() {
  if (!sending) { sent = false; if (!draft.text && !draft.about) draft.game = here(); }
  render();
  if (matchMedia("(pointer: fine)").matches && !sending) $("feedback-text").focus();
} });
