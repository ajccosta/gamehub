// A made-up phone, for trying the game without one (`?sensors=fake`) and for tests: it plays out a swing
// of an arm and gives the readings a real phone's browser would, in either of the two habits they have.

import { cross } from "./physics.js";

const DEG = 180 / Math.PI, G = 9.81;
const mul = (a, b) => a.map(row => [0, 1, 2].map(j => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const about = {
  x: a => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]],
  y: a => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]],
  z: a => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]],
};
const col = (m, i) => m.map(r => r[i]);
export function angles(R) {
  if (Math.abs(R[2][1]) > 1 - 1e-9) return [(Math.atan2(R[1][0], R[0][0]) * DEG + 360) % 360, 90 * Math.sign(R[2][1]), 0];   // straight up, two of them turn it alike
  const flip = R[2][2] < 0 ? -1 : 1, b = Math.asin(Math.max(-1, Math.min(1, R[2][1])));
  const beta = flip > 0 ? b : (b >= 0 ? Math.PI : -Math.PI) - b;
  return [((Math.atan2(-R[0][1] * flip, R[1][1] * flip) * DEG) + 360) % 360, beta * DEG, Math.atan2(-R[2][0] * flip, R[2][2] * flip) * DEG];
}

function quaternion(R) {
  const w = Math.sqrt(Math.max(0, 1 + R[0][0] + R[1][1] + R[2][2])) / 2;
  if (w > .1) return [(R[2][1] - R[1][2]) / 4 / w, (R[0][2] - R[2][0]) / 4 / w, (R[1][0] - R[0][1]) / 4 / w, w];
  const i = [0, 1, 2].reduce((a, b) => R[b][b] > R[a][a] ? b : a), j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(1 + R[i][i] - R[j][j] - R[k][k]) * 2, q = [0, 0, 0, (R[k][j] - R[j][k]) / s];
  q[i] = s / 4; q[j] = (R[j][i] + R[i][j]) / s; q[k] = (R[k][i] + R[i][k]) / s;
  return q;
}

// Smoothly from 0 to 1.
const ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * k * (k * (6 * k - 15) + 10); };
const at = (keys, t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const [a, b] = [keys[i], keys[i + 1]]; return a[1] + (b[1] - a[1]) * ease((t - a[0]) / (b[0] - a[0])); };

// A swing: how far the arm reaches back and through (m), how long the forward part takes (s), how much it
// rises, how far the face is closed (degrees; minus is open) or turned to the right, and how much the wrist
// and elbow turn it over the swing. Any of them can also have `side` and `up`: where the hand goes first (m
// to the right and up from the middle), to swing there and come back.
export const STROKES = {
  drive: { back: .3, through: .45, time: .3, rise: .15, closed: 5, turned: 0, sweep: 50 },
  topspin: { back: .3, through: .4, time: .28, rise: .55, closed: 30, turned: 0, sweep: 40 },
  push: { back: .12, through: .3, time: .3, rise: -.12, closed: -30, turned: 0, sweep: 10 },
  flick: { back: 0, through: 0, time: .2, rise: 0, closed: 0, turned: 0, sweep: 60 },
  block: { back: 0, through: .02, time: .3, rise: 0, closed: 0, turned: 0, sweep: 0 },
  lift: { back: 0, through: 0, time: .25, rise: .35, closed: 0, turned: 0, sweep: 0 },
  smash: { back: .4, through: .7, time: .26, rise: -.1, closed: 15, turned: 0, sweep: 70 },
};
const BACK = .35, HOME = .5;

// The readings of a phone that is held still, makes `strokes` ([{ at: ms, ...stroke }], at being about when
// it is fastest) and is held still again. heading: which way (degrees) the big screen lies for the phone's
// compass; ios: the other habit (signs, and rotationRate read the old way when `old`). tilt: how
// far off (degrees) the phone has the floor, which leaves some of gravity in its motion, as real ones do;
// which way it is off drifts round. sway: metres a hand that never quite rests goes to and fro.
export const readings = (strokes, o) => motionOf(strokes, o).readings;
// The same with where the hand really was at each: { readings, truth: [[t, forward, right, up]] }.
// eye: what its camera makes of it: { every: ms, late: ms, noise: m, north: degrees its forward is off, lost: [[from, to]] ms,
// fast: m/s from which it sees nothing, jumps: [[ms, degrees, [x, y, z] m]], from when on its room is turned and moved so }.
export function motionOf(strokes, { until = 3000, rate = 60, from = 0, heading = 0, ios = false, old = false, noise = 0, tilt = 0, sway = 0, seed = 1, eye = null } = {}) {
  const plans = strokes.map(s => {
    const o = { ...STROKES[s.stroke || "drive"], ...s }, peak = o.at / 1000, t0 = peak - o.time / 2 - BACK, t1 = t0 + BACK, t2 = t1 + o.time, t3 = t2 + HOME;
    return { o, t0, t3, x: [[t0, 0], [t1, -o.back], [t2, o.through], [t3, 0]], z: [[t0, 0], [t1, -o.rise * .4], [t2, o.rise * .6], [t3, 0]],
      side: [[t0, 0], [t1, o.side || 0], [t2, o.side || 0], [t3, 0]], up: [[t0, 0], [t1, o.up || 0], [t2, o.up || 0], [t3, 0]],
      sweep: [[t0, 0], [t1, -o.sweep / 2], [t2, o.sweep / 2], [t3, 0]], face: [[t0, 0], [t1, 1], [t2, 1], [t3, 0]] };
  });
  // North is forward before the heading is added; the phone stands up with its back to it.
  const stand = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
  const pose = t => {
    // One stroke runs into the next when they come close together. A swaying hand goes round at three speeds.
    const p = [1.9, 2.7, 1.3].map((w, i) => sway * (Math.sin(w * t + i) - Math.sin(i)));
    let turned = 0, closed = 0;
    for (const q of plans) if (t > q.t0 && t < q.t3) {
      const face = at(q.face, t);
      [at(q.side, t), at(q.x, t), at(q.z, t) + at(q.up, t)].forEach((v, i) => { p[i] += v; });
      turned += q.o.turned * face; closed += q.o.closed * face + at(q.sweep, t);
    }
    const R = mul(about.z(-turned / DEG), mul(about.x(-closed / DEG), stand));
    const h = about.z(-heading / DEG);
    return { at: p, p: h.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), R: mul(h, R) };
  };
  let n = seed;
  const rough = size => { n = (n * 16807) % 2147483647; return (n / 2147483647 - .5) * 2 * size; };
  const out = [], truth = [], e = .001;
  for (let ms = from; ms <= from + until; ms += 1000 / rate) {
    const t = (ms - from) / 1000, [a, b, c] = [pose(t - e), pose(t), pose(t + e)];
    const acc = [0, 1, 2].map(i => (a.p[i] - 2 * b.p[i] + c.p[i]) / e / e), w = [0, 0, 0];
    for (let i = 0; i < 3; i++) cross(col(a.R, i), col(c.R, i)).forEach((v, k) => { w[k] += v / 2 / (2 * e); });
    const lean = G * Math.sin(tilt / DEG);
    acc[0] += lean * Math.cos(t / 3); acc[1] += lean * Math.sin(t / 3);
    const own = v => [0, 1, 2].map(i => col(b.R, i)[0] * v[0] + col(b.R, i)[1] * v[1] + col(b.R, i)[2] * v[2]);
    const s = ios ? -1 : 1, A = own(acc).map(v => s * (v + rough(noise))), H = own([acc[0], acc[1], acc[2] + G]).map(v => s * (v + rough(noise)));
    const r = own(w).map(v => v * DEG + rough(noise * 5));
    truth.push([ms, b.at[1], b.at[0], b.at[2]]);
    out.push(["o", ms, ...angles(b.R)], ["m", ms, ...A, ...H, ...(old ? [r[2], r[0], r[1]] : r)]);
  }
  if (eye) for (let ms = from + 300; ms <= from + until; ms += eye.every || 33) {
    const { late = 50, noise = .002, north = 40, lost = [], fast = Infinity, jumps = [] } = eye, was = ms - late, t = (was - from) / 1000, a = pose(t), b = pose(t + e), top = col(a.R, 1);
    if (lost.some(([x, y]) => was > x && was < y) || Math.hypot(...a.p.map((v, i) => (b.p[i] - v) / e)) > fast) continue;
    // The lens is above the middle; the camera's y is up, and its nought and its north are its own.
    const [, turn, moved] = jumps.filter(([at]) => ms >= at).pop() || [0, 0, [0, 0, 0]], T = about.z((north + turn) / DEG), R = mul(T, a.R), p = T.map(r => [0, 1, 2].reduce((s, i) => s + r[i] * (a.p[i] + top[i] * .06), 0) + rough(noise));
    out.push(["p", ms, p[0] + 1 + moved[0], p[2] - .4 + moved[1], -p[1] + 2 + moved[2], ...quaternion([R[0], R[2], R[1].map(v => -v)])]);
  }
  out.sort((a, b) => a[1] - b[1]);
  return { readings: out, truth };
}
