// The dartboard: the real one, in millimetres from the middle of the bull, x to the right and y up. The
// rules ask it where a dart landed; the picture on the card and the board in the room draw its beds.
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const R = { bull: 6.35, outer: 15.9, treble: [99, 107], double: [162, 170], edge: 225.5, surround: 340 };
export const REACH = 400;                  // mm: as far out as a dart is followed

// Each number's direction out from the bull, rounded so that every device has the same ones.
const DIRS = ORDER.map((_, i) => { const a = i * Math.PI / 10; return [Math.round(Math.sin(a) * 1e6) / 1e6, Math.round(Math.cos(a) * 1e6) / 1e6]; });

// The bed at a point, as {n, m}: the number (25 for the bull, 0 off the beds) and how many times it counts.
export function bedAt(x, y) {
  const d = Math.sqrt(x * x + y * y);
  if (d <= R.bull) return { n: 25, m: 2 };
  if (d <= R.outer) return { n: 25, m: 1 };
  if (d > R.double[1]) return { n: 0, m: 0 };
  let best = 0, most = -Infinity;
  DIRS.forEach(([a, b], i) => { const k = a * x + b * y; if (k > most) { most = k; best = i; } });
  const between = ([lo, hi]) => d >= lo && d <= hi;
  return { n: ORDER[best], m: between(R.treble) ? 3 : between(R.double) ? 2 : 1 };
}
export const points = b => b.n * b.m;
export const sameBed = (a, b) => a.n === b.n && a.m === b.m;
// A dart sticks in the board and in the ring round it; further out it hits the wall and falls.
export const sticks = (x, y) => x * x + y * y <= R.surround * R.surround;

// What a bed is called on a score sheet: T20, D16, 5, 25, Bull, or a dash.
export const nameOf = ({ n, m }) => !n ? "–" : n === 25 ? (m === 2 ? "Bull" : "25") : ["", "", "D", "T"][m] + n;

const SINGLES = [[R.outer, R.treble[0]], [R.treble[1], R.double[0]]];
const RINGS = { 1: SINGLES, 2: [R.double], 3: [R.treble] };
// Every bed: {n, m, i, ring: [from, to]}, i its place round the board. A single has two parts.
export const BEDS = [
  ...ORDER.flatMap((n, i) => [1, 3, 2].flatMap(m => RINGS[m].map(ring => ({ n, m, i, ring })))),
  { n: 25, m: 1, i: 0, ring: [R.bull, R.outer] }, { n: 25, m: 2, i: 0, ring: [0, R.bull] },
];
// The best place to aim for a bed: the middle of it, and of a single's bigger part.
export function centre({ n, m }) {
  if (n === 25) return m === 2 ? [0, 0] : [0, (R.bull + R.outer) / 2];
  const [lo, hi] = m === 1 ? SINGLES[1] : RINGS[m][0], [a, b] = DIRS[ORDER.indexOf(n)], r = (lo + hi) / 2;
  return [a * r, b * r];
}

// Points round a ring from angle a0 to a1 (in twentieths of a turn, clockwise from the top).
export const arc = (r, a0, a1, steps) => [...Array(steps + 1).keys()].map(k => { const a = (a0 + (a1 - a0) * k / steps) * Math.PI / 10; return [Math.sin(a) * r, Math.cos(a) * r]; });
// A bed's outline.
export function outline({ n, i, ring: [lo, hi] }, steps = 3) {
  if (n === 25) return arc(hi, 0, 20, 24).slice(1);
  return [...arc(hi, i - .5, i + .5, steps), ...arc(lo, i - .5, i + .5, steps).reverse()];
}
