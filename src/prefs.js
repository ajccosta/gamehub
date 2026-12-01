// This device's own preferences (the ⚙ sheet), kept in this browser. One table: the sheet, saving and
// applying all read it, so a new preference is one more entry.
//   key, label, hint (optional), choices: [[value, text]], def: the default value
//   apply(value): makes it take effect; runs at start and on every change
//   get/set (optional): for a preference that's kept somewhere else
import { $, el, store } from "./utils.js";
import { facingOn } from "./facing.js";
import { toggleFacing } from "./ui.js";

const root = document.documentElement;
export const PREFS = [
  { key: "ui", label: "Text and buttons", hint: "Everything around the board. Bigger is handy on a tablet.",
    choices: [[0.85, "Small"], [1, "Normal"], [1.2, "Large"], [1.45, "Huge"]], def: 1,
    apply: v => root.style.setProperty("--ui", v) },
  { key: "theme", label: "Colours", choices: [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], def: "auto",
    apply: v => { if (v === "auto") delete root.dataset.theme; else root.dataset.theme = v; } },
  { key: "facing", label: "Face player", hint: "With several players on this device, turn the screen toward whoever's turn it is.",
    choices: [[true, "On"], [false, "Off"]], get: facingOn, set: on => toggleFacing(on) },
];

const KEY = "gh-prefs";
const saved = (() => { try { return JSON.parse(store.get(KEY)) || {}; } catch { return {}; } })();
const byKey = k => PREFS.find(p => p.key === k);

export function pref(key) {
  const p = byKey(key);
  if (p.get) return p.get();
  return p.choices.some(([v]) => v === saved[key]) ? saved[key] : p.def;
}
export function setPref(key, v) {
  const p = byKey(key);
  if (p.set) p.set(v);
  else { saved[key] = v; store.set(KEY, JSON.stringify(saved)); }
  if (p.apply) p.apply(v);
  renderPrefs();
}
export function applyPrefs() { for (const p of PREFS) if (p.apply) p.apply(pref(p.key)); }

export function renderPrefs() {
  $("prefs-list").replaceChildren(...PREFS.map(p => {
    const now = pref(p.key), box = el("div", "pref");
    const seg = el("div", "seg");
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", p.label);
    for (const [v, text] of p.choices) {
      const b = el("button", "ghost small" + (v === now ? " on" : ""), text);
      b.type = "button";
      b.setAttribute("aria-pressed", v === now);
      b.addEventListener("click", () => setPref(p.key, v));
      seg.append(b);
    }
    box.append(el("label", null, p.label), seg);
    if (p.hint) box.append(el("p", "note", p.hint));
    return box;
  }));
}
