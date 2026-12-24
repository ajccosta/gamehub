// Parque das Nações' pictures. Everything is made of flat-sided boxes that may narrow towards the top
// (cars.js says how a part is written), seen from above at a slant. The same boxes are painted on the
// game's canvas and written as SVG for the card on the home screen and the cars coming up next, so a
// new car or prop is one entry and looks the same everywhere.
import { CARS } from "./cars.js";
import { lotOf } from "./lots.js";
import { corners } from "./physics.js";

// What isn't a car, in the same boxes, filling the space it's given.
export const PROPS = {
  bed: [[[-1, 1, 1], [-1, 1, 1], [0, .3], "#6bb06a", "#d8cfbd", "#d8cfbd", "#d8cfbd"]],
  kerb: [[[-1, 1, 1], [-1, 1, 1], [0, .3], "#767e8e", "#f1c84b", "#f1c84b", "#f1c84b"]],
  tree: [
    [[-.16, .16, .16], [-.16, .16, .16], [.3, 1.1], "#8a5f3f", "#8a5f3f", "#8a5f3f", "#8a5f3f"],
    [[-.8, .8, .8], [-1, 1, 1], [.9, 1.5], "#57a05c", "#57a05c", "#57a05c", "#57a05c"],
    [[-1, 1, 1], [-.5, .5, .5], [1.5, 2.6], "#7cc07a", "#57a05c", "#57a05c", "#57a05c"],
  ],
  pillar: [
    [[-1, 1, 1], [-1, 1, 1], [0, .8], "#f1c84b", "#f1c84b", "#f1c84b", "#f1c84b"],
    [[-1, 1, 1], [-1, 1, 1], [.8, 2.4], "#c9ced8", "#aab1be", "#aab1be", "#aab1be"],
  ],
};
const WALL = { high: .7, thick: .45 }, TREE = 1.05;
const TYRE = "#23262e", LAMP = "#ffeaa6", TAIL = "#d63a2c", WHEEL_R = .34;

// ---- Looking at it ------------------------------------------------------------------------------

const PITCH = 54 * Math.PI / 180, SP = Math.sin(PITCH), CP = Math.cos(PITCH), SIDE = .24;
// A way of looking: the ground turned by `yaw`, `scale` pixels to the metre, its corner at (ox, oy).
export function look(yaw, scale = 1, ox = 0, oy = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { yaw, scale, ox, oy, c, s, at: (x, y, z = 0) => [ox + (x * c - y * s) * scale, oy + ((x * s + y * c) * SP - z * CP) * scale], depth: (x, y) => x * s + y * c };
}
// The way of looking that shows a w by h car park largest in W by H pixels.
export function fitLook(w, h, W, H) {
  let best = null;
  for (const yaw of [-SIDE, -SIDE + Math.PI / 2]) {
    const v = look(yaw), t = WALL.thick, pts = [[-t, -t], [w + t, -t], [w + t, h + t], [-t, h + t]].flatMap(([x, y]) => [v.at(x, y, -.6), v.at(x, y, 2)]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), bw = Math.max(...xs) - x0, bh = Math.max(...ys) - y0;
    const scale = Math.min(W / bw, H / bh);
    if (!best || scale > best.scale * 1.05) best = look(yaw, scale, (W - bw * scale) / 2 - x0 * scale, (H - bh * scale) / 2 - y0 * scale);
  }
  return best;
}

// ---- Boxes into faces ---------------------------------------------------------------------------

const tints = new Map();
function tint(hex, k) {
  const key = hex + k;
  if (!tints.has(key)) tints.set(key, "#" + [1, 3, 5].map(i => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, "0")).join(""));
  return tints.get(key);
}
// How light a wall facing the way (x, y) is: the sun is off to one side.
const lit = (x, y) => Math.round((.82 + .12 * (x * .8 - y * .6)) * 50) / 50;

// The faces of `parts` that show, back to front, as [points, colour]: a box `len` by `wid` about
// (x, y), facing `a`, lifted by `z`.
export function faces(v, parts, { x, y, a = 0, z = 0 }, len, wid, paint) {
  const c = Math.cos(a), s = Math.sin(a), l = len / 2, w = wid / 2, out = [];
  const at = (p, q, h) => v.at(x + p * l * c - q * w * s, y + p * l * s + q * w * c, h + z);
  for (const [[b0, b1, bw], [t0, t1, tw], [z0, z1], top, side, front, back] of parts) {
    const face = (nx, ny, colour, ...p) => {
      const wx = nx * c - ny * s, wy = nx * s + ny * c, pts = p.map(q => at(...q));
      let area = 0;
      for (let i = 0; i < 4; i++) { const m = pts[i], n = pts[(i + 1) % 4]; area += m[0] * n[1] - n[0] * m[1]; }
      if (area < 0) out.push([pts, tint(colour === "body" ? paint : colour, lit(wx, wy))]);
    };
    face(1, 0, front, [b1, bw, z0], [b1, -bw, z0], [t1, -tw, z1], [t1, tw, z1]);
    face(-1, 0, back, [b0, -bw, z0], [b0, bw, z0], [t0, tw, z1], [t0, -tw, z1]);
    face(0, 1, side, [b0, bw, z0], [b1, bw, z0], [t1, tw, z1], [t0, tw, z1]);
    face(0, -1, side, [b1, -bw, z0], [b0, -bw, z0], [t0, -tw, z1], [t1, -tw, z1]);
    out.push([[at(t0, -tw, z1), at(t1, -tw, z1), at(t1, tw, z1), at(t0, tw, z1)], top === "body" ? paint : top]);
  }
  return out;
}

export function carFaces(v, type, pose, paint) {
  const car = CARS[type], { x, y, a, z = 0 } = pose, c = Math.cos(a), s = Math.sin(a), l = car.len / 2, w = car.wid / 2;
  const at = (p, q, h) => v.at(x + p * c - q * s, y + p * s + q * c, h + z), near = v.depth(-s, c) > 0 ? 1 : -1;
  const wheels = side => [-.6, .62].map(k => [Array.from({ length: 10 }, (_, i) => at(k * l + Math.cos(i * Math.PI / 5) * WHEEL_R, side * w * 1.01, WHEEL_R + Math.sin(i * Math.PI / 5) * WHEEL_R)), TYRE]);
  const lamps = (end, colour) => [-1, 1].map(q => [[[q * .9, .5], [q * .5, .5], [q * .5, .7], [q * .9, .7]].map(([k, h]) => at(end * l * 1.005, k * w, h)), colour]);
  const ahead = v.depth(c, s);
  // The front and back faces come before the roof parts in the list, so lamps go on last: nothing hides them.
  return [...wheels(-near), ...faces(v, car.parts, pose, car.len, car.wid, paint), ...(ahead > .05 ? lamps(1, LAMP) : ahead < -.05 ? lamps(-1, TAIL) : []), ...wheels(near)];
}

// ---- On a canvas --------------------------------------------------------------------------------

export function trace(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); }
export function paintFaces(g, list) {
  g.lineWidth = .7; g.lineJoin = "round";
  for (const [pts, colour] of list) { trace(g, pts); g.fillStyle = g.strokeStyle = colour; g.fill(); g.stroke(); }
}
const box = (x, y, w, h) => [{ x: x + w / 2, y: y + h / 2 }, w, h];
const boxed = (v, id, r) => { const [pose, len, wid] = box(r.x, r.y, r.w, r.h); return faces(v, PROPS[id], pose, len, wid); };
const wall = (v, lot, r) => { const [pose, len, wid] = box(...r); const k = lot.look.wall; return faces(v, [[[-1, 1, 1], [-1, 1, 1], [-.6, WALL.high], tint(k, 1.1), k, k, k]], pose, len, wid); };
// The wall round a car park, the sides behind it (`far`) or those in front.
function walls(v, lot, far) {
  const t = WALL.thick, { w, h } = lot;
  return [[-t, -t, w + 2 * t, t, 0, -1], [-t, h, w + 2 * t, t, 0, 1], [-t, 0, t, h, -1, 0], [w, 0, t, h, 1, 0]]
    .filter(([, , , , nx, ny]) => v.depth(nx, ny) < 0 === far).flatMap(r => wall(v, lot, r.slice(0, 4)));
}

// Everything that never moves: the ground, its lines, what's low. `letters` names the sizes of bay.
export function paintLot(g, v, lot, letters) {
  const { floor, line, bed } = lot.look, ground = (...r) => { const [x, y, w, h] = r; return [v.at(x, y), v.at(x + w, y), v.at(x + w, y + h), v.at(x, y + h)]; };
  paintFaces(g, [[ground(0, 0, lot.w, lot.h), floor]]);
  paintFaces(g, walls(v, lot, true));
  g.strokeStyle = line; g.lineCap = "round"; g.lineWidth = Math.max(1, .1 * v.scale);
  for (const b of lot.bays) {
    const [p, q, r, s] = corners({ len: b.len, wid: b.wid }, b);   // the far end first
    g.beginPath(); for (const [i, k] of [s, p, q, r].entries()) g[i ? "lineTo" : "moveTo"](...v.at(...k)); g.stroke();
  }
  // Letters lie on the ground and stand upright for whoever is looking.
  const k = v.scale, turn = v.yaw > .8 ? v.yaw - Math.PI / 2 : v.yaw, c = Math.cos(turn), s = Math.sin(turn);
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = line; g.globalAlpha *= .5;
  if (letters) for (const b of lot.bays) {
    const [x, y] = v.at(b.x, b.y);
    g.save(); g.transform(c, s * SP, -s, c * SP, x, y); g.font = `800 ${1.7 * k}px system-ui, sans-serif`; g.fillText(letters[b.size], 0, 0); g.restore();
  }
  // An arrow where cars come in.
  const e = lot.entry, ec = Math.cos(e.a), es = Math.sin(e.a);
  trace(g, [[1.6, 0], [.2, 1], [.2, .35], [-1.4, .35], [-1.4, -.35], [.2, -.35], [.2, -1]].map(([p, q]) => v.at(e.x + p * ec - q * es, e.y + p * es + q * ec))); g.fill();
  g.globalAlpha /= .5;
  paintFaces(g, [...lot.beds].sort((a, b) => v.depth(a.x, a.y) - v.depth(b.x, b.y)).flatMap(r => boxed(v, bed, r)));
}

// What stands up in it, back to front: `cars` [{type, paint, x, y, a, z?}], pillars and trees.
export function paintStanding(g, v, lot, cars) {
  g.fillStyle = "rgba(20,24,34,.22)";
  for (const c of cars) { trace(g, corners(CARS[c.type], { x: c.x + .18, y: c.y + .18, a: c.a }).map(p => v.at(...p))); g.fill(); }
  const all = cars.map(c => [v.depth(c.x, c.y), () => carFaces(v, c.type, c, c.paint)]);
  for (const p of lot.pillars) all.push([v.depth(p.x + p.w / 2, p.y + p.h / 2), () => boxed(v, "pillar", p)]);
  if (lot.look.bed === "bed") for (const b of lot.beds) if (Math.min(b.w, b.h) > 2 * TREE) {
    const n = Math.max(1, Math.floor(Math.max(b.w, b.h) / 4)), wide = b.w > b.h;
    for (let i = 0; i < n; i++) { const k = (i + .5) / n, x = b.x + b.w * (wide ? k : .5), y = b.y + b.h * (wide ? .5 : k); all.push([v.depth(x, y), () => faces(v, PROPS.tree, { x, y }, 2 * TREE, 2 * TREE)]); }
  }
  for (const [, f] of all.sort((a, b) => a[0] - b[0])) paintFaces(g, f());
  paintFaces(g, walls(v, lot, false));
}

// ---- As SVG -------------------------------------------------------------------------------------

const f1 = n => Math.round(n * 10) / 10;
const polygons = list => list.map(([pts, colour]) => `<polygon points="${pts.map(p => p.map(f1).join()).join(" ")}" fill="${colour}"/>`).join("");
// A car by itself, all to the same scale, so its size shows.
export function carSvg(type, paint, cls = "pq-car") {
  return `<svg class="${cls}" viewBox="0 0 64 34" aria-hidden="true">${polygons(carFaces(look(0, 9.2, 32, 20.5), type, { x: 0, y: 0, a: .42 }, paint))}</svg>`;
}
// The card: a few bays of the street market, with a car on its way into the free one.
export const icon = (() => {
  const { bays, look: { line, floor } } = lotOf(0), free = bays[2], [cx, cy] = look(-SIDE, 5.4).at(free.x, free.y + 2.6), v = look(-SIDE, 5.4, 32 - cx, 24 - cy);
  const lines = bays.slice(0, 6).map(b => { const [p, q, r, s] = corners({ len: b.len, wid: b.wid }, b); return `<polyline points="${[s, p, q, r].map(k => v.at(...k).map(f1).join()).join(" ")}" fill="none" stroke="${line}" stroke-width="1"/>`; }).join("");
  const cars = [["hatch", 0, "#f1b93a"], ["buggy", 1, "#4fae72"], ["van", 3, "#3f86d8"], ["hatch", 4, "#f1b93a"]].map(([t, i, paint]) => polygons(carFaces(v, t, bays[i], paint))).join("");
  const coming = polygons(carFaces(v, "saloon", { x: free.x + .5, y: free.y + 5.5, a: -1.8 }, "#e2574c"));
  return `<svg viewBox="0 0 64 48" aria-hidden="true"><defs><clipPath id="pq-card"><rect width="64" height="48" rx="5"/></clipPath></defs><g clip-path="url(#pq-card)"><rect width="64" height="48" fill="${floor}"/>${lines}${cars}${coming}</g></svg>`;
})();
