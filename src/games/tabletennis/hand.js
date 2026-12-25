// Where the hand holding the phone is, and how fast it goes, from what the sensors say (sensors.js). The pushes
// on the phone added up give its speed, and the speed added up how far it has gone. Small errors add up
// too, so whenever the hand rests, its speed is known to be nothing and what had crept in is taken out
// again. A push that is there even then is the sensors' own mistake (a phone a degree wrong about the floor
// takes some of gravity for one), and is taken off from then on. A wrist turning in place hardly moves the
// phone, so it hardly moves the paddle either.

import { cross, size } from "./physics.js";
import { column } from "./sensors.js";

// What there is to tune, in one place; `tools/swings.mjs` tries a recording with other numbers.
export const TUNE = {
  still: [.6, .5], // m/s² the push may waver by, and rad/s it may turn by, for the phone to count as held still
  wrong: 1.5,      // m/s²: a steady push up to this strong can be the sensors' mistake; more is the hand
  learn: .15,      // s of rest it takes to learn that mistake
  blame: .6,       // how much of the speed left over at a rest is put down to that mistake
  rest: 60,        // ms it has to be so before the hand counts as at rest
  home: 10,        // s: how slowly a hand that seems to be elsewhere is taken back to the middle
  mend: .8,        // s: a rest corrects the way gone over the last while, this long at most
  busy: 2,         // s without a rest after which errors can't wait for one:
  hurry: 1,        // s: speed and place are then both forgotten this fast
  doubt: 4,        // s: and this long an average of the push is taken for the sensors' mistake
  blade: .08,      // m from the phone's middle to the paddle's, towards its top
};
export const BOX = [[-.6, .6], [-.8, .8], [-.5, .7]];     // as far as an arm goes from the middle: forward, right, up

const ZERO = [0, 0, 0];

// The lift that throws the ball up for a serve: from rest, sharply upwards.
//   calm   m/s: slower than this counts as at rest, and it takes
//   rest   ms of that before a lift counts,
//   soon   ms after it at most
//   up     m/s upwards it takes
//   steep  how much of the speed has to be upwards
export const LIFT = { calm: .5, rest: 100, soon: 500, up: .8, steep: .75 };
export class Lift {
  constructor(tune = {}) { this.tune = { ...LIFT, ...tune }; this.since = null; this.ready = -Infinity; }
  // Takes what Hand.feed gives; true at the moment of a lift.
  feed({ t, v }) {
    const { calm, rest, soon, up, steep } = this.tune, fast = size(v);
    if (fast < calm) { this.since ??= t; if (t - this.since >= rest) this.ready = t; } else this.since = null;
    if (t - this.ready > soon || v[2] < up || v[2] < steep * fast) return false;
    this.ready = -Infinity;
    return true;
  }
}

export class Hand {
  constructor(facing, tune = {}) { this.facing = facing; this.tune = { ...TUNE, ...tune }; this.bias = ZERO; this.zero(); }
  // The hand is in the middle, now.
  zero() { this.v = ZERO; this.p = ZERO; this.push = null; this.acc = null; this.t = null; this.quiet = 0; this.moving = 0; this.rested = null; }

  // Takes the reader's latest picture; gives { t, p: where the paddle is from the middle (m), v: how fast
  // it goes (m/s), n, u: which way the phone's back looks and its top points }, each [forward, right, up].
  feed(now) {
    if (!this.facing.f) return null;
    const { tune } = this, dt = this.t === null ? 0 : Math.min(.1, Math.max(0, (now.t - this.t) / 1000));
    this.t = now.t; this.rested = null;
    const busy = this.moving > tune.busy, home = busy ? tune.hurry : tune.home, keep = busy ? 1 - dt / tune.hurry : 1;
    const push = this.facing.see(now.acc), acc = push.map((v, i) => v - this.bias[i]), was = this.acc || acc, before = this.v;
    this.acc = acc;
    this.v = before.map((v, i) => (v + (was[i] + acc[i]) / 2 * dt) * keep);
    this.p = this.p.map((p, i) => p + (before[i] + this.v[i]) / 2 * dt);
    this.moving += dt;
    this.push = (this.push || push).map((v, i) => v + (push[i] - v) * Math.min(1, dt / .05));
    const steady = size(push.map((v, i) => v - this.push[i])) < tune.still[0] && size(push) < tune.wrong && size(now.spin) < tune.still[1];
    this.quiet = steady ? this.quiet + dt * 1000 : 0;
    if (this.quiet >= tune.rest) {
      // The speed left over grew evenly while it moved, so the way gone is off by half of it all along.
      if (this.moving > .2) {
        this.rested = { off: size(this.v) };
        this.bias = this.bias.map((b, i) => b + this.v[i] / (busy ? tune.hurry : this.moving) * tune.blame);
      }
      const over = Math.min(tune.mend, this.moving) / 2;
      this.p = this.p.map((p, i) => p - this.v[i] * over);
      this.v = ZERO; this.moving = 0;
      this.bias = this.bias.map((b, i) => b + (this.push[i] - b) * Math.min(1, dt / tune.learn));
    }
    // A hand that never rests still stays where it is on the whole, so what its pushes add up to is the mistake.
    if (busy) this.bias = this.bias.map((b, i) => b + (push[i] - b) * dt / tune.doubt);
    this.p = this.p.map((p, i) => Math.max(BOX[i][0], Math.min(BOX[i][1], p * (1 - dt / home))));
    const u = this.facing.see(column(now.R, 1)), swung = cross(this.facing.see(now.spin), u).map(c => -c * tune.blade);
    return this.now = { t: now.t, p: this.p.map((p, i) => p + (u[i] - (i === 2)) * tune.blade), v: this.v.map((v, i) => v + swung[i]), n: this.facing.see(column(now.R, 2).map(c => -c)), u };
  }
}

// Runs a recording through the same two steps as a phone in play: { rate, path: every place of the hand,
// moves: from one rest to the next, { from, to, far: the furthest each way, fast: its top speed, off: the
// speed the sensors still claimed once it rested, which should be 0 }, lifts: when it threw a ball up }.
export function replay({ readings, facing, faced = [] }, { Reader, Facing }, tune) {
  const reader = new Reader(), f = new Facing(), hand = new Hand(f, tune), lift = new Lift(), path = [], moves = [], lifts = [];
  const centred = [...faced];              // where the player put the hand back in the middle (record.js)
  let rate = 0, move = null;
  const face = way => { f.f = way; f.r = cross(way, [0, 0, 1]); };
  if (facing) face(facing);
  for (const r of readings) {
    while (centred.length && centred[0][0] <= r[1]) { face(centred.shift().slice(1)); hand.zero(); }
    const now = reader.read(r);
    if (!now) continue;
    if (!f.f) f.set(now.R);
    const h = hand.feed(now);
    rate = reader.rate || rate;
    if (!h) continue;
    path.push(h);
    if (lift.feed(h)) lifts.push(h.t);
    move ||= { from: h.t, far: ZERO, fast: ZERO };
    move.far = move.far.map((v, i) => Math.abs(h.p[i]) > Math.abs(v) ? h.p[i] : v);
    if (size(h.v) > size(move.fast)) move.fast = h.v;
    if (hand.rested) { moves.push({ ...move, to: h.t, off: hand.rested.off }); move = null; }
    else if (hand.quiet >= hand.tune.rest) move = null;
  }
  return { rate, path, moves, lifts };
}
