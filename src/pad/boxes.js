// What a controller needs a box of its own for: a list to pick from (a <select>'s own list can't be opened or
// moved in by a page) and a keyboard to write with. Both are plain buttons, so the highlight works in them, and
// so do a mouse and a finger.
import { el } from "../utils.js";
import { t } from "../i18n.js";

function box(cls, title) {
  const d = el("dialog", "pad-box " + cls);
  d.append(el("h2", null, title));
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  return d;
}
const button = (text, cls, on) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", on); return b; };
const tell = (field, ...types) => { for (const type of types) field.dispatchEvent(new Event(type, { bubbles: true })); };
const nameOf = field => field.getAttribute("aria-label") || field.labels && field.labels[0] && field.labels[0].textContent.trim().split("\n")[0] || field.placeholder || field.title || "";

// The choices of a <select>, one button each.
export function listFor(select) {
  const d = box("pad-list", nameOf(select));
  const put = (o, to) => {
    const b = button(o.textContent, "ghost" + (o.selected ? " on" : ""), () => { d.close(); if (select.value !== o.value) { select.value = o.value; tell(select, "input", "change"); } });
    b.disabled = o.disabled;
    if (o.selected) b.dataset.first = "";
    to.append(b);
  };
  const list = el("div", "pad-options");
  for (const o of select.children) {
    if (o.localName !== "optgroup") { put(o, list); continue; }
    list.append(el("h3", null, o.label));
    for (const x of o.children) put(x, list);
  }
  d.append(list);
  d.showModal();
}

// A slider, one step or a twentieth of its way at a time, whichever is more.
export function slide(range, way) {
  const min = +range.min || 0, max = range.max === "" ? 100 : +range.max, step = +range.step || 1;
  const by = Math.max(step, Math.round((max - min) / 20 / step) * step), was = range.value;
  range.value = Math.min(max, Math.max(min, +range.value + way * by));
  if (range.value !== was) tell(range, "input", "change");
}

// The keyboard: a table of its pages, a row a string. A field that takes only some characters gets them checked
// by its own `input` listener, as when typing.
const PAGES = [
  ["abc", ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm-'"]],
  ["áçõ", ["áàâãäéèêë", "íìîïóòôõö", "úùûüçñßæø", "ºª«»¿¡œå"]],
  ["?!#", ["1234567890", ".,;:?!…\"'", "@#&%€$+=*/", "()[]{}<>_-~"]],
];
export const TYPED = { x: "back", y: "space", l1: "caps", r1: "page", start: "done" };   // buttons that type without going to the key
let open = null;   // {act, field, box}
export const typing = () => !!open;
export const typeKey = what => open && open.act(what);
// The game may take the field away while somebody writes (the round ended, the answer was right): the keyboard goes too.
export function keepTyping() {
  if (open && (!open.field.getClientRects().length || open.field.disabled || open.field.readOnly)) open.box.close();
}

export function writeIn(field) {
  const editable = field.isContentEditable, d = box("pad-keys", nameOf(field));
  let text = editable ? field.textContent : field.value, page = 0, caps = false;
  const max = field.maxLength > 0 ? field.maxLength : Infinity, secret = field.type === "password";
  const shown = el("output", "pad-text"), keys = el("div", "pad-rows");
  const say = () => { shown.textContent = (secret ? "•".repeat(text.length) : text) || " "; shown.classList.toggle("empty", !text); };
  const add = c => { if ([...text].length < max) text += c; say(); };
  const act = what => ({
    back() { text = [...text].slice(0, -1).join(""); say(); }, space() { add(" "); },
    caps() { caps = !caps; draw(); }, page() { page = (page + 1) % PAGES.length; draw(); }, done,
  })[what]();
  function done() {
    d.close();
    if (!field.isConnected) return;
    if (editable) field.textContent = text; else field.value = text;
    tell(field, "input", "change");
  }
  function draw() {
    keys.replaceChildren(...PAGES[page][1].map(row => {
      const line = el("div", "pad-row");
      for (const c of row) { const s = caps ? c.toUpperCase() : c; line.append(button(s, "ghost", () => add(s))); }
      return line;
    }));
    const more = el("div", "pad-row wide"), b = (what, words) => { const x = button(words, "ghost", () => act(what)); x.dataset.types = what; more.append(x); };
    b("caps", caps ? "abc" : "ABC"); b("page", PAGES[(page + 1) % PAGES.length][0]); b("space", t("Space")); b("back", t("Delete")); b("done", t("Done"));
    keys.append(more);
  }
  d.append(shown, keys);
  say(); draw();
  open = { act, field, box: d };
  d.addEventListener("close", () => { open = null; });
  d.showModal();
}
