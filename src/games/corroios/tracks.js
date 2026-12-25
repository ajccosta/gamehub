// The track: hand-made stretches (one line each), dealt out by a seed, so every device builds the same
// one and it never ends. The whole of a stretch is drawn in columns of ROWS tiles.
//
// A stretch is a list of pieces, "width top/bottom", then what else is there:
//   top, bottom   how many tiles thick the ceiling and the floor are, from the edge of the screen (0: open,
//                 and a runner who goes out there is gone)
//   m4-6          tiles in the middle, rows 4 to 6 (rows count from 0 at the top), any number of them
//   v ^           a boost strip on the floor (v) or under the ceiling (^)
// Before and after each stretch come JOIN plain columns, and it may be dealt upside down.
// test/corroios.test.mjs proves that every stretch can be run, either way up, from floor and ceiling, at
// every speed, without once touching a wall and with room for each flip: so can whatever a seed deals.
export const T = 40, ROWS = 11, THICK = 2, JOIN = [5, 2];   // plain columns before and after a stretch
const START = 16;   // plain columns to start on

export const STRETCHES = [
  // Learning to flip.
  { id: "hole", hard: 1, plan: "4 2/0" },
  { id: "bump", hard: 1, plan: "2 2/3" },
  { id: "long-hole", hard: 1, plan: "9 2/0" },
  { id: "block", hard: 1, plan: "3 2/5" },
  { id: "there-and-back", hard: 1, plan: "4 2/0, 7 2/2, 4 0/2" },
  { id: "one-up-one-down", hard: 1, plan: "2 2/4, 7 2/2, 2 4/2" },
  { id: "first-boost", hard: 1, plan: "3 2/2, 1 2/2 v, 5 2/2, 4 2/0" },
  // Two things in a row.
  { id: "stairs", hard: 2, plan: "3 2/3, 3 2/4, 3 2/5, 2 2/2" },
  { id: "low-roof", hard: 2, plan: "7 4/2, 1 2/2, 5 0/2" },
  { id: "wide-open", hard: 2, plan: "5 2/3, 5 0/3, 4 3/3, 6 3/0" },
  { id: "table", hard: 2, plan: "3 2/2, 9 2/0 m5-5, 3 2/2" },
  { id: "teeth", hard: 2, plan: "1 2/3, 6 2/2, 1 3/2, 6 2/2, 1 2/3" },
  { id: "bridge", hard: 2, plan: "3 2/2, 5 2/0, 4 2/2, 5 2/0" },
  { id: "boost-or-safe", hard: 2, plan: "4 2/2, 2 2/2 v, 5 2/2, 3 2/4, 3 2/2" },
  { id: "swap", hard: 2, plan: "4 0/2, 6 3/3, 4 2/0" },
  // Shorter ground, narrower tunnels.
  { id: "tunnel", hard: 3, plan: "4 3/3, 3 4/3, 4 3/3, 3 3/4" },
  { id: "islands", hard: 3, plan: "4 0/2, 5 3/3, 5 2/0, 5 2/2, 4 0/2" },
  { id: "two-floors", hard: 3, plan: "3 2/2, 12 2/2 m5-5, 3 2/2, 4 2/0" },
  { id: "crooked", hard: 3, plan: "5 2/4, 5 2/2, 5 4/2, 5 2/2, 3 2/4" },
  { id: "table-gap", hard: 3, plan: "3 2/2, 6 0/0 m5-5, 4 2/2, 4 0/2" },
  { id: "boost-tunnel", hard: 3, plan: "3 3/3, 1 3/3 v ^, 6 3/3, 4 3/0, 3 3/3" },
  { id: "tall-block", hard: 3, plan: "2 2/3, 3 2/5, 7 2/2, 2 3/2, 3 5/2" },
  // Flip, land, flip.
  { id: "stitches", hard: 4, plan: "5 3/2, 4 3/0, 4 3/3, 4 0/3, 4 3/3, 4 3/0" },
  { id: "needle", hard: 4, plan: "4 4/3, 6 2/2, 3 2/0, 7 2/2, 3 0/2" },
  { id: "high-road", hard: 4, plan: "3 2/2, 5 0/0 m5-5, 3 2/0 m5-5, 5 0/0 m5-5, 3 2/2" },
  { id: "saw", hard: 4, plan: "2 3/4, 5 3/3, 2 4/3, 5 3/3, 2 3/4, 5 3/3, 2 4/3" },
  { id: "boosted-stitches", hard: 4, plan: "2 2/2 v ^, 6 2/2, 4 2/0, 6 2/2, 4 0/2" },
  { id: "stepping-stones", hard: 4, plan: "5 2/3, 5 0/3, 3 0/3 m3-3, 5 3/3, 5 3/0" },
];

// What a tile is: 0 air, 1 solid, and the boost strips, air a runner is quickened by.
export const AIR = 0, SOLID = 1, BOOST_DOWN = 2, BOOST_UP = 3;

function column(top, bottom, extra = []) {
  const c = Array.from({ length: ROWS }, (_, r) => r < top || r >= ROWS - bottom ? SOLID : AIR);
  for (const e of extra) {
    if (e === "v") c[ROWS - bottom - 1] = BOOST_DOWN;
    else if (e === "^") c[top] = BOOST_UP;
    else { const [a, b] = e.slice(1).split("-").map(Number); for (let r = a; r <= b; r++) c[r] = SOLID; }
  }
  return c;
}
const PLAIN = column(THICK, THICK);
const TURNED = [AIR, SOLID, BOOST_UP, BOOST_DOWN];
const plain = n => Array.from({ length: n }, () => PLAIN);

// A stretch's columns with its joins, upside down if `turned`.
export function columns(s, turned = false) {
  const out = plain(JOIN[0]);
  for (const piece of s.plan.split(",")) {
    const [n, sides, ...extra] = piece.trim().split(/\s+/), c = column(...sides.split("/").map(Number), extra);
    for (let i = 0; i < Number(n); i++) out.push(c);
  }
  out.push(...plain(JOIN[1]));
  return turned ? out.map(c => c.map(v => TURNED[v]).reverse()) : out;
}

// A number in [0, 1) from whole numbers, the same on every device.
export function draw(...ns) {
  let h = 2166136261;
  for (const n of ns) {
    h = Math.imul(h ^ (n | 0), 16777619); h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  }
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// The kth stretch of a track: harder ones come in as it goes on and easy ones go out, never the same as
// `was`, the one before.
const HARDEST = Math.max(...STRETCHES.map(s => s.hard));
export function deal(seed, k, was = null) {
  const top = Math.min(HARDEST, 1 + Math.floor((k + 1) / 3)), low = Math.min(top - 1, Math.floor((k + 1) / 5));
  const fits = STRETCHES.filter(s => s.hard >= low && s.hard <= top && s !== was);
  return { s: fits[Math.floor(draw(seed, k, 1) * fits.length)], turned: draw(seed, k, 2) < .5 };
}

// The track of a seed, built as far as anybody has looked. Only a memo: the seed says it all.
const built = new Map();
export function trackOf(seed) {
  let tr = built.get(seed);
  if (!tr) {
    if (built.size > 8) built.delete(built.keys().next().value);
    built.set(seed, tr = { seed, cols: plain(START), k: 0, was: null });
  }
  return tr;
}
export function colAt(tr, i) {
  if (i < 0) return PLAIN;
  while (i >= tr.cols.length) {
    const { s, turned } = deal(tr.seed, tr.k++, tr.was);
    tr.was = s;
    tr.cols.push(...columns(s, turned));
  }
  return tr.cols[i];
}
