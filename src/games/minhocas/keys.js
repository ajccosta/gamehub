// Minhocas' keyboard, one table that the key handling (view.js), the key guide beside the weapon and the
// how-to-play text all read. A new key is one more entry, or one more key in an entry. Players sharing a
// keyboard take turns with the same keys.
//   keys    what does what: a KeyboardEvent key (letters in lower case) and its control in view.js (DO)
//   also    the same with other keys: they work and are in the how-to-play text, but not in the guide
//   name    what it does, in a word or two; label(s): the same for the situation, if it depends on it
//   range   the keys run from the first to the last: only those two are drawn
//   mouse   done with the mouse, not a key
//   pad     the controller's side of it: a button or stick (src/pad/layouts.js) and its control in view.js,
//           DO for a button and STICK for a stick; `show`: the ones to draw, when it takes several
//   when    whether it's in the guide at all; off: it's there, but does nothing just now
// The situation, s: {w: the weapon, aiming: still to fire, using: already fired once, swing: the setting,
// firing: the shot is being held, spot: a spot has been picked}
import { FUSES, WEAPONS, aims, charges, targets } from "./weapons.js";
import { buttonSvg } from "./art.js";
import { scope } from "../../i18n.js";

const { msg, tr } = scope("minhocas");

const firing = s => s.firing;
export const CONTROLS = [
  { id: "walk", keys: { ArrowLeft: "left", ArrowRight: "right" }, also: { a: "left", d: "right" }, pad: { move: "walk" }, name: msg("Walk"), off: firing },
  { id: "aim", keys: { ArrowUp: "up", ArrowDown: "down" }, also: { w: "up", s: "down" }, pad: { aim: "point", dpad: "fine" }, name: msg("Aim"),
    label: s => s.swing ? msg("Power") : msg("Aim"), when: s => s.aiming && (s.swing ? charges(s.w) : aims(s.w)), off: s => s.swing && s.firing },
  { id: "spot", mouse: true, pad: { aim: "spot" }, name: msg("Pick a spot"), when: s => s.aiming && targets(s.w) },
  { id: "fire", keys: { " ": "fire" }, pad: { a: "fire", r2: "fire" }, name: msg("Fire"),
    label: s => !aims(s.w) ? msg("Fire") : s.swing ? msg("Hold to swing, let go to fire") : charges(s.w) ? msg("Hold for power, let go to fire") : msg("Fire"),
    when: s => s.aiming, off: s => targets(s.w) && !s.spot },
  { id: "fuse", keys: Object.fromEntries(FUSES.map(n => [n, "fuse" + n])), range: true, pad: { l2: "fuse" }, name: msg("Fuse"), when: s => s.aiming && !!WEAPONS[s.w].fuse },
  { id: "jump", keys: { Enter: "jump" }, pad: { x: "jump" }, name: msg("Jump"), off: firing },
  { id: "flip", keys: { Backspace: "flip" }, pad: { y: "flip" }, name: msg("Backflip"), off: firing },
  { id: "switch", keys: { q: "prev", e: "next" }, pad: { l1: "prev", r1: "next" }, show: ["l1", "r1"], name: msg("Change weapon"), when: s => s.aiming && !s.using, off: firing },
  { id: "list", keys: { r: "picker" }, pad: { b: "picker" }, name: msg("All weapons"), when: s => s.aiming && !s.using, off: firing },
  { id: "end", keys: { x: "end" }, pad: { r3: "end" }, name: msg("End turn") },
];
// During an instant replay (broadcast.js).
export const SKIP = { keys: { " ": "skip", Enter: "skip", Escape: "skip" }, name: msg("Skip replay") };

// Every key and its control.
export const KEYS = Object.assign({}, ...CONTROLS.map(c => ({ ...c.keys, ...c.also })));
export const keyOf = e => e.key.length === 1 ? e.key.toLowerCase() : e.key;

// What's printed on the keys that aren't a letter or a number: a sign (art.js), a word, a Mac's word for it.
const CAPS = {
  ArrowLeft: { sign: "left", text: "←" }, ArrowRight: { sign: "right", text: "→" }, ArrowUp: { sign: "up", text: "↑" }, ArrowDown: { sign: "down", text: "↓" },
  " ": { word: msg("Space") }, Enter: { sign: "enter", word: msg("Enter"), mac: msg("Return") },
  Backspace: { sign: "erase", word: msg("Backspace"), mac: msg("Delete") }, Escape: { word: msg("Esc") },
};
const capOf = k => CAPS[k] || { word: k.toUpperCase() };
const shown = (c, keys) => { const all = Object.keys(keys); return c.range ? [all[0], all[all.length - 1]] : all; };

export const capSvg = (k, mac) => {
  const { sign, word, mac: other } = capOf(k);
  return `<kbd>${sign ? buttonSvg(sign, "mn-key") : ""}${word ? tr(mac && other || word) : ""}</kbd>`;
};

// The guide's lines for a situation, and their HTML.
export const guide = s => CONTROLS.filter(c => !c.when || c.when(s)).map(c => ({ id: c.id, c, label: c.label ? c.label(s) : c.name, off: !!(c.off && c.off(s)), on: c.id === "fire" && !!s.firing }));
export const guideHtml = (s, mac) => guide(s).map(({ c, label, off, on }) =>
  `<span class="${off ? "off" : on ? "on" : ""}">${c.mouse ? buttonSvg("mouse", "mn-mouse") : shown(c, c.keys).map(k => capSvg(k, mac)).join(c.range ? "–" : "")}${tr(label)}</span>`).join("");

// For the how-to-play text, in bold: one entry's keys, and all of them with what they do. `name` turns
// the words into another language's (lang/).
const english = x => x.k;
const bold = (c, keys, name) => `<b>${shown(c, keys).map(k => { const { text, word } = capOf(k); return text || (word.k ? name(word) : word); }).join(c.range ? "–" : " ")}</b>`;
export const keysOf = (id, name = english) => { const c = CONTROLS.find(c => c.id === id); return bold(c, c.keys, name); };
export const keyList = (name = english) => CONTROLS.filter(c => c.keys).map(c => `${[c.keys, c.also].filter(Boolean).map(k => bold(c, k, name)).join(" / ")} ${name(c.name).toLowerCase()}`).join(", ");
