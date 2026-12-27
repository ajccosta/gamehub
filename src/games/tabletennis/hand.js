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
// motion then only fills in the time between two of those places and since the last one. But a camera loses its way
// in the room too, for seconds, and what that leaves the hand off by nothing can tell from a hand held out there. So
// the place it gives is drawn to the middle as well (`draw`), so that no error stays: gently while there is no reason to
// doubt the camera, for that takes the paddle from where the hand is, and firmly after its room jumped. The draw moves the place only, never the speed, so a stroke's strength and moment are untouched.

import { cross, size } from "./physics.js";
import { Reader, Facing, column } from "./sensors.js";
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
  back: 1,         // m it may be off when back in sight after that; more is another room
  jump: .2,        // m between two of the camera's frames that the motion knows nothing of: the room moved, not the hand
  drawn: [1, 6],   // s in which the paddle comes back to the middle on its own: with the hand still, and going at `quick`
  quick: .8,       // m/s or faster,
  unsure: [.4, 1.5], // and the same when its place is in doubt
  doubt: [.2, .15], // m the place may be off for each time the room jumped, and from how much on it is as unsure as that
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
  zero() { this.v = ZERO; this.p = ZERO; this.push = null; this.acc = null; this.t = null; this.quiet = 0; this.effort = 0; this.resting = false; this.rested = null; this.past = []; this.zeroed = null; this.looked = -Infinity; this.doubt = 0; this.eye.lose(); }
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
    // The camera is mostly lost in mid-stroke, and what it was putting right just then is that stroke's or its own
    // mistake, not one that lasts: motion alone goes astray less without it.
    if (!seen && this.sighted) this.bias = ZERO;
    this.sighted = seen;
    if (resting && !seen) {
      this.v = this.v.map(v => v * Math.exp(-dt / tune.stop));
      this.bias = this.bias.map((b, i) => b + (this.push[i] - b) * Math.min(1, dt / tune.learn));
    }
    const inside = (p, i) => Math.max(BOX[i][0], Math.min(BOX[i][1], p));
    if (!seen) this.p = this.p.map(inside);
    const n = this.facing.see(column(now.R, 2).map(c => -c)), u = this.facing.see(column(now.R, 1)), swung = cross(this.facing.see(now.spin), u).map(c => -c * tune.blade);
    if (seen) this.draw(dt);
    this.past.push({ t: now.t, p: this.p, u, n, spin: now.spin });
    if (this.past.length > 2 && this.past[1].t < now.t - 400) this.past.shift();
    return this.now = { t: now.t, p: this.p.map((p, i) => inside(p, i) + (u[i] - (i === 2)) * tune.blade), v: this.v.map((v, i) => v + swung[i]), n, u };
  }

  modest() { const far = size(this.bias); return far > this.tune.wrong ? this.bias.map(b => b * this.tune.wrong / far) : this.bias; }
  // The hand was elsewhere all along, by this much, and so was the room.
  shift(by) {
    const add = p => p.map((v, i) => v + by[i]);
    this.p = add(this.p);
    this.past = this.past.map(e => ({ ...e, p: add(e.p) }));
    if (this.eye.placed) this.eye.from = this.eye.from.map((v, i) => v - by[i]);
  }
  // Where the camera has the hand can be wrong by any amount after its room jumped, and nothing tells by how much. So
  // the middle is always on its way to where the hand is: slowly while the hand goes somewhere, faster while it waits,
  // and faster still while there is reason to doubt the place. What has been drawn is no longer in doubt.
  // Only the place is drawn, not the speed: a stroke is as hard and as early as it was.
  draw(dt) {
    const { drawn, unsure, quick, doubt: [, full] } = this.tune, idle = Math.max(0, 1 - size(this.v) / quick);
    const [sure, not] = [drawn, unsure].map(([still, going]) => 1 / going + (1 / still - 1 / going) * idle);
    const part = Math.min(1, dt * (sure + (not - sure) * Math.min(1, this.doubt / full)));
    this.doubt *= 1 - part;
    this.shift(this.p.map(c => -c * part));
  }

  // Takes a place from the camera, a reading of kind "p". It is of a moment ago, so what it puts right then is
  // carried on to now, and what keeps having to be put right is the sensors' mistake. Gives what it made of it, a
  // reading of kind "e": [.., how: 0 nothing, 1 followed it, 2 back in sight and there at once, 3 the room had moved and
  // the hand stays where it was, ..].
  look(reading) {
    const said = (how, off, p) => ["e", reading[1], how, this.eye.lag, ...off, ...p];
    if (this.t === null || !this.facing.f) return said(0, ZERO, ZERO);
    const now = pose(reading);
    if (Math.abs(now.t - this.t) > 1000) now.t = this.t;       // a phone whose motion carries another clock
    const at = this.eye.see(now, this.past, this.zeroed);
    if (!at) return said(0, ZERO, this.p);
    const { past, tune } = this, fresh = this.t - this.looked > tune.blind, dt = Math.max(.005, Math.min(.1, at.dt / 1000));
    let i = past.findIndex(e => e.t >= at.t);
    if (i < 0) i = past.length - 1;
    const a = past[Math.max(0, i - 1)], b = past[i], part = b.t > a.t ? Math.max(0, Math.min(1, (at.t - a.t) / (b.t - a.t))) : 1;
    const own = a.p.map((v, k) => v + (b.p[k] - v) * part), off = at.p.map((v, k) => v - own[k]);
    if (at.turned || size(off) > (fresh ? tune.back : tune.jump)) {
      // The room is taken over from where the motion has the hand, so this says nothing of whether the motion is right:
      // it doesn't count as seeing the hand, and when nothing else comes for a while it is motion alone, brakes and all.
      this.eye.hold(own);
      this.bias = this.modest();
      this.doubt = Math.min(1, this.doubt + tune.doubt[0]);
      return said(3, off, this.p);
    }
    this.looked = this.t;
    const k = Math.exp(-dt / tune.trust);
    // Back in sight after a while: there at once. Otherwise as evenly as can be without overshooting.
    const p = off.map(v => fresh ? v : v * (1 - k ** 3)), v = off.map(v => fresh ? 0 : v * 1.5 * (1 - k) ** 2 * (1 + k) / dt);
    for (const e of this.past) e.p = e.p.map((c, j) => c + p[j] + v[j] * Math.max(0, e.t - at.t) / 1000);
    this.p = this.past[this.past.length - 1].p;
    this.v = this.v.map((c, j) => c + v[j]);
    if (!fresh) this.bias = this.bias.map((c, j) => Math.max(-2, Math.min(2, c - off[j] * (1 - k) ** 3 / dt / dt)));
    return said(fresh ? 2 : 1, off, this.p);
  }
}

// What each kind of reading does. The others only tell about it.
const TAKES = {
  o: (f, r) => f.move(r),
  m: (f, r) => f.move(r),
  p: (f, r) => ({ made: f.hand.look(r) }),
  z: (f, [, , ...way]) => { f.face(way); f.hand.zero(); },
  // It sees the room anew each time it starts, so the hand has to be put in the middle again.
  c: (f, [, , state]) => { if (state === "starting") f.hand.eye.lose(); if (state === "on") f.face(null); },
};
// All of following a hand: it takes readings and nothing else, on a phone in play and in a recording alike, so that
// the one comes out as the other did. take(r) gives { at: what Hand.feed says, lifted: a ball was thrown up } or
// { made: what Hand.look says } or nothing.
export class Follow {
  constructor(tune) { this.reader = new Reader(); this.facing = new Facing(); this.hand = new Hand(this.facing, tune); this.lift = new Lift(); }
  take(r) { return TAKES[r[0]] && TAKES[r[0]](this, r) || {}; }
  face(way) { this.facing.f = way; this.facing.r = way && cross(way, [0, 0, 1]); }
  move(r) {
    const now = this.reader.read(r);
    if (now && this.guess && !this.facing.f) this.facing.set(now.R);
    const at = now && this.hand.feed(now);
    return at && { at, lifted: this.lift.feed(at) };
  }
  // The player says the big screen is behind the phone: the reading that puts the hand in the middle, or null if it lies flat.
  centre(t) {
    const f = new Facing();
    return this.reader.now && f.set(this.reader.now.R) ? ["z", t, ...f.f] : null;
  }
  // Everything it goes by, as a reading of kind "s", and back from one.
  state(t) { return ["s", t, Object.fromEntries(KEPT.map(([name, of]) => [name, pack(of(this))]))]; }
  restore([, , state]) {
    for (const [name, of] of KEPT) if (state[name]) Object.assign(of(this), unpack(state[name]));
    const { reader } = this;
    if (reader.prev && JSON.stringify(reader.prev.R) === JSON.stringify(reader.R)) reader.prev.R = reader.R;
  }
}
const KEPT = [["reader", f => f.reader], ["facing", f => f.facing], ["hand", f => f.hand], ["eye", f => f.hand.eye], ["lift", f => f.lift]];
const APART = new Set(["facing", "eye", "tune", "now"]);            // parts kept on their own, and what comes out of the rest
const NEVER = 1e15, plain = v => typeof v === "number" ? Number.isFinite(v) ? +v.toFixed(6) : Math.sign(v) * NEVER : Array.isArray(v) ? v.map(plain) : v && typeof v === "object" ? pack(v, new Set()) : v;
const pack = (o, apart = APART) => Object.fromEntries(Object.entries(o).filter(([k, v]) => !apart.has(k) && v !== undefined).map(([k, v]) => [k, plain(v)]));
const unpack = o => JSON.parse(JSON.stringify(o));

// Runs a recording through the same two steps as a phone in play: { rate, path: every place of the hand,
// moves: from one rest to the next, { from, to, far: the furthest each way, fast: its top speed, off: the
// speed the sensors still claimed once it rested, which should be 0 }, lifts: when it threw a ball up }.
// `made`: what it made of each of the camera's places, and `was`: what the phone had, if the recording says.
// `blind` leaves the camera's places out, to see how far motion alone strays from them.
export function replay({ readings, facing, faced = [] }, tune, { blind = false } = {}) {
  const follow = new Follow(tune), { hand, reader } = follow, path = [], moves = [], lifts = [], made = [], was = [];
  // Recordings from before the readings told where the hand was put in the middle say so on the side (record.js).
  const told = readings.some(r => r[0] === "s"), centred = told ? [] : faced.map(([t, ...way]) => ["z", t, ...way]);
  let rate = 0, move = null, begun = false;
  follow.guess = !told;
  if (facing && !told) follow.face(facing);
  for (const r of readings) {
    while (centred.length && centred[0][1] <= r[1]) follow.take(centred.shift());
    if (r[0] === "e") was.push(r);
    if (r[0] === "s" && !begun) { begun = true; follow.restore(r); path.length = moves.length = lifts.length = made.length = was.length = 0; move = null; }
    if (blind && r[0] === "p") continue;
    const { at: h, lifted, made: m } = follow.take(r);
    if (m) made.push(m);
    rate = reader.rate || rate;
    if (!h) continue;
    path.push(h);
    if (lifted) lifts.push(h.t);
    move ||= { from: h.t, far: ZERO, fast: ZERO };
    move.far = move.far.map((v, i) => Math.abs(h.p[i]) > Math.abs(v) ? h.p[i] : v);
    if (size(h.v) > size(move.fast)) move.fast = h.v;
    if (hand.rested) { moves.push({ ...move, to: h.t, off: hand.rested.off }); move = null; }
    else if (hand.resting) move = null;
  }
  return { rate, path, moves, lifts, made, was };
}
