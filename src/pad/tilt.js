// Steering by turning the phone like a wheel. `makeTilt` is the sums, with no page and no sensors; `runTilt` feeds it.
import { askMotion, upOf } from "./motion.js";
import { leanOf } from "./steer.js";

export const DEAD = 2.5;                 // degrees either side of straight that do nothing
const SMOOTH = 45, FAST = 4;             // ms a small shake is spread over; a turn this many degrees ahead is followed at once
const FLAT = .35;                        // less than this of "up" along the screen: it's lying down
const LYING = .7;                        // a phone lying down is turned by lowering one side, and needs less of it
const AWAY = 65, STILL = Math.cos(5 * Math.PI / 180), SETTLE = 700;   // degrees off, not moving by more than 5, for so many ms: it's held another way now

const DEG = 180 / Math.PI;
// How far the phone is turned to the right, in degrees, where `top` is the way along its screen that is up when straight.
// More than a quarter round is a quarter.
export function rollOf([x, y, z], [tx, ty]) {
  const side = x * ty - y * tx, along = x * tx + y * ty;
  if (along < -FLAT) return side > 0 ? -90 : 90;
  return Math.atan2(-side, Math.hypot(Math.max(0, along), LYING * z)) * DEG;
}

// lock(): the degrees that steer all the way.
export function makeTilt(lock) {
  let top = null, zero = 0, facing = 0, at = null, last = 0, still = null;
  const centre = (up, screen) => {
    const flat = Math.hypot(up[0], up[1]);
    top = flat > FLAT ? [up[0] / flat, up[1] / flat] : [Math.sin(screen / DEG), Math.cos(screen / DEG)];
    zero = rollOf(up, top); facing = screen; at = 0; still = null;
  };
  return {
    // `up` from motion.js at `t` ms; `screen`: how far the browser turned the page (screen.orientation.angle); `busy`: a
    // key is held. -> how far to steer, -1 (left) to 1.
    read(up, t, screen = 0, busy = false) {
      if (!top) centre(up, screen);
      const now = rollOf(up, top) - zero, off = now - (at ?? now);
      at = at === null ? now : at + off * (1 - Math.exp(-Math.max(0, t - last) * (1 + Math.abs(off) / FAST) / SMOOTH));
      last = t;
      // Turned upright or the other way round, and held so: straight is there now. Not in the middle of a bend.
      if (Math.abs(now) < AWAY || busy && screen === facing) still = null;
      else if (!still || up[0] * still.up[0] + up[1] * still.up[1] + up[2] * still.up[2] < STILL) still = { up, t };
      else if (t - still.t >= SETTLE) centre(up, screen);
      return leanOf(at, lock(), DEAD);
    },
    // Straight is however it's held at the next reading.
    centre() { top = null; },
    // No readings for a while: the next one starts afresh, around the same middle.
    lost() { at = null; still = null; },
  };
}

const FIRST = 2000, LOST = 1000;         // ms without a reading: there are none, or they stopped

// turn(x) hears where the wheel is, only when that changes. state(s): "tap" when it has to be asked for from a tap, "on",
// or "off". failed(why): it can't be, as askMotion says.
export function runTilt({ lock, turn, busy = () => false, state = () => {}, failed }) {
  const tilt = makeTilt(lock);
  let is = "off", asked = 0, heard = 0, seen = false, timer = 0, x = 0, allowed = false;
  const to = v => { v = Math.round(v * 100) / 100; if (v !== x) turn(x = v); };
  const be = s => { if (is !== s) state(is = s); };
  const hear = e => {
    if (document.hidden) return;
    const now = performance.now();
    if (e.type === "deviceorientation") {
      if (e.beta == null || e.gamma == null) return;   // a laptop's
      seen = true;
      to(tilt.read(upOf(e.beta, e.gamma), now, screen.orientation?.angle ?? ((globalThis.orientation ?? 0) + 360) % 360, busy()));
    }
    // A phone held quite still may say nothing new about its turn; the other sensor goes on.
    heard = now;
  };
  const check = () => {
    if (document.hidden) { tilt.lost(); to(0); heard = performance.now(); return; }
    const quiet = performance.now() - heard;
    if (!seen && quiet > FIRST) { stop(); failed("none"); }
    else if (quiet > LOST) { tilt.lost(); to(0); }
  };
  function stop() {
    asked++;
    for (const k of ["deviceorientation", "devicemotion"]) removeEventListener(k, hear);
    clearInterval(timer); timer = 0;
    tilt.lost(); to(0); be("off");
  }
  async function start() {
    const mine = ++asked;
    is = "asking";
    const why = allowed ? "" : await askMotion();
    allowed ||= !why;
    if (mine !== asked) return;
    if (why === "tap") return be("tap");
    if (why) { stop(); return failed(why); }
    // Whoever turns it on is about to hold it as they'll play.
    seen = false; heard = performance.now();
    for (const k of ["deviceorientation", "devicemotion"]) addEventListener(k, hear);
    timer = setInterval(check, 250);
    be("on");
  }
  return {
    // Says whether it should be going; as often as you like.
    run(on) { if (on && is === "off") start(); else if (!on && is !== "off") stop(); },
    // From a tap, when it said "tap".
    ask() { if (is === "tap") start(); },
    centre: tilt.centre,
    letGo() { tilt.lost(); to(0); },
  };
}
