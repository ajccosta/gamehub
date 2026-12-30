// The ways to answer a question. One entry per kind; types.js says which kind each quiz type is, and boards.js draws them.
//   time: how much of the answering time it gets (1: what the setting says)
//   fits(q, v): whether v is an answer at all
//   share(q, v): how right it is, 0 to 1
//   nearest: true when half the points are for the closest answer and none for speed
//   guess(q, knows, rng): a computer player's answer; `knows`: it knows this one
import { int, one, shuffled } from "./chance.js";

const whole = v => Number.isInteger(v);
const inside = (q, v) => whole(v) && v >= 0 && v < q.options.length;
const distinct = v => new Set(v).size === v.length;

// Kilometres between two places.
export function distance([a, b], [c, d]) {
  const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const FAR_KM = 3000;      // a pin this far off scores nothing
export const DIGITS = 7;         // the longest number that can be typed

export const KINDS = {
  choice: {
    time: 1, fits: inside, share: (q, v) => v === q.right ? 1 : 0,
    guess: (q, knows, rng) => knows ? q.right : int(rng, 0, q.options.length - 1),
  },
  many: {
    time: 1.25, fits: (q, v) => Array.isArray(v) && v.length > 0 && v.length <= q.options.length && distinct(v) && v.every(i => inside(q, i)),
    share: (q, v) => Math.max(0, v.reduce((n, i) => n + (q.right.includes(i) ? 1 : -1), 0) / q.right.length),
    guess: (q, knows, rng) => knows ? q.right : shuffled(rng, q.options.map((_, i) => i)).slice(0, q.right.length),
  },
  order: {
    time: 1.5, fits: (q, v) => Array.isArray(v) && v.length === q.options.length && distinct(v) && v.every(i => inside(q, i)),
    // By pairs the right way round; as good as chance scores nothing.
    share(q, v) {
      let good = 0, all = 0;
      for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) { all++; if (q.right.indexOf(v[i]) < q.right.indexOf(v[j])) good++; }
      return Math.max(0, 2 * good / all - 1);
    },
    guess: (q, knows, rng) => knows ? q.right : shuffled(rng, q.right),
  },
  exact: {
    time: 1.25, fits: (q, v) => whole(v) && v >= 0 && v < 10 ** DIGITS, share: (q, v) => v === q.right ? 1 : 0,
    guess: (q, knows, rng) => knows ? q.right : Math.max(0, q.right + one(rng, [-10, -2, -1, 1, 2, 10])),
  },
  number: {
    time: 1.25, nearest: true, fits: (q, v) => whole(v) && v >= 0 && v < 10 ** DIGITS, share: (q, v) => Math.max(0, 1 - Math.abs(v - q.right) / q.off),
    guess: (q, knows, rng) => Math.max(0, Math.round(q.right + (rng() * 2 - 1) * q.off * (knows ? .2 : 1.1))),
  },
  map: {
    time: 1.25, nearest: true, fits: (q, v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180,
    share: (q, v) => Math.max(0, 1 - distance(v, q.right) / FAR_KM),
    guess(q, knows, rng) {
      const off = knows ? 6 : 30, near = (x, max) => Math.round(Math.max(-max, Math.min(max, x + (rng() * 2 - 1) * off)) * 10) / 10;
      return [near(q.right[0], 84), near(q.right[1], 180)];
    },
  },
};
