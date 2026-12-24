// The feedback sheet: a player's idea, problem or comment about the hub or a game, sent to the matchmaking
// server (relay/feedback.cjs), which keeps it for the hub's owner to read. What a note may hold is in
// feedback-rules.js. What was typed stays in this browser until it has been sent.
import { $, el, store } from "./utils.js";
import { api } from "./profile.js";
import { state } from "./state.js";
import { GAMES, gameById } from "./games/index.js";
import { onSheet } from "./sheets.js";
import { KINDS, MAX_TEXT, KEEP_DAYS, clean, oneLine } from "./feedback-rules.js";
import { t, tr, msg, num, language, onLanguage } from "./i18n.js";

const KEY = "gh-feedback";
const here = () => state.room ? state.room.gameId : "";   // the game being played or set up; "" is the hub
const blank = () => ({ kind: KINDS[0].id, game: here(), text: "" });
const saved = (() => { try { return JSON.parse(store.get(KEY)); } catch { return null; } })();
let draft = blank(), named = false, sending = false, sent = false, line = "";
if (saved && typeof saved.text === "string" && saved.text) {
  draft.text = saved.text;
  if (KINDS.some(k => k.id === saved.kind)) draft.kind = saved.kind;
  draft.game = GAMES.some(g => g.id === saved.game) ? saved.game : "";
}
const keep = () => store.set(KEY, draft.text ? JSON.stringify(draft) : "");

// Why a note wasn't taken, by the server's answer; anything else is WHY.other.
const WHY = {
  413: msg("That's too long. Shorten it a little and send it again."),
  429: msg("That's a lot of notes for now. What you wrote is kept here: try again later."),
  offline: msg("You're offline. What you wrote is kept here: send it when you're back online."),
  other: msg("Couldn't send it. What you wrote is kept here: try again later."),
};

async function send() {
  const text = clean(draft.text), name = oneLine($("name").value);
  if (sending || !text || text.length > MAX_TEXT) return;
  const note = { kind: draft.kind, text, lang: language(), ...(draft.game && { game: draft.game }), ...(named && name && { name }) };
  sending = true; line = ""; update();
  try {
    // A server older than the game doesn't know it (422): the note still goes, without it.
    await api("/feedback", note).catch(e => {
      if (e.status !== 422) throw e;
      const { game, ...rest } = note;
      return api("/feedback", rest);
    });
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
  form.replaceChildren(kinds, field(t("About"), "feedback-about", about), box);
  if (name) {
    const l = el("label", "check"), c = el("input");
    c.type = "checkbox"; c.checked = named; c.onchange = () => { named = c.checked; };
    l.append(c, el("span", null, t("Add my name, {name}", { name })));
    form.append(l);
  }
  const go = el("button");
  go.type = "submit"; go.id = "feedback-send";
  form.append(el("p", "note", t("Please leave out personal details. We keep the note, what it's about, the hub's language and the day for up to {n} days, then delete them. We don't keep your network address with it.", { n: num(KEEP_DAYS) })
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
  if (!sending) { sent = false; if (!draft.text) draft.game = here(); }
  render();
  if (matchMedia("(pointer: fine)").matches && !sending) $("feedback-text").focus();
} });
