// The owner's panel: players' feedback waiting to be shown on the home page, and what is shown. The server
// decides who the owner is, on every request (relay/shown.cjs); here it only decides whether to show the button.
import { $, el, store } from "./utils.js";
import { api, auth, signedInWith } from "./profile.js";
import { confirmTap } from "./ui.js";
import { onSheet } from "./sheets.js";
import { KINDS, MAX_TEXT, clean } from "./feedback-rules.js";
import { noteHead, nameOfNote, readAnswer, showPlayers } from "./tries-box.js";
import { t, tr, msg, num, onLanguage } from "./i18n.js";

const KEY = "gh-owner";   // this browser was the owner's last time: look for waiting notes when the hub opens
const WHY = {
  gone: msg("That note was already dealt with."),
  full: msg("That's as many notes as fit. Take one down first."),
  other: msg("That didn't work. Try again in a moment."),
};
let has = null, busy = false, line = "";   // has: the server's last answer
const typed = new Map();   // note id -> its new wording, not sent yet

async function ask(what, more) {
  const me = auth();
  if (!me || !signedInWith()) return forget();
  const got = await api("/shown", { ...me, do: what, ...more }).catch(e => { if (e.status === 403) forget(); throw e; });
  has = { ...got, shown: readAnswer(got.shown) };
  store.set(KEY, "1");
  showPlayers(has.shown);
  mark();
}
function forget() { has = null; typed.clear(); store.set(KEY, ""); mark(); }
function mark() {
  for (const id of ["approve-btn", "approve-home"]) {
    const n = has ? has.waiting.length + has.more : 0, b = $(id);
    b.hidden = !has || (id === "approve-home" && !n);
    b.textContent = n ? t("{n} {n|note|notes} waiting for you", { n }) : t("Players' notes");
  }
}
export const lookIfOwner = () => { if (store.get(KEY)) ask("look").catch(() => {}); };
document.addEventListener("tries-open", () => ask("look").catch(() => {}));

async function act(what, id, more) {
  if (busy) return;
  busy = true; line = ""; update();
  try { await ask(what, { id, ...more }); typed.delete(id); }
  catch (e) {
    line = WHY[e.why] || WHY.other;
    if (e.why === "gone") await ask("look").catch(() => {});
  }
  busy = false;
  render();
}

function card(n, buttons, about) {
  const li = el("li", "try-note"), box = el("textarea");
  box.value = typed.has(n.id) ? typed.get(n.id) : n.text;
  box.rows = Math.min(8, 2 + Math.ceil(n.text.length / 45));
  box.lang = n.lang;
  box.setAttribute("aria-label", t("Wording"));
  const row = el("div", "row try-row"), all = buttons.map(([text, cls, needsText, sure, fn]) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.onclick = () => sure ? confirmTap(b, sure, () => fn(clean(box.value))) : fn(clean(box.value));
    row.append(b);
    return [b, needsText];
  });
  const check = () => { const c = clean(box.value), ok = c && c.length <= MAX_TEXT; for (const [b, needs] of all) b.disabled = busy || (needs && !ok); box.setAttribute("aria-invalid", !ok); };
  box.oninput = () => { typed.set(n.id, box.value); check(); };
  li.append(noteHead(n), ...about.map(a => el("p", "note", a)), box, row);
  check();
  return li;
}
const kindOf = n => { const k = KINDS.find(k => k.id === n.kind); return k ? t(k.name) : ""; };
function render() {
  if (!has) { $("approve-waiting").replaceChildren(); $("approve-shown").replaceChildren(); return update(); }
  $("approve-waiting").replaceChildren(...has.waiting.map(n => card(n, [
    [t("Show it"), "small", true, t("Everyone will see it. Tap again"), text => act("approve", n.id, { text })],
    [t("Decline"), "ghost small danger", false, t("Tap again"), () => act("decline", n.id)],
  ], [
    [n.day, kindOf(n), n.about && t("about “{note}”", { note: nameOfNote(n.about) })].filter(Boolean).join(" · "),
    n.name && t("Signed {name}. The name is never shown.", { name: n.name }),
    n.may !== "public" && t("Sent before the form said notes could be shown, so it was meant as private."),
  ].filter(Boolean))));
  $("approve-shown").replaceChildren(...has.shown.map(n => card(n, [
    [t("Save"), "small", true, "", text => act("edit", n.id, { text })],
    [t("Take down"), "ghost small danger", false, t("Tap again"), () => act("down", n.id)],
  ], [])));
  update();
}
function update() {
  $("approve-none").hidden = !has || has.waiting.length > 0;
  $("approve-more").hidden = !has || !has.more;
  $("approve-more").textContent = has ? t("And {n} older ones.", { n: num(has.more) }) : "";
  $("approve-shown-title").hidden = !has || !has.shown.length;
  const text = !has && !busy ? t("Only the hub's owner can open this.") : tr(line);
  $("approve-status").textContent = text;
  $("approve-status").hidden = !text;
  if (busy) for (const b of $("approve").querySelectorAll(".try-row button")) b.disabled = true;
}
onLanguage(() => { mark(); render(); });
onSheet("approve", { open() { line = ""; if (!signedInWith()) forget(); render(); ask("look").catch(e => { if (e.status !== 403) line = WHY.other; }).then(render); } });
