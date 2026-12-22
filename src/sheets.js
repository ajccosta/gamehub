// Sheets: small panels that drop down from the header (chat, settings). A button with
// data-sheet="<id>" opens and closes one; only one is open at a time, and tapping outside, Escape or
// its ✕ closes it. They float over the game without moving it, and stay inside the part of the screen
// you can see, above an on-screen keyboard (visualViewport), so typing in chat doesn't shove the page.
import { $ } from "./utils.js";

const hooks = {};
let openId = null;

// What a sheet does when it opens or closes (e.g. chat marks its messages read).
export function onSheet(id, h) { hooks[id] = h; }
export const sheetOpen = id => id ? openId === id : !!openId;   // without an id: any

export function openSheet(id) {
  if (openId === id) return;
  closeSheet();
  openId = id;
  $(id).hidden = false;
  mark(id, true);
  if (hooks[id] && hooks[id].open) hooks[id].open();
}
export function closeSheet() {
  if (!openId) return;
  const id = openId;
  openId = null;
  $(id).hidden = true;
  mark(id, false);
  if (document.activeElement && $(id).contains(document.activeElement)) document.activeElement.blur();
  if (hooks[id] && hooks[id].close) hooks[id].close();
}
export const toggleSheet = id => openId === id ? closeSheet() : openSheet(id);
const mark = (id, on) => document.querySelectorAll(`[data-sheet="${id}"]`).forEach(b => b.setAttribute("aria-expanded", on));

document.addEventListener("click", e => {
  const opener = e.target.closest("[data-sheet]");
  if (opener) return toggleSheet(opener.dataset.sheet);
  if (e.target.closest(".sheet-close")) return closeSheet();
});
document.addEventListener("pointerdown", e => {
  if (openId && !$(openId).contains(e.target) && !e.target.closest("[data-sheet]")) closeSheet();
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

// The visible part of the page, which shrinks and shifts when a keyboard comes up.
const vv = window.visualViewport;
function fit() {
  const s = document.documentElement.style;
  s.setProperty("--vv-top", (vv ? vv.offsetTop : 0) + "px");
  s.setProperty("--vv-h", (vv ? vv.height : innerHeight) + "px");
}
if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
addEventListener("resize", fit);
fit();
