// The room Real Pool is played in and its table, as flat faces in space: lists the walking view (walk.js)
// puts into perspective. A face is {points: [[x, y, z]…], fill} and maybe
//   line    a colour: it's a line, not an area
//   from    {at, n}: only seen from the side n points to
//   layer   which layer it's in; for rails and cushions, `side` {at, n}: "near" when you stand out past it
//           (then it's in front of the balls), else "far"
// The table's shapes come from the physics' geometry and its colours from art.js, as in the view from above.
import { geometry } from "./physics.js";
import { COLORS as c } from "./art.js";

export const FLOOR = -80;                  // cm: the cloth is this high
const WALL = 700, MARGIN = 245;            // the walls' height above the cloth (out of sight even on a tall phone), and how far they are from the cushions
export const top = t => 1.55 * t.R;        // the rails' height above the cloth
const nose = t => 1.27 * t.R;              // the cushions' edge
export const deep = t => 1.55 * t.R;       // a cushion, from its edge to the wood

const ROOM = { floor: "#6d5340", board: "#5f4737", rug: "#7a3b3b", rugEdge: "#d9b98a", walls: ["#46596b", "#3f5161", "#46596b", "#3f5161"], skirting: "#e8efe9",
  frame: "#d9b98a", wood: "#6b4226", dark: "#3b2a1e", glass: "#9fc4dd", pane: "#e8efe9", light: "#f7f4ea", red: "#d63a2f", green: "#2e8b4f", leg: "#3b2416" };

export const ring = (x, y, z, r, n = 20) => [...Array(n).keys()].map(i => { const a = i / n * 2 * Math.PI; return [x + r * Math.cos(a), y + r * Math.sin(a), z]; });

// What hangs on the walls: on which one, how far along it (0..1), and shapes: a box [left, low, right,
// high] or a disc [along, high, radius], in cm from there and up from the floor.
const cueAt = x => ({ box: [x - 1, 62, x + 1, 205], fill: ROOM.frame });
const pane = (x, z) => ({ box: [x, z, x + 48, z + 48], fill: ROOM.glass });
const windowShapes = [{ box: [-57, 95, 57, 209], fill: ROOM.pane }, pane(-52, 100), pane(4, 100), pane(-52, 156), pane(4, 156)];
const THINGS = [
  { wall: 0, at: .28, shapes: windowShapes },
  { wall: 0, at: .72, shapes: windowShapes },
  { wall: 1, at: .5, shapes: [{ disc: [0, 172, 34], fill: ROOM.dark }, { disc: [0, 172, 27], fill: ROOM.light }, { disc: [0, 172, 20], fill: ROOM.green }, { disc: [0, 172, 16], fill: ROOM.light }, { disc: [0, 172, 6], fill: ROOM.red }] },
  { wall: 2, at: .35, shapes: [{ box: [-46, 55, 46, 70], fill: ROOM.wood }, { box: [-46, 178, 46, 188], fill: ROOM.wood }, ...[-36, -18, 0, 18, 36].map(cueAt)] },
  { wall: 2, at: .72, shapes: [{ box: [-50, 115, 50, 195], fill: ROOM.frame }, { box: [-44, 121, 44, 189], fill: c.cloth }, { disc: [-14, 148, 13], fill: c.cue }, { disc: [16, 160, 13], fill: ROOM.red }] },
  { wall: 3, at: .3, shapes: [{ box: [-50, 0, 50, 212], fill: ROOM.pane }, { box: [-43, 0, 43, 205], fill: ROOM.wood }, { box: [-32, 115, 32, 190], fill: ROOM.dark }, { box: [-32, 20, 32, 95], fill: ROOM.dark }, { disc: [36, 104, 3.5], fill: ROOM.frame }] },
];

// The four sides of a box `m` wider than the cushions, each from its first corner to its second, with
// `n` pointing out of it.
const boxSides = (t, m) => {
  const p = [[-m, -m], [t.L + m, -m], [t.L + m, t.W + m], [-m, t.W + m]], n = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  return n.map((n, i) => ({ a: p[i], b: p[(i + 1) % 4], n }));
};

export function room(t) {
  const list = [], add = (points, fill, more) => list.push({ layer: "room", points, fill, ...more });
  const [near, right, far] = boxSides(t, MARGIN), z = FLOOR, floor = (m, fill) => add(boxSides(t, m).map(s => [...s.a, z]), fill);
  floor(MARGIN, ROOM.floor);
  for (let y = near.a[1] + 40; y < far.a[1]; y += 40) add([[near.a[0], y, z], [right.a[0], y, z]], "none", { line: ROOM.board });
  floor(t.rail + 105, ROOM.rugEdge); floor(t.rail + 98, ROOM.rug);
  add(boxSides(t, t.rail + 14).map(s => [...s.a, z]), "#000", { opacity: .3 });
  const walls = boxSides(t, MARGIN).map(({ a, b, n }) => ({ a, d: [-n[1], n[0]], len: Math.hypot(b[0] - a[0], b[1] - a[1]) }));
  // Along a wall from the left as you face it, up from the floor.
  const on = ({ a, d }, u, h) => [a[0] + d[0] * u, a[1] + d[1] * u, z + h];
  const box = (w, [l, lo, r, hi], fill) => add([on(w, l, lo), on(w, r, lo), on(w, r, hi), on(w, l, hi)], fill);
  walls.forEach((w, i) => { box(w, [0, 0, w.len, WALL - z], ROOM.walls[i]); box(w, [0, 0, w.len, 11], ROOM.skirting); });
  for (const { wall, at, shapes } of THINGS) {
    const w = walls[wall], u = w.len * at;
    for (const { box: b, disc, fill } of shapes) b ? box(w, [u + b[0], b[1], u + b[2], b[3]], fill)
      : add(ring(0, 0, 0, disc[2]).map(([x, y]) => on(w, u + disc[0] + x, disc[1] + y)), fill);
  }
  return list;
}

export function table(t, variant) {
  const { L, W, rail } = t, geo = geometry(t), d = deep(t), h = top(t), e = nose(t), list = [];
  const add = (layer, points, fill, more) => list.push({ layer, points, fill, ...more });
  const flat = (x, y, z = 0) => [x, y, z];
  // The body: legs, and a skirt with its corners cut.
  const cut = rail * .6, outer = boxSides(t, rail).map(({ a, b, n }) => {
    const x = -n[1], y = n[0];
    return { a: [a[0] + x * cut, a[1] + y * cut], b: [b[0] - x * cut, b[1] - y * cut], n };
  });
  const wall = (layer, a, b, n, lo, hi, fill) => add(layer, [[...a, lo], [...b, lo], [...b, hi], [...a, hi]], fill, { from: { at: a, n } });
  for (const [x, y] of [[8, 8], [L - 8, 8], [L - 8, W - 8], [8, W - 8]]) {
    const p = [[x - 8, y - 8], [x + 8, y - 8], [x + 8, y + 8], [x - 8, y + 8]];
    outer.forEach(({ n }, i) => wall("legs", p[i], p[(i + 1) % 4], n, FLOOR, -8, ROOM.leg));
  }
  outer.forEach(({ a, b, n }, i) => {
    const next = outer[(i + 1) % 4];
    wall("body", a, b, n, -16, h, c.railEdge);
    wall("body", b, next.a, [n[0] + next.n[0], n[1] + next.n[1]], -16, h, c.railEdge);
  });
  // The wood on top, a side at a time, with its diamonds.
  const inner = boxSides(t, d), o = (d + rail) / 2, half = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, h];
  outer.forEach(({ a, b, n }, i) => {
    const side = { at: inner[i].a, n }, long = i % 2 === 0, count = long ? 8 : 4;
    add("rail", [[...inner[i].a, h], half(outer[(i + 3) % 4].b, a), [...a, h], [...b, h], half(b, outer[(i + 1) % 4].a), [...inner[i].b, h]], c.rail, { side });
    for (let k = 1; k < count; k++) if (!long || k !== 4)
      add("rail", ring(long ? L * k / count : n[0] < 0 ? -o : L + o, long ? n[1] < 0 ? -o : W + o : W * k / count, h, rail * .07, 8), c.spot, { side });
  });
  // The cloth, its markings, and the pockets: the hole in the cloth and the wood behind it.
  add("cloth", inner.map(s => flat(...s.a)), c.cloth);
  if (variant === "snooker") {
    add("cloth", [flat(73.7, 0), flat(73.7, W)], "none", { line: c.line, opacity: .5 });
    add("cloth", [...Array(17).keys()].map(i => { const a = Math.PI * (i / 16 + .5); return flat(73.7 + 29.2 * Math.cos(a), W / 2 + 29.2 * Math.sin(a)); }), "none", { line: c.line, opacity: .5 });
  } else {
    add("cloth", [flat(L / 4, 0), flat(L / 4, W)], "none", { line: c.line, opacity: .25 });
    add("cloth", ring(L * .75, W / 2, 0, .9), c.spot, { opacity: .6 });
  }
  for (const p of geo.pockets) {
    const out = [p.x < L * .25 ? -1 : p.x > L * .75 ? 1 : 0, p.y < W / 2 ? -1 : 1], m = Math.hypot(...out), a0 = Math.atan2(out[1], out[0]);
    const arc = [...Array(13).keys()].map(i => { const a = a0 + (i / 12 - .5) * Math.PI; return [p.x + p.r * Math.cos(a), p.y + p.r * Math.sin(a), h]; });
    add("cloth", [...ring(p.x, p.y, 0, p.r), ...arc], c.pocket, { hull: true });
    // Over the wood when that is between you and the hole.
    out.forEach((v, i) => { if (v) add("hole", arc, c.pocket, { side: { at: [p.x, p.y], n: i ? [0, v] : [v, 0] } }); });
  }
  // The cushions: their front, the ends that turn into the pockets, and the top sloping up to the wood.
  const jaw = (x, y) => geo.segs.find(s => s.jaw && s.ax === x && s.ay === y);
  for (const s of geo.segs) if (!s.jaw) {
    const a = [s.ax, s.ay], b = [s.bx, s.by], ja = jaw(...a), jb = jaw(...b), side = { at: a, n: [-s.nx, -s.ny] };
    const back = (p, j) => { const k = d / -(j.ex * s.nx + j.ey * s.ny); return [p[0] + j.ex * k, p[1] + j.ey * k]; };
    const face = (p, q, n, hi) => add("cushion", [[...p, 0], [...q, 0], [...q, hi], [...p, e]], c.cushionEdge, { side, from: { at: p, n } });
    face(a, back(a, ja), [ja.nx, ja.ny], h); face(b, back(b, jb), [jb.nx, jb.ny], h);
    face(a, b, [s.nx, s.ny], e);
    add("cushion", [[...a, e], [...b, e], [...back(b, jb), h], [...back(a, ja), h]], c.cushion, { side });
  }
  return list;
}

// Someone at the table, seen from anywhere: cm across, and down from the height of the table. Drawn in
// the colour they play in.
export const person = color => `<path d="M-15 0H15L13 80H3L0 20L-3 80H-13Z" fill="${ROOM.dark}"/><path d="M-17 -58Q0 -68 17 -58L25 -14H18L15 -36V4H-15V-36L-18 -14H-25Z" fill="${color}"/><circle cy="-78" r="12.5" fill="#e3bb94"/><path d="M-12.5 -78A12.5 12.5 0 0 1 12.5 -78Q0 -84 -12.5 -78Z" fill="${ROOM.dark}"/>`;
