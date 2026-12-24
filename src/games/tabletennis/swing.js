// Finds the swings in what a phone's sensors say (sensors.js). A phone can't tell where it is, but over
// the third of a second a swing takes it can tell how fast it goes: the pushes on it added up, and how
// fast it turns at the end of an arm. A swing counts at the moment it goes fastest towards the table.

import { cross, size } from "./physics.js";
import { column } from "./sensors.js";

// What there is to tune, in one place; `tools/swings.mjs` tries a recording with other numbers.
export const TUNE = {
  start: 1.3,      // m/s towards the table before it can be a swing
  fall: .9,        // it is over its fastest once it falls to this share of it
  wait: 250,       // ms before another one can start
  rearm: .7,       // and it has to slow to this many m/s first
  leak: .45,       // s: how long a push is remembered, as small errors would add up for ever
  arm: .35,        // m from the joint a swing turns about to the phone
  turned: .5,      // share of the speed taken from the turning, the rest from the pushes
  still: [.8, .6], // m/s² and rad/s under which the phone counts as held still
};

export class Swings {
  constructor(facing, tune = {}) { this.facing = facing; this.tune = { ...TUNE, ...tune }; this.v = [0, 0, 0]; this.t = null; this.best = null; this.ready = true; this.quiet = 0; this.last = -1e9; this.speed = [0, 0, 0]; }

  // Takes the reader's latest picture; gives a swing when one has just been made: { at: when it was
  // fastest, found: when that was clear, v, n, tip: how fast, which way the phone's back looks and which
  // way its top points, each [forward, right, up] }.
  feed(now) {
    const { tune } = this, dt = this.t === null ? 0 : Math.min(.1, Math.max(0, (now.t - this.t) / 1000));
    this.t = now.t;
    if (!this.facing.f) return null;
    this.quiet = size(now.acc) < tune.still[0] && size(now.spin) < tune.still[1] ? this.quiet + dt : 0;
    const keep = 1 - Math.min(1, dt / (this.quiet > .08 ? .04 : tune.leak));
    this.v = this.v.map((v, i) => v * keep + now.acc[i] * dt);
    const swung = cross(now.spin, column(now.R, 1)).map(c => c * tune.arm);
    const v = this.speed = this.facing.see(this.v.map((c, i) => c * (1 - tune.turned) + swung[i] * tune.turned)), ahead = v[0];
    if (!this.ready) { if (ahead < tune.rearm && now.t - this.last > tune.wait) this.ready = true; else return null; }
    if (ahead > tune.start && (!this.best || ahead > this.best.v[0])) this.best = { at: now.t, v, n: this.facing.see(column(now.R, 2).map(c => -c)), tip: this.facing.see(column(now.R, 1)) };
    if (!this.best || ahead > this.best.v[0] * tune.fall) return null;
    const swing = { ...this.best, found: now.t };
    this.best = null; this.ready = false; this.last = swing.at;
    return swing;
  }
}

// Runs a recording through the same two steps as a phone in play: { swings, rate }.
export function replay({ readings, facing }, { Reader, Facing }, tune) {
  const reader = new Reader(), f = new Facing(), found = new Swings(f, tune), swings = [];
  let rate = 0;
  if (facing) { f.f = facing; f.r = cross(facing, [0, 0, 1]); }
  for (const r of readings) {
    const now = reader.read(r);
    if (!now) continue;
    if (!f.f) f.set(now.R);
    const s = found.feed(now);
    if (s) swings.push(s);
    rate = reader.rate || rate;
  }
  return { swings, rate };
}
