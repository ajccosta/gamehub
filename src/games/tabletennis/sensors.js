// What a phone's motion sensors say, turned into one plain picture of it: which way it is turned and how
// it moves. Browsers disagree on signs and axes, so the reader works out which kind of phone it has from
// the readings themselves (gravity points one way; the gyroscope has to agree with the turning).
//
// A reading is a plain list, [kind, t, ...values], so a recording is only a list of them and replays through the same
// code (hand.js `Follow`). KINDS below has every kind. t is in milliseconds on the page's clock, performance.now().
// A value the phone doesn't give is null.
//
// The phone's own axes: x to the right of its screen, y to its top, z out of the screen. The room's: any
// two level axes and z up, both right-handed; `Facing` turns those into forward, right and up.

import { cross, dot, size, unit } from "./physics.js";

// Every kind of reading: what its values are, and how many decimals of them a file keeps.
//   from   "motion" sensors, "camera" (camera.js), or the "game": what it made of them, and what the player told it
export const KINDS = {
  // deviceorientation, degrees
  o: { from: "motion", values: "alpha beta gamma", digits: 3 },
  // devicemotion: acceleration without and with gravity (m/s²), rotationRate (degrees/s)
  m: { from: "motion", values: "ax ay az gx gy gz r1 r2 r3", digits: 3 },
  // where the camera saw the phone (m), how it was turned, and how long before t the browser says that picture's turn was (ms)
  p: { from: "camera", values: "x y z qx qy qz qw age", digits: 4 },
  // the same, when tracking was lost and the browser only guessed: the game leaves it out
  g: { from: "camera", values: "x y z qx qy qz qw age", digits: 4 },
  // a frame of the camera's with no place at all
  n: { from: "camera", values: "age", digits: 1 },
  // the camera's state changed, and why (camera.js STATES)
  c: { from: "camera", values: "state why" },
  // what the hand made of the "p" at the same t (hand.js `look`)
  //   how: 0 not used, the middle isn't known yet; 1 eased towards; 2 taken at once, after a while out of sight;
  //   3 the camera's idea of the room had jumped, so the hand stayed and the room was taken over anew
  //   4 eased towards, but further from the middle than an arm reaches, so the middle was brought along
  //   lag: how late the camera is taken to be (ms); off: how far the hand was from where the camera saw it (m); then where the hand was put (m)
  e: { from: "game", values: "how lag offForward offRight offUp forward right up", digits: 4 },
  // the hand is in the middle now, with the big screen that way
  z: { from: "game", values: "x y z", digits: 6 },
  // all that following the hand goes by at that moment (hand.js `Follow`), so that a recording begun midway replays as it was
  s: { from: "game", values: "state" },
};
export const rounded = ([kind, t, ...v]) => { const { digits = 3 } = KINDS[kind] || {}; return [kind, +t.toFixed(3), ...v.map(x => typeof x === "number" ? +x.toFixed(digits) : x)]; };

// Puts readings whose sensors keep another clock (since 1970, or since the phone was turned on) on the page's.
const APART = 10000;
export class Clock {
  constructor() { this.shift = {}; }
  put([kind, t, ...v], now) { return [kind, t + (this.shift[kind] ??= Math.abs(now - t) > APART ? now - t : 0), ...v]; }
}

const RAD = Math.PI / 180, G = 9.81;
export const orientation = e => ["o", e.timeStamp, e.alpha, e.beta, e.gamma];
export const motion = e => {
  const a = e.acceleration || {}, g = e.accelerationIncludingGravity || {}, r = e.rotationRate || {};
  return ["m", e.timeStamp, ...[a.x, a.y, a.z, g.x, g.y, g.z, r.alpha, r.beta, r.gamma].map(v => v ?? null)];
};

// The rows of the matrix that takes the phone's axes to the room's, from the angles a browser gives.
export function matrix(alpha, beta, gamma) {
  const [ca, cb, cg] = [alpha, beta, gamma].map(d => Math.cos(d * RAD)), [sa, sb, sg] = [alpha, beta, gamma].map(d => Math.sin(d * RAD));
  return [[ca * cg - sa * sb * sg, -cb * sa, ca * sg + cg * sa * sb], [cg * sa + ca * sb * sg, ca * cb, sa * sg - ca * cg * sb], [-cb * sg, sb, cb * cg]];
}
export const turn = (R, v) => R.map(row => dot(row, v));
export const column = (R, i) => R.map(row => row[i]);

// How the three numbers of rotationRate go to the phone's x, y and z: the standard now, and its old reading.
const AXES = [r => [r[0], r[1], r[2]], r => [r[1], r[2], r[0]]];

// Feed it readings; `now` is the latest picture: { t, R, acc: the phone's own acceleration in the room's
// axes (m/s²), spin: its turning in the room's axes (rad/s) }, or null until both sensors have spoken.
export class Reader {
  constructor() { this.R = null; this.prev = null; this.sign = 0; this.miss = [0, 0]; this.now = null; this.count = { o: 0, m: 0 }; this.first = this.last = null; }

  // Readings a second from the slower of the two sensors, over the last second or so.
  get rate() { return this.span ? this.per : 0; }
  tally(kind, t) {
    this.count[kind]++;
    this.from ??= t;
    if (t - this.from >= 1000) { this.per = Math.round(Math.min(this.count.o, this.count.m) * 1000 / (t - this.from)); this.span = true; this.count = { o: 0, m: 0 }; this.from = t; }
  }

  read(r) {
    const [kind, t] = r;
    if (kind !== "o" && kind !== "m") return null;
    this.tally(kind, t);
    if (kind === "o") {
      if (r[2] == null || r[3] == null || r[4] == null) return null;
      this.R = matrix(r[2], r[3], r[4]);
      return null;
    }
    if (!this.R) return null;
    const R = this.R, up = R[2], bare = r.slice(2, 5), heavy = r.slice(5, 8), rate = r.slice(8, 11);
    if (heavy[0] != null) this.sign = this.sign * .95 + dot(heavy, up) * .05;    // + where rest reads as g upwards
    const s = this.sign < 0 ? -1 : 1;
    const acc = bare[0] != null ? bare.map(v => v * s) : heavy[0] != null ? heavy.map((v, i) => v * s - G * up[i]) : [0, 0, 0];
    let spin = [0, 0, 0];
    if (rate[0] != null) {
      // The turning between two readings, from the orientation alone: rough, but enough to tell the axes apart.
      if (this.prev && this.prev.R !== R && t - this.prev.t > 4 && t - this.prev.t < 100) {
        const dt = (t - this.prev.t) / 1000, seen = [0, 0, 0];
        for (let i = 0; i < 3; i++) { const a = column(this.prev.R, i), c = cross(a, column(R, i)); for (let k = 0; k < 3; k++) seen[k] += c[k] / 2 / dt; }
        const own = [0, 1, 2].map(i => dot(column(R, i), seen));
        if (size(own) > 1) AXES.forEach((f, i) => { const g = f(rate); this.miss[i] = this.miss[i] * .98 + size(own.map((v, k) => v - g[k] * RAD)); });
      }
      spin = AXES[this.miss[1] < this.miss[0] * .8 ? 1 : 0](rate).map(v => v * RAD);
    }
    if (!this.prev || this.prev.R !== R) this.prev = { R, t };
    return this.now = { t, R, acc: turn(R, acc), spin: turn(R, spin) };
  }
}

// Which way the big screen is. Set it while the phone is held up like a paddle with its back to that
// screen; from then on a direction in the room reads as [forward, right, up].
export class Facing {
  constructor() { this.f = null; this.r = null; }
  set(R) {
    const back = column(R, 2).map(v => -v), flat = Math.sqrt(back[0] ** 2 + back[1] ** 2);
    if (flat < .5) return false;                     // lying down: it points at the floor or the ceiling
    this.f = unit([back[0], back[1], 0]);
    this.r = cross(this.f, [0, 0, 1]);
    return true;
  }
  see(v) { return [dot(v, this.f), dot(v, this.r), v[2]]; }
}
