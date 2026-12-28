// Reads the controllers: what the browser gives (raw axes and buttons, one array each) -> named buttons and sticks
// with what changed since the last look. No page here, so the tests feed it made-up controllers.
//
// pads.read(navigator.getGamepads(), now, awake) -> [pad], in the order they were plugged in, each with
//   id, kind, index, raw, known (whether we know its buttons)
//   on(name)     whether the button is down          amount(name)  how far, 0..1 (triggers)
//   down(name)   whether it went down just now       up(name)      whether it was let go just now
//   again(name)  down just now, or held long enough to repeat (names, and up/down/left/right of the left stick)
//   stick(name)  {x, y}, -1..1, with the middle dead: see STICKS in layouts.js
//   any          whether anything at all is being touched
// `awake` is true or false, or a function of the raw controller. While it's false (the tab is in the background) a pad
// reads as untouched, and a button still held when it wakes counts only once it's been let go. pads.quiet() does the
// same for what's held right now.
import { BUTTONS, NAMES, STICKS, kindOf } from "./layouts.js";

export const DEAD = .2, EDGE = .95;      // a stick's dead middle, and how far out counts as all the way
const PRESSED = .35, WAY = .55;          // a trigger or a stick as a button
const FIRST = 380, THEN = 110;           // ms: a held direction repeats after the first, then every other
const WAYS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const clamp = v => Math.max(0, Math.min(1, v));

// A stick's position without its dead middle, still growing from 0 at its rim.
export function settle(x, y) {
  const r = Math.hypot(x, y);
  if (!(r > DEAD)) return { x: 0, y: 0 };
  const k = Math.min(1, (r - DEAD) / (EDGE - DEAD)) / r;
  return { x: x * k, y: y * k };
}

// Where one of our names is on a controller the browser doesn't know. The player shows us by pressing each
// (assign.js), and it's kept as {b: button} or {a: axis, from: at rest, to: pressed}. Eight-way axes (a D-pad
// on one axis) rest outside -1..1.
const eight = v => Math.round((v + 1) * 3.5);
export function valueAt(raw, m) {
  if (!m) return 0;
  if (m.b != null) { const b = raw.buttons[m.b]; return b ? b.value || (b.pressed ? 1 : 0) : 0; }
  const v = raw.axes[m.a];
  if (v == null) return 0;
  if (Math.abs(m.from) > 1.05) {
    if (Math.abs(v) > 1.05) return 0;
    const d = Math.abs(eight(v) - eight(m.to));
    return Math.min(d, 8 - d) <= 1 ? 1 : 0;
  }
  return clamp((v - m.from) / (m.to - m.from));
}
// What is pressed on `raw` that wasn't at `rest` (an earlier look at it) -> as valueAt takes it, or null.
export function pressedNow(raw, rest) {
  const b = raw.buttons.findIndex((x, i) => (x.pressed || x.value > .6) && !(rest.buttons[i] > .5));
  if (b >= 0) return { b };
  const a = raw.axes.findIndex((v, i) => Math.abs(v - rest.axes[i]) > .6);
  if (a < 0) return null;
  const from = rest.axes[a], v = raw.axes[a];
  return { a, from, to: Math.abs(from) > 1.05 ? v : Math.sign(v - from) };
}
export const restOf = raw => ({ axes: [...raw.axes], buttons: raw.buttons.map(b => b.value) });
// The button that opened the dialog is held when that look is taken: once let go, it can be assigned like any other.
export const letGo = (rest, raw) => { raw.buttons.forEach((b, i) => { if (!b.pressed && b.value < rest.buttons[i]) rest.buttons[i] = b.value; }); };

// `mapOf(id)` gives the player's own assignment for a controller, or null: {name: {b} or {a, from, to}}, the
// sticks being lx+, ly+, rx+, ry+ (right and down).
export function makePads(mapOf = () => null) {
  const known = new Map();   // index -> pad

  function make(raw) {
    let now = {}, was = {}, sticks = {}, since = {}, fired = {}, mute = new Set(), touched = false;
    const pad = {
      id: raw.id, index: raw.index, kind: kindOf(raw.id), raw, known: true,
      on: n => now[n] > PRESSED, amount: n => now[n] || 0,
      down: n => now[n] > PRESSED && !(was[n] > PRESSED),
      up: n => !(now[n] > PRESSED) && was[n] > PRESSED,
      again: n => !!fired[n], stick: n => sticks[n] || { x: 0, y: 0 },
      get any() { return touched; },
      quiet() { for (const n of [...NAMES, ...Object.keys(STICKS)]) mute.add(n); now = {}; was = {}; sticks = {}; fired = {}; },
      look(raw, t, awake) {
        const map = mapOf(raw.id);
        pad.raw = raw;
        pad.known = !!map || raw.mapping === "standard";
        was = now; now = {};
        const at = n => map ? valueAt(raw, map[n]) : pad.known ? valueAt(raw, { b: BUTTONS[n].at }) : 0;
        const axis = (i, plus, minus) => map ? valueAt(raw, map[plus]) - valueAt(raw, map[minus] || opposite(map[plus])) : pad.known ? raw.axes[i] || 0 : 0;
        const full = [axis(0, "lx+", "lx-"), axis(1, "ly+", "ly-"), axis(2, "rx+", "rx-"), axis(3, "ry+", "ry-")];
        for (const n of NAMES) now[n] = at(n);
        const cross = { x: (now.right > PRESSED) - (now.left > PRESSED), y: (now.down > PRESSED) - (now.up > PRESSED) };
        const long = Math.hypot(cross.x, cross.y) || 1;
        sticks = {};
        for (const n in STICKS) {
          const s = STICKS[n], got = s.axes ? settle(full[s.axes[0]], full[s.axes[1]]) : { x: 0, y: 0 };
          sticks[n] = s.dpad && (cross.x || cross.y) ? { x: cross.x / long, y: cross.y / long } : got;
        }
        if (!awake) for (const n of [...NAMES, ...Object.keys(STICKS)]) mute.add(n);
        touched = false;
        for (const n of NAMES) {
          if (mute.has(n) && now[n] <= PRESSED * .7) mute.delete(n);
          if (mute.has(n)) now[n] = 0;
          if (now[n] > PRESSED) touched = true;
        }
        for (const n in STICKS) {
          const free = !sticks[n].x && !sticks[n].y;
          if (free) mute.delete(n);
          if (mute.has(n)) sticks[n] = { x: 0, y: 0 }; else if (!free) touched = true;
        }
        fired = {};
        const repeat = (n, on) => {
          if (!on) { delete since[n]; return; }
          if (since[n] == null) { since[n] = t + FIRST; fired[n] = true; }
          else if (t >= since[n]) { since[n] = t + THEN; fired[n] = true; }
        };
        for (const n of NAMES) if (!WAYS[n]) repeat(n, now[n] > PRESSED);
        // One way at a time: the one the stick or the D-pad leans to most.
        const m = sticks.move, flat = Math.abs(m.x) >= Math.abs(m.y);
        for (const n in WAYS) { const [x, y] = WAYS[n]; repeat(n, x ? flat && m.x * x > WAY : !flat && m.y * y > WAY); }
      },
    };
    return pad;
  }
  const opposite = m => m && m.a != null ? { a: m.a, from: m.from, to: 2 * m.from - m.to } : null;

  return {
    read(raws, t, awake = true) {
      const seen = new Set();
      for (const raw of raws || []) {
        if (!raw || raw.connected === false) continue;
        // Some things call themselves controllers and have next to no buttons (headsets, sensors).
        if (raw.buttons.length < 4) continue;
        seen.add(raw.index);
        if (!known.has(raw.index) || known.get(raw.index).id !== raw.id) { known.delete(raw.index); known.set(raw.index, make(raw)); }
        known.get(raw.index).look(raw, t, typeof awake === "function" ? awake(raw) : awake);
      }
      for (const i of [...known.keys()]) if (!seen.has(i)) known.delete(i);
      return [...known.values()];
    },
    quiet() { for (const p of known.values()) p.quiet(); },
  };
}
