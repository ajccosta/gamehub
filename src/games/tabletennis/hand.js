// Where the hand holding the phone is, and how fast it goes, from what the sensors say (sensors.js). The pushes
// on the phone added up give its speed, and the speed added up how far it has gone. Small errors add up
// too, so motion alone is right about a stroke but not about where the hand is after many: what it says is let go
// of within a couple of seconds, towards the middle, where a player's hand mostly is. A push that is there even
// while the hand rests is the sensors' own mistake (a phone a degree wrong about the floor takes some of gravity
// for one), and is taken off from then on. A slow, even move is as steady as a rest, so a rest takes a while to
// be sure of, and never moves the paddle. A wrist turning in place hardly moves the phone, so it hardly
// moves the paddle either.
//
// However well that is tuned, it is rough. A phone that can see its place with its camera (eye.js) isn't: the
// motion then only fills in the time between two of those places and since the last one.

import { cross, size } from "./physics.js";
import { column } from "./sensors.js";
import { Eye, pose } from "./eye.js";

// What there is to tune, in one place; `tools/swings.mjs` tries a recording with other numbers.
export const TUNE = {
  still: [.4, .2], // m/s² the push may waver by, and rad/s it may turn by, for the phone to count as held still
  wrong: .6,       // m/s²: a steady push up to this strong can be the sensors' mistake; more is the hand
  rest: 250,       // ms it has to be so, and
  slow: .3,        // m/s it may seem to go at most, before the hand counts as at rest: a slow even move is steady too
  stop: .05,       // s in which a hand at rest loses the speed it still seemed to have
  learn: 1,        // s of rest it takes to learn the sensors' mistake
  pull: .6,        // 1/s: how firmly the hand is taken back to the middle, as if on a damped spring,
  firm: [.6, 1.5, 1.5], // and after hard swings, whose errors are larger: forward, right, up
  hard: [1, 5],    // m/s² of push over the last while: from where on that gets firmer, and where it is that firm
  while: 1.5,      // s: how long that last while is
  trust: .1,       // s in which the hand follows what the camera says of its place
  blind: 250,      // ms without a word from the camera after which it is motion alone again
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
  constructor(facing, tune = {}) { this.facing = facing; this.tune = { ...TUNE, ...tune }; this.bias = ZERO; this.eye = new Eye(); this.zero(); }
  // The hand is in the middle, now.
  zero() { this.v = ZERO; this.p = ZERO; this.push = null; this.acc = null; this.t = null; this.quiet = 0; this.effort = 0; this.resting = false; this.rested = null; this.past = []; this.zeroed = null; this.looked = -Infinity; this.eye.lose(); }
  // Whether the camera says where it is.
  get seen() { return this.t !== null && this.t - this.looked < this.tune.blind; }

  // Takes the reader's latest picture; gives { t, p: where the paddle is from the middle (m), v: how fast
  // it goes (m/s), n, u: which way the phone's back looks and its top points }, each [forward, right, up].
  feed(now) {
    if (!this.facing.f) return null;
    const { tune } = this, dt = this.t === null ? 0 : Math.min(.1, Math.max(0, (now.t - this.t) / 1000));
    this.t = now.t; this.rested = null; this.zeroed ??= now.t;
    const { seen } = this, push = this.facing.see(now.acc), acc = push.map((v, i) => v - this.bias[i]), was = this.acc || acc, before = this.v;
    this.acc = acc;
    this.push = (this.push || push).map((v, i) => v + (push[i] - v) * Math.min(1, dt / .1));
    this.effort += (size(push) - this.effort) * Math.min(1, dt / tune.while);
    const [easy, hard] = tune.hard, much = Math.max(0, Math.min(1, (this.effort - easy) / (hard - easy)));
    // Motion alone can't tell where the middle is, so what it says is let go of again, slowly enough for a stroke
    // to come through whole. The camera can.
    const pull = tune.firm.map(f => seen ? 0 : tune.pull + (f - tune.pull) * much);
    this.v = before.map((v, i) => v + ((was[i] + acc[i]) / 2 - 2 * pull[i] * v - pull[i] ** 2 * this.p[i]) * dt);
    this.p = this.p.map((p, i) => p + (before[i] + this.v[i]) / 2 * dt);
    const steady = size(push.map((v, i) => v - this.push[i])) < tune.still[0] && size(push) < tune.wrong && size(now.spin) < tune.still[1];
    this.quiet = steady ? this.quiet + dt * 1000 : 0;
    const resting = this.quiet >= tune.rest && (seen || size(this.v) < tune.slow);
    if (resting && !this.resting) this.rested = { off: size(this.v) };
    this.resting = resting;
    if (resting && !seen) {
      this.v = this.v.map(v => v * Math.exp(-dt / tune.stop));
      this.bias = this.bias.map((b, i) => b + (this.push[i] - b) * Math.min(1, dt / tune.learn));
    }
    const inside = (p, i) => Math.max(BOX[i][0], Math.min(BOX[i][1], p));
    if (!seen) this.p = this.p.map(inside);
    const n = this.facing.see(column(now.R, 2).map(c => -c)), u = this.facing.see(column(now.R, 1)), swung = cross(this.facing.see(now.spin), u).map(c => -c * tune.blade);
    this.past.push({ t: now.t, p: this.p, u, n, spin: now.spin });
    if (this.past.length > 2 && this.past[1].t < now.t - 400) this.past.shift();
    return this.now = { t: now.t, p: this.p.map((p, i) => inside(p, i) + (u[i] - (i === 2)) * tune.blade), v: this.v.map((v, i) => v + swung[i]), n, u };
  }

  // Takes a place from the camera, a reading of kind "p". It is of a moment ago, so what it puts right then is
  // carried on to now, and what keeps having to be put right is the sensors' mistake.
  look(reading) {
    if (this.t === null) return;
    const now = pose(reading);
    if (Math.abs(now.t - this.t) > 1000) now.t = this.t;       // a phone whose motion carries another clock
    const at = this.eye.see(now, this.past, this.zeroed);
    if (!at) return;
    const { past, tune } = this, fresh = this.t - this.looked > tune.blind, dt = Math.max(.005, Math.min(.1, at.dt / 1000));
    this.looked = this.t;
    let i = past.findIndex(e => e.t >= at.t);
    if (i < 0) i = past.length - 1;
    const a = past[Math.max(0, i - 1)], b = past[i], part = b.t > a.t ? Math.max(0, Math.min(1, (at.t - a.t) / (b.t - a.t))) : 1;
    const off = at.p.map((v, k) => v - (a.p[k] + (b.p[k] - a.p[k]) * part)), k = Math.exp(-dt / tune.trust);
    // Back in sight after a while: there at once. Otherwise as evenly as can be without overshooting.
    const p = off.map(v => fresh ? v : v * (1 - k ** 3)), v = off.map(v => fresh ? 0 : v * 1.5 * (1 - k) ** 2 * (1 + k) / dt);
    for (const e of past) e.p = e.p.map((c, j) => c + p[j] + v[j] * Math.max(0, e.t - at.t) / 1000);
    this.p = past[past.length - 1].p;
    this.v = this.v.map((c, j) => c + v[j]);
    if (!fresh) this.bias = this.bias.map((c, j) => Math.max(-2, Math.min(2, c - off[j] * (1 - k) ** 3 / dt / dt)));
  }
}

// Runs a recording through the same two steps as a phone in play: { rate, path: every place of the hand,
// moves: from one rest to the next, { from, to, far: the furthest each way, fast: its top speed, off: the
// speed the sensors still claimed once it rested, which should be 0 }, lifts: when it threw a ball up }.
// `blind` leaves the camera's places out, to see how far motion alone strays from them.
export function replay({ readings, facing, faced = [] }, { Reader, Facing }, tune, { blind = false } = {}) {
  const reader = new Reader(), f = new Facing(), hand = new Hand(f, tune), lift = new Lift(), path = [], moves = [], lifts = [];
  const centred = [...faced];              // where the player put the hand back in the middle (record.js)
  let rate = 0, move = null;
  const face = way => { f.f = way; f.r = cross(way, [0, 0, 1]); };
  if (facing) face(facing);
  for (const r of readings) {
    while (centred.length && centred[0][0] <= r[1]) { face(centred.shift().slice(1)); hand.zero(); }
    if (r[0] === "p") { if (!blind && f.f) hand.look(r); continue; }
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
    else if (hand.resting) move = null;
  }
  return { rate, path, moves, lifts };
}
