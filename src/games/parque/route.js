// The way a computer drives from the entry into a bay: straight lines joined by bends, followed by the
// back wheels, nose first. Several lines are tried and the first that hits nothing is kept, even with
// every other bay taken, so a new car park needs no driving lines drawn for it.
import { CARS } from "./cars.js";
import { SIZES } from "./lots.js";
import { hits, obstacles, wheelbase } from "./physics.js";

const GAP = .3;                                // metres between points
const LANES = [.8, 1.2, 1.6, 2, .4, 0, 2.4, -.4, -.8], BENDS = [1.2, 1.4, 1.05, 1.8];   // how far beyond the aisle's middle it swings, and its bends' radius (times the car's tightest)
const ROOM = .12;                              // the room it likes to keep all round
const LARGEST = Object.fromEntries(Object.keys(SIZES).map(z => [z, Object.keys(CARS).filter(k => CARS[k].bay === z).sort((a, b) => CARS[b].len - CARS[a].len)[0]]));
const routes = new Map();

export function route(lot, b, type, car) {
  const key = lot.id + b + type;
  if (!routes.has(key)) routes.set(key, find(lot, b, car));
  return routes.get(key);
}

function find(lot, b, car) {
  const blocks = obstacles(lot, lot.bays.map((q, i) => i === b ? null : { type: LARGEST[q.size], x: q.x, y: q.y, a: q.a }));
  let best = null, least = Infinity;
  for (const bend of BENDS) for (const lane of LANES) {
    const r = line(lot, lot.bays[b], car, lane, bend * wheelbase(car) / Math.tan(car.lock * .9));
    if (!r) continue;
    let touches = 0;
    for (let k = 0, n = r.pts.length; k <= n; k++) if (hits(lot, blocks, car, along(r, k / n), -ROOM)) touches++;
    if (touches < least) { least = touches; best = r; }
    if (!touches) return best;
  }
  return best;
}

// One line to try, or null when the bends don't fit in it.
function line(lot, bay, car, lane, R) {
  const e = lot.entry, back = wheelbase(car) / 2, way = [Math.cos(bay.a), Math.sin(bay.a)], face = [Math.cos(e.a), Math.sin(e.a)];
  const start = [e.x - face[0] * back, e.y - face[1] * back], end = [bay.x - way[0] * back, bay.y - way[1] * back];
  const via = bay.row.via, off = bay.len / 2 + bay.row.aisle / 2 + lane, wide = [bay.x - way[0] * off, bay.y - way[1] * off];
  const straight = Math.abs(face[0] * way[0] + face[1] * way[1]) > .5, pts = [start];
  if (via !== undefined) pts.push([via, start[1]], [via, wide[1]]);
  else if (straight) {                         // ahead of the entry: a slant across, then in
    if (Math.hypot(wide[0] - start[0], wide[1] - start[1]) > .5) pts.push([start[0] + face[0] * 1.5, start[1] + face[1] * 1.5]);
  } else {                                     // to the side: a slant over to its lane, then along it
    const run = (wide[0] - start[0]) * face[0] + (wide[1] - start[1]) * face[1], over = Math.min(6, run - R - .5);
    if (Math.abs(lane) > .1) {
      if (over < 2) return null;
      pts.push([wide[0] - face[0] * (run - over), wide[1] - face[1] * (run - over)]);
    }
  }
  pts.push(wide, end);
  const out = [], cuts = pts.map(() => 0), bends = pts.map(() => 0), u = pts.slice(1).map((p, i) => { const d = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]); return [(p[0] - pts[i][0]) / d, (p[1] - pts[i][1]) / d, d]; });
  for (let i = 1; i < pts.length - 1; i++) {
    bends[i] = Math.atan2(u[i - 1][0] * u[i][1] - u[i - 1][1] * u[i][0], u[i - 1][0] * u[i][0] + u[i - 1][1] * u[i][1]);
    cuts[i] = R * Math.tan(Math.abs(bends[i]) / 2);
  }
  if (u.some((q, i) => cuts[i] + cuts[i + 1] > q[2] + 1e-6)) return null;
  // Evenly spaced, so a distance along it is a place in the list.
  let need = 0;
  const lay = (len, at) => { while (need <= len) { out.push(at(need)); need += GAP; } need -= len; };
  u.forEach(([ux, uy, d], i) => {
    const [x, y] = pts[i], from = cuts[i];
    lay(d - from - cuts[i + 1], k => [x + ux * (from + k), y + uy * (from + k)]);
    const t = bends[i + 1], q = pts[i + 1], c = cuts[i + 1], side = Math.sign(t);
    if (!c) return;
    const ox = q[0] - ux * c - uy * side * R, oy = q[1] - uy * c + ux * side * R;
    lay(Math.abs(t) * R, k => { const g = side * k / R, rx = uy * side * R, ry = -ux * side * R; return [ox + rx * Math.cos(g) - ry * Math.sin(g), oy + rx * Math.sin(g) + ry * Math.cos(g)]; });
  });
  if (Math.hypot(out[out.length - 1][0] - end[0], out[out.length - 1][1] - end[1]) < GAP / 2) out.pop();
  out.push(end);
  return { pts: out, len: (out.length - 1) * GAP, back, a: bay.a, a0: e.a };
}

// The car's middle and the way it faces, a share `k` (0..1) of the way along.
export function along(r, k) {
  const n = r.pts.length - 1, f = Math.max(0, Math.min(1, k)) * n, i = Math.min(n - 1, Math.floor(f));
  const at = j => { const p = r.pts[j], q = r.pts[j + 1] || p, o = r.pts[j - 1] || p; return j === 0 ? r.a0 : j === n ? r.a : Math.atan2(q[1] - o[1], q[0] - o[0]); };
  const [x1, y1] = r.pts[i], [x2, y2] = r.pts[i + 1], a1 = at(i), a = a1 + angle(at(i + 1) - a1) * (f - i);
  return { x: x1 + (x2 - x1) * (f - i) + Math.cos(a) * r.back, y: y1 + (y2 - y1) * (f - i) + Math.sin(a) * r.back, a };
}
export const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
