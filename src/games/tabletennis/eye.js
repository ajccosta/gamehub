// Where the phone is, from its own camera (camera.js), in the same directions and from the same middle as the
// hand (hand.js). A place it gives is true but late, and has its own idea of where north and nought are:
// the first are worked out by comparing how it saw the phone turn with how the phone felt it, the others
// when the hand is put in the middle. That idea can change from one frame to the next: a phone that finds out it
// had the room wrong puts everything elsewhere and turned another way at once, though the hand never moved. What
// the motion sensors say tells such a jump from a stroke (hand.js `look`), and the room is then taken over anew
// from where the hand is (`hold`).
import { cross, dot, size, unit } from "./physics.js";

const LENS = .06;                    // m from the phone's middle to its camera, towards its top
const LAGS = Array.from({ length: 16 }, (_, i) => i * 10);      // ms it may be late by
const LATE = 50;                     // until that is known
const SURE = 40;                     // (rad/s)², added up: turning enough to tell
const SOON = 500;                    // ms after the hand is put in the middle in which its place can still be matched
const TURN = Math.cos(20 * Math.PI / 180);   // the room turned by more than this against what the phone felt has jumped

// A reading ["p", t, x, y, z, qx, qy, qz, qw], whose y is up and whose phone looks along -z, with z up: its
// place, and which way its back looks and its top points.
export function pose([, t, x, y, z, a, b, c, w]) {
  const level = v => [v[0], -v[2], v[1]];
  return { t, p: level([x, y, z]), q: [a, b, c, w], back: level([-2 * (a * c + w * b), -2 * (b * c - w * a), -(1 - 2 * (a * a + b * b))]), top: level([2 * (a * b - w * c), 1 - 2 * (a * a + c * c), 2 * (b * c + w * a)]) };
}
const between = (list, t, get) => {
  const i = list.findIndex(e => e.t >= t);
  if (i <= 0) return get(i ? list[list.length - 1] : list[0]);
  const a = list[i - 1], b = list[i], k = (t - a.t) / (b.t - a.t), y = get(b);
  return get(a).map((v, j) => v + (y[j] - v) * k);
};

export class Eye {
  constructor() { this.miss = LAGS.map(() => 0); this.seen = 0; this.last = null; this.lag = LATE; this.lose(); }
  lose() { this.f = null; this.from = null; this.doubt = false; }
  get placed() { return !!this.f; }

  // One pose, and what the hand was like of late: [{ t, p, u, n, spin }]. Gives { t: when that was, dt: ms since the
  // pose before, p: where the hand was then, turned: the room isn't the way round it was }, or null while its middle
  // isn't known.
  see(now, past, zeroed) {
    const last = this.last;
    this.last = now;
    if (!past.length) return null;
    if (last && now.t > last.t && now.t - last.t < 100) this.time(last, now, past);
    const t = now.t - this.lag, was = get => between(past, t, get), u = was(e => e.u), p = now.p.map((v, i) => v - (i === 2 ? u[2] * LENS : 0));
    // The phone's back looks the same way for both, and its top points the same way.
    const way = unit([[was(e => e.n), now.back], [u, now.top]].reduce((f, [felt, saw]) => f.map((v, i) => v + felt[0] * saw[i] - felt[1] * [saw[1], -saw[0]][i]), [0, 0]).concat(0));
    this.at = { p, u, way };
    if (!this.f) {
      if (zeroed === null || now.t - zeroed > SOON) return null;
      this.hold(was(e => e.p));
    }
    return { t, dt: last ? now.t - last.t : 0, p: this.level(p, u).map((v, i) => v - this.from[i]), turned: dot(way, this.f) < TURN };
  }
  // Where it saw the phone last is where the hand was then, whatever it made of the room before.
  hold(hand) {
    const { p, u, way } = this.at;
    this.f = way;
    this.r = cross(way, [0, 0, 1]);
    this.from = this.level(p, u).map((v, i) => v - hand[i]);
  }
  level(p, u) { return [dot(p, this.f) - u[0] * LENS, dot(p, this.r) - u[1] * LENS, p[2]]; }

  // How late it is: the delay at which the turning it saw fits the turning that was felt.
  time(a, b, past) {
    const w = 2 * Math.acos(Math.min(1, Math.abs(a.q.reduce((s, v, i) => s + v * b.q[i], 0)))) / (b.t - a.t) * 1000, mid = (a.t + b.t) / 2;
    if (mid - LAGS[LAGS.length - 1] < past[0].t) return;
    const felt = LAGS.map(l => between(past, mid - l, e => [size(e.spin)])[0]), most = Math.max(w, ...felt);
    if (most < 1) return;
    this.seen = this.seen * .995 + (Math.max(...felt) - Math.min(...felt)) ** 2;
    this.miss = this.miss.map((m, i) => m * .995 + (w - felt[i]) ** 2);
    if (this.seen > SURE) this.lag += (LAGS[this.miss.indexOf(Math.min(...this.miss))] - this.lag) * .1;
  }
}
