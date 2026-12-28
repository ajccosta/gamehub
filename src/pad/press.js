// Keys under fingers that slide: whichever key a finger is on is held, so a thumb goes from one to the next without
// being lifted, as on a real controller. Several fingers hold several keys.
import { tick } from "./buzz.js";

const NEAR = 14, KEEP = 26;              // px outside a key that still count: to press it, and to go on holding it

const away = (r, x, y) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
// The key at (x, y) among `spots` [{name, left, top, right, bottom}], or null; `was` is the one that finger holds.
export function keyAt(spots, x, y, was = null) {
  let best = null, least = Infinity;
  for (const s of spots) { const d = away(s, x, y); if (d < least || d === least && s.name === was) { best = s.name; least = d; } }
  return least <= (best === was ? KEEP : NEAR) ? best : null;
}

// Fingers on `area`. spots(): the keys there are now; press(name) and release(name) when a key goes down and up;
// `skip`: a selector for what sees to its own fingers.
export function slideKeys(area, { spots, press, release, skip }) {
  const fingers = new Map();             // pointer -> the key it's on, null between keys, or GONE until it's lifted
  const GONE = Symbol(), on = name => [...fingers.values()].includes(name);
  const move = (id, name) => {
    const was = fingers.get(id);
    if (was === name) return;
    fingers.set(id, name);
    if (name !== null && ![...fingers].some(([i, n]) => i !== id && n === name)) { press(name); tick(true); }
    else if (name === null) tick(false);
    if (was != null && !on(was)) release(was);
  };
  const find = e => move(e.pointerId, keyAt(spots(), e.clientX, e.clientY, fingers.get(e.pointerId)));
  area.addEventListener("pointerdown", e => {
    if (e.button || e.target.closest(skip)) return;
    e.preventDefault();
    try { area.setPointerCapture(e.pointerId); } catch {}
    fingers.set(e.pointerId, null);
    find(e);
  });
  area.addEventListener("pointermove", e => { if (fingers.has(e.pointerId) && fingers.get(e.pointerId) !== GONE) find(e); });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) area.addEventListener(type, e => {
    const was = fingers.get(e.pointerId);
    if (!fingers.delete(e.pointerId) || was === null || was === GONE) return;
    tick(false);
    if (!on(was)) release(was);
  });
  // A key that goes away under a finger, or all of them: that finger does nothing more until it's lifted.
  return { letGo(name) { for (const [id, n] of fingers) if (n !== null && n !== GONE && (name === undefined || n === name)) { fingers.set(id, GONE); if (!on(n)) release(n); } } };
}
