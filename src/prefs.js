// This device's own preferences (the ⚙ sheet), kept in this browser. One table: the sheet, saving and
// applying all read it, so a new preference is one more entry.
//   key, label, hint (optional), def: the default value, and either
//     choices: [[value, text]]                  buttons to pick one, or
//     range: {min, max, step, text(v)}          a slider, its value shown by text(v)
//   apply(value): makes it take effect; runs at start and on every change
//   get/set (optional): for a preference that's kept somewhere else
import { $, el, store } from "./utils.js";
import { facingOn } from "./facing.js";
import { toggleFacing } from "./ui.js";
import { sync as syncVoice } from "./voice.js";

const root = document.documentElement;
export const PREFS = [
  { key: "ui", label: "Text and buttons", hint: "Everything around the board. Bigger is handy on a tablet.",
    range: { min: 0.8, max: 1.6, step: 0.05, text: v => Math.round(v * 100) + "%" }, def: 1,
    apply: v => root.style.setProperty("--ui", v) },
  { key: "theme", label: "Colours", choices: [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], def: "auto",
    apply: v => { if (v === "auto") delete root.dataset.theme; else root.dataset.theme = v; } },
  { key: "facing", label: "Face player", hint: "With several players on this device, turn the screen toward whoever's turn it is.",
    choices: [[true, "On"], [false, "Off"]], get: facingOn, set: on => toggleFacing(on) },
  { key: "voice", label: "Voice chat", hint: "In online rooms, hear the players on other devices. Your microphone stays off until you turn it on with the mic button.",
    choices: [[true, "On"], [false, "Off"]], def: true, apply: () => syncVoice() },
  { key: "talk", label: "Microphone", hint: "Hold to talk: the mic is on only while you hold its button, or the V key.",
    choices: [["toggle", "On or off"], ["hold", "Hold to talk"]], def: "toggle", apply: () => syncVoice() },
];

const KEY = "gh-prefs";
const saved = (() => { try { return JSON.parse(store.get(KEY)) || {}; } catch { return {}; } })();
const byKey = k => PREFS.find(p => p.key === k);

export function pref(key) {
  const p = byKey(key);
  if (p.get) return p.get();
  const v = saved[key];
  if (p.range) return typeof v === "number" && v >= p.range.min && v <= p.range.max ? v : p.def;
  return p.choices.some(([c]) => c === v) ? v : p.def;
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
    box.append(el("label", null, p.label), p.range ? slider(p, now) : choiceButtons(p, now));
    if (p.hint) box.append(el("p", "note", p.hint));
    return box;
  }));
}

function choiceButtons(p, now) {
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
  return seg;
}

// Applies as it's dragged; saved when let go (redrawing mid-drag would drop the thumb).
function slider(p, now) {
  const { min, max, step, text } = p.range, box = el("div", "slider");
  const input = el("input"), out = el("output", null, text(now));
  Object.assign(input, { type: "range", min, max, step, value: now });
  input.setAttribute("aria-label", p.label);
  input.addEventListener("input", () => { const v = +input.value; out.textContent = text(v); if (p.apply) p.apply(v); });
  input.addEventListener("change", () => setPref(p.key, +input.value));
  box.append(input, out);
  return box;
}
