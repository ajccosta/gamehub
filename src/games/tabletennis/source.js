// Where a paddle's readings (sensors.js) come from. All three look the same from outside:
//   start(): asks for what it needs, from a tap; gives "" when readings are on their way, or why not:
//            "secure" (the page isn't https), "denied", "none" (no such sensors)
//            start(after): asks at once, but only then waits for `after` before it looks for readings
//   to(f):   from now on f(reading) gets each one; its time is performance.now()'s
//   stop()
// `?sensors=` picks one: nothing for the phone's own, `fake` for a made-up phone that swings when told to
// (swing(ms): fastest in that many ms; serve()), `auto` for one that plays by itself, `file` for a saved recording.
import { orientation, motion } from "./sensors.js";
import { readings } from "./simulate.js";

class Phone {
  constructor() { this.on = false; this.real = true; this.hear = e => this.f && this.f(e.type === "devicemotion" ? motion(e) : orientation(e)); }
  to(f) { this.f = f; }
  async start(after) {
    if (!isSecureContext) return "secure";
    const kinds = [globalThis.DeviceMotionEvent, globalThis.DeviceOrientationEvent];
    if (kinds.some(k => !k)) return "none";
    try {
      // An iPhone asks its owner, and only from a tap: both in the same breath.
      const said = await Promise.all(kinds.map(k => k.requestPermission ? k.requestPermission() : "granted"));
      if (said.some(s => s !== "granted")) return "denied";
    } catch { return "denied"; }
    await after;
    if (!this.on) for (const k of ["deviceorientation", "devicemotion"]) addEventListener(k, this.hear);
    this.on = true;
    // A laptop has the events but never sends one with numbers in it.
    return await new Promise(done => {
      const seen = e => { if (e.rotationRate && e.rotationRate.alpha != null || e.acceleration && e.acceleration.x != null) end(""); }, end = r => { removeEventListener("devicemotion", seen); clearTimeout(late); done(r); };
      const late = setTimeout(() => end("none"), 1500);
      addEventListener("devicemotion", seen);
    });
  }
  stop() { for (const k of ["deviceorientation", "devicemotion"]) removeEventListener(k, this.hear); this.on = false; }
}

// Readings that are already known, given out as their time comes.
class Played {
  constructor() { this.queue = []; this.timer = 0; }
  to(f) { this.f = f; }
  async start() { this.timer ||= setInterval(() => this.give(), 4); return ""; }
  give() {
    const now = performance.now();
    this.more(now);
    while (this.queue.length && this.queue[0][1] <= now) { const r = this.queue.shift(); if (this.f) this.f(r); }
  }
  more() {}
  stop() { clearInterval(this.timer); this.timer = 0; }
}
const RATE = 60, LEAD = 520, FALL = 940;     // a made-up swing needs this long from drawing back to its fastest, a thrown ball this long to come down
class Fake extends Played {
  constructor(auto) { super(); this.auto = auto; this.made = 0; this.busy = 0; }
  more(now) { if (this.made < now) { this.made = Math.max(this.made, now - 100); this.make([], 100); } }
  make(strokes, ms) {
    const all = readings(strokes, { from: this.made, until: ms, rate: RATE, noise: .15, seed: 1 + Math.floor(this.made) });
    this.queue.push(...all);
    this.made = all[all.length - 1][1] + 1000 / RATE;
  }
  swing(ms = LEAD, stroke = {}) {
    const now = performance.now();
    if (now < this.busy) return false;
    const at = now + Math.max(LEAD, ms);
    return this.play([{ stroke: "drive", ...stroke, at }], at);
  }
  // A lift that throws the ball up, and a drive as it comes down.
  serve() {
    const now = performance.now(), at = now + LEAD;
    return now >= this.busy && this.play([{ stroke: "lift", at }, { stroke: "drive", back: .2, at: at + FALL }], at + FALL);
  }
  // Strokes on performance.now()'s clock, the last one at `end`.
  play(strokes, end) {
    const now = performance.now();
    this.queue = this.queue.filter(r => r[1] <= now + 20);
    if (this.queue.length) this.made = this.queue[this.queue.length - 1][1] + 1000 / RATE; else this.made = now;
    this.make(strokes.map(s => ({ ...s, at: s.at - this.made })), end - this.made + 900);
    this.busy = end + 700;
    return true;
  }
}
class File extends Played {
  // A saved recording, from now on. What was made of it then is left out: it is made anew.
  load({ readings: list }) { const by = performance.now() + 300 - list[0][1]; this.queue = list.filter(([k]) => k !== "e" && k !== "s").map(([k, t, ...v]) => [k, t + by, ...v]); }
}

const KINDS = { fake: () => new Fake(false), auto: () => new Fake(true), file: () => new File() };
export const pickSource = name => (KINDS[name] || (() => new Phone()))();
