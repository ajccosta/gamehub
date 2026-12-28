// This device's own preferences (the ⚙ sheet), kept in this browser. One table: the sheet, saving and
// applying all read it, so a new preference is one more entry.
//   key, label, hint (optional), def: the default value, and either
//     choices: [[value, text, icon]]            buttons to pick one (icon: optional svg), or
//     range: {min, max, step, text(v)}          a slider, its value shown by text(v)
//   apply(value): makes it take effect; runs at start and on every change (may return a promise)
//   get/set (optional): for a preference that's kept somewhere else
//   box (optional): the id of the element that shows it, instead of the sheet's list
//   valid(v) (optional, no label): a value kept for the app with no control in the sheet
import { $, el, store } from "./utils.js";
import { facingOn } from "./facing.js";
import { toggleFacing } from "./ui.js";
import { sync as syncVoice, setVolumes } from "./voice.js";
import { RANGE as VOLUME } from "./voice-volume.js";
import { setSoundVolume } from "./sound.js";
import { setMusic } from "./music.js";
import { closeSheet } from "./sheets.js";
import { signedInWith } from "./profile.js";
import { setRecording } from "./recording/recorder.js";
import { t, tr, language, LANGUAGES, flagSvg, setLanguage, onLanguage } from "./i18n.js";

const root = document.documentElement;
export const PREFS = [
  { key: "language", label: "Language", def: "auto", apply: setLanguage, box: "language-box",
    choices: [...LANGUAGES.map(l => [l.id, l.name, flagSvg(l.id)]), ["auto", "Automatic"]] },
  { key: "ui", label: "Text and buttons", hint: "Everything around the board. Bigger is handy on a tablet.",
    range: { min: 0.8, max: 1.6, step: 0.05, text: v => t("{n}%", { n: Math.round(v * 100) }) }, def: 1,
    apply: v => root.style.setProperty("--ui", v) },
  { key: "theme", label: "Colours", choices: [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], def: "auto",
    apply: v => { if (v === "auto") delete root.dataset.theme; else root.dataset.theme = v; } },
  { key: "facing", label: "Face player", hint: "With several players on this device, turn the screen toward whoever's turn it is.",
    choices: [[true, "On"], [false, "Off"]], get: facingOn, set: on => toggleFacing(on) },
  { key: "sound", label: "Game sounds", hint: "How loud the games are on this device, those that have sounds. At 0% they're silent.",
    range: { ...VOLUME, max: 1 }, def: .7, apply: setSoundVolume },
  { key: "rumble", label: "Controller vibration", hint: "A game controller shakes on hits, where the browser can.",
    choices: [[true, "On"], [false, "Off"]], def: true },
  { key: "music", label: "Music", hint: "Some games have music. It follows the volume of the game sounds and stays under them.",
    choices: [[true, "On"], [false, "Off"]], def: true, apply: setMusic },
  { key: "talk", label: "Voice calls", hint: "In online rooms, the phone button starts a voice call and the others pick up or decline. Hold to talk: in a call, your mic is on only while you hold its button, or the V key.",
    choices: [["toggle", "On or off"], ["hold", "Hold to talk"]], def: "toggle", apply: () => syncVoice() },
  { key: "hear", label: "Call volume", hint: "How loud the others are in a voice call on this device. Each person can be set apart in the call.",
    range: VOLUME, def: 1, apply: v => setVolumes({ hear: v }) },
  { key: "micgain", label: "Your microphone", hint: "How loud you are to the others.",
    range: { ...VOLUME, min: 0.25, max: 3 }, def: 1, apply: v => setVolumes({ micgain: v }) },
  { key: "record", label: "Recordings", hint: "The last few games you play are kept on this device, so you can watch one again or save it as a video. Nothing is sent anywhere, and chat and calls are never part of it.",
    choices: [[true, "Keep them"], [false, "Off"]], def: true, apply: setRecording },
  { key: "voices", def: {}, valid: v => !!v && typeof v === "object" && !Array.isArray(v), apply: () => setVolumes() },
];

const KEY = "gh-prefs";
const saved = (() => { try { return JSON.parse(store.get(KEY)) || {}; } catch { return {}; } })();
const changed = [];
export const onPref = fn => changed.push(fn);   // called with the key of each preference set
const byKey = k => PREFS.find(p => p.key === k);

export function pref(key) {
  const p = byKey(key);
  if (p.get) return p.get();
  const v = saved[key];
  if (p.valid) return p.valid(v) ? v : p.def;
  if (p.range) return typeof v === "number" && v >= p.range.min && v <= p.range.max ? v : p.def;
  return p.choices.some(([c]) => c === v) ? v : p.def;
}
export function setPref(key, v) {
  const p = byKey(key);
  if (p.set) p.set(v);
  else { saved[key] = v; store.set(KEY, JSON.stringify(saved)); }
  if (p.apply) p.apply(v);
  renderPrefs();
  for (const fn of changed) fn(key);
}
export const applyPrefs = () => Promise.all(PREFS.filter(p => p.apply).map(p => p.apply(pref(p.key)))).then(renderPrefs);
onLanguage(renderPrefs);

export function renderPrefs() {
  $("language-btn").innerHTML = flagSvg(language());
  for (const p of PREFS) if (p.box) $(p.box).replaceChildren(prefControl(p.key));
  $("prefs-note").textContent = signedInWith() ? t("Your language, colours, game sounds and voice calls follow your account. The rest is saved on this device.") : t("Saved on this device.");
  $("prefs-list").replaceChildren(...PREFS.filter(p => p.label && !p.box).map(p => {
    const box = el("div", "pref");
    box.append(el("label", null, t(p.label)), prefControl(p.key));
    if (p.hint) box.append(el("p", "note", t(p.hint)));
    return box;
  }));
}

// The header's flag opens a menu: picking from it closes it.
$("language-box").addEventListener("click", e => { if (e.target.closest("button")) closeSheet(); });

// A preference's control on its own, for showing it somewhere else too (the call sheet).
export function prefControl(key) {
  const p = byKey(key), now = pref(key);
  return p.range ? rangeInput(p.range, now, t(p.label), v => p.apply && p.apply(v), v => setPref(p.key, v)) : choiceButtons(p, now);
}

function choiceButtons(p, now) {
  const seg = el("div", "seg");
  seg.setAttribute("role", "group");
  seg.setAttribute("aria-label", t(p.label));
  for (const [v, text, icon] of p.choices) {
    const b = el("button", "ghost small" + (v === now ? " on" : ""), tr(text));
    if (icon) b.insertAdjacentHTML("afterbegin", icon);
    b.type = "button";
    b.setAttribute("aria-pressed", v === now);
    b.addEventListener("click", () => {
      setPref(p.key, v);
      for (const o of seg.children) { o.classList.toggle("on", o === b); o.setAttribute("aria-pressed", o === b); }
    });
    seg.append(b);
  }
  return seg;
}

// A slider with its value beside it: live(v) as it's dragged, done(v) when let go (redrawing mid-drag
// would drop the thumb).
export function rangeInput({ min, max, step, text }, now, label, live, done) {
  const box = el("div", "slider"), input = el("input"), out = el("output", null, text(now));
  Object.assign(input, { type: "range", min, max, step, value: now });
  input.setAttribute("aria-label", label);
  input.addEventListener("input", () => { const v = +input.value; out.textContent = text(v); live(v); });
  input.addEventListener("change", () => done(+input.value));
  box.append(input, out);
  return box;
}
