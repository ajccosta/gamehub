// The parts of a controller on a touch screen that are more than a key: the stick, the D-pad and the two keys to steer
// with. The phone's page and Kart's both have them; tactile.css is their look, sized by --key and --stick.
import { el } from "../utils.js";
import { leanAt, waysAt } from "./keys.js";
import { tick } from "./buzz.js";

export const WAYS = ["up", "down", "left", "right"];
export const OWN_FINGERS = ".stick, .cross";   // what press.js leaves alone

// One finger on a part: `at(x, y)` with where it is, -1..1 from the middle, and `off()` when it goes. -> let go of it
function finger(box, at, off) {
  let id = null;
  const where = e => { const r = box.getBoundingClientRect(); at((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1); };
  const end = () => { if (id === null) return; id = null; box.classList.remove("held"); off(); tick(false); };
  box.addEventListener("pointerdown", e => {
    if (id !== null || e.button) return;
    e.preventDefault();
    id = e.pointerId;
    try { box.setPointerCapture(id); } catch {}
    box.classList.add("held");
    tick(true);
    where(e);
  });
  box.addEventListener("pointermove", e => { if (e.pointerId === id) where(e); });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) box.addEventListener(type, e => { if (e.pointerId === id) end(); });
  return end;
}

// lean(x, y), each -1..1 with y down.
export function makeStick(lean) {
  const box = el("div", "stick"), knob = el("i", "knob");
  box.append(knob);
  const to = (x, y) => { lean(x, y); knob.style.transform = `translate(${x * 55}%, ${y * 55}%)`; };
  return { box, letGo: finger(box, (x, y) => { const v = leanAt(x, y); to(v.x, v.y); }, () => to(0, 0)) };
}

const CROSS = "M21 3h18v18h18v18H39v18H21V39H3V21h18z";
// hold(ways) with the names of the ways held; eight(): whether a diagonal is two of them.
export function makeCross(hold, eight) {
  const box = el("div", "cross");
  box.innerHTML = `<svg viewBox="0 0 60 63" aria-hidden="true"><path class="edge" transform="translate(0 3.5)" d="${CROSS}"/><g><path class="body" d="${CROSS}"/>${WAYS.map((w, i) =>
    `<path class="w-${w}" transform="rotate(${[0, 180, 270, 90][i]} 30 30)" d="M30 8l6 8H24z"/>`).join("")}</g></svg>`;
  const to = ways => { hold(ways); for (const w of WAYS) box.classList.toggle("on-" + w, ways.includes(w)); };
  return { box, letGo: finger(box, (x, y) => to(waysAt(x, y, eight())), () => to([])) };
}

// Two large keys: `keys` are {name: its box}, for press.js. WHEEL says which way each turns.
export const WHEEL = { steerL: -1, steerR: 1 };
export function makeWheel() {
  const box = el("div", "wheel"), keys = {};
  for (const name in WHEEL) {
    const key = keys[name] = el("div", "cap " + name);
    key.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${WHEEL[name] < 0 ? "M17 3v18L4 12z" : "M7 3v18l13-9z"}"/></svg>`;
    box.append(key);
  }
  return { box, keys };
}
