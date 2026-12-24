// Space, for the games you stand in (Darts, Real Pool): a camera, and flat faces put into perspective as
// SVG paths. Pure sums but for faceEl(). Everything is in centimetres: x and y along the floor (y to your
// right when you look along x), z up. The picture's centre is (0, 0), with y down.
//
// A room is a list of faces, far ones first (parlour.js makes one):
//   {points: [[x, y, z]…], fill}  and maybe
//   line     a colour: it's a line, not an area
//   opacity  0..1
//   from     {at, n}: only seen from the side n points to ([x, y] each)
//   hull     true: drawn as the outline round its points
const NEAR = 6;                            // cm: nothing closer to the eye than this is drawn
const NS = "http://www.w3.org/2000/svg";
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const d = Math.sqrt(dot(a, a)) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
export const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// An eye at (x, y, z) facing `heading` (radians from x towards y), looking `pitch` below level, with `f`
// pixels to a radian at the middle of the picture.
export function camera({ x, y, z, heading, pitch, f }) {
  const c = Math.cos(heading), s = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch), eye = [x, y, z];
  const right = [-s, c, 0], down = [-c * sp, -s * sp, -cp], ahead = [c * cp, s * cp, -sp];
  const into = p => { const d = less(p, eye); return [dot(d, right), dot(d, down), dot(d, ahead)]; };
  const flat = v => ({ x: v[0] * f / v[2], y: v[1] * f / v[2], k: f / v[2], far: v[2] });
  const ray = (sx, sy) => [0, 1, 2].map(i => right[i] * sx / f + down[i] * sy / f + ahead[i]);
  // What's in front of the eye of a polygon (or an open line), as points of the picture.
  function clip(points, open) {
    const v = points.map(into), out = [];
    v.forEach((b, i) => {
      const a = i ? v[i - 1] : open ? null : v[v.length - 1];
      if (a && a[2] < NEAR !== b[2] < NEAR) { const k = (NEAR - a[2]) / (b[2] - a[2]); out.push(flat([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR])); }
      if (b[2] >= NEAR) out.push(flat(b));
    });
    return out;
  }
  return {
    x, y, z, heading, pitch, f, clip,
    // A point's place in the picture, with k pixels to the cm there; null behind the eye.
    see(p) { const v = into(p); return v[2] < NEAR ? null : flat(v); },
    // The point `far` cm away that is seen at the picture's (sx, sy).
    reach(sx, sy, far) { const d = ray(sx, sy); return [x + d[0] * far, y + d[1] * far, z + d[2] * far]; },
    // Where the line of sight through the picture's (sx, sy) meets the level z = h, or the wall across
    // it at x = at; null if it doesn't.
    ground(sx, sy, h = 0) {
      const d = ray(sx, sy), k = (h - z) / d[2];
      return k > 0 && Number.isFinite(k) ? { x: x + d[0] * k, y: y + d[1] * k } : null;
    },
    wall(sx, sy, at) {
      const d = ray(sx, sy), k = (at - x) / d[0];
      return k > 0 && Number.isFinite(k) ? { y: y + d[1] * k, z: z + d[2] * k } : null;
    },
    // How a ball at p turned as m (three axes) looks from here: its [right, down, out] with `out` at the eye.
    turned(p, m) {
      const o = norm(less(eye, p)), r = norm(cross(down, o)), d = cross(o, r);
      return m.map(a => [dot(a, r), dot(a, d), dot(a, o)]);
    },
  };
}

const f1 = v => v.toFixed(1);
export const path = (pts, open) => pts.length < 2 ? "" : `M${pts.map(p => `${f1(p.x)} ${f1(p.y)}`).join("L")}${open ? "" : "Z"}`;
// How far p {x, y} is on the side of `at` that n points to.
export const outside = (p, { at, n }) => (p.x - at[0]) * n[0] + (p.y - at[1]) * n[1];
export const ring = (x, y, z, r, n = 20) => [...Array(n).keys()].map(i => { const a = i / n * 2 * Math.PI; return [x + r * Math.cos(a), y + r * Math.sin(a), z]; });

// The outline round some points of the picture.
export function hull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), half = list => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h.at(-1).x - h.at(-2).x) * (q.y - h.at(-2).y) <= (h.at(-1).y - h.at(-2).y) * (q.x - h.at(-2).x)) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}

// A round stick from a to b, ra and rb thick (radii), with its nearer end rounded: SVG text.
export function rod(cam, a, b, ra, rb, fill) {
  const v = cam.clip([a, b], true);
  if (v.length < 2) return "";
  const [p, q] = v, d = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / d, ny = (q.x - p.x) / d, r = ra * p.k, s = rb * q.k, end = p.far < q.far ? { ...p, r } : { ...q, r: s };
  return `<path d="M${f1(p.x + nx * r)} ${f1(p.y + ny * r)}L${f1(q.x + nx * s)} ${f1(q.y + ny * s)}L${f1(q.x - nx * s)} ${f1(q.y - ny * s)}L${f1(p.x - nx * r)} ${f1(p.y - ny * r)}Z" fill="${fill}"/><circle cx="${f1(end.x)}" cy="${f1(end.y)}" r="${f1(end.r)}" fill="${fill}"/>`;
}
// A ball of radius r at p.
export function ball(cam, p, r, fill) {
  const q = cam.see(p);
  return q ? `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(r * q.k)}" fill="${fill}"/>` : "";
}

// A face's own path element (`e`), in parent if there is one, and its shape as the camera sees it.
export function faceEl(face, parent) {
  const e = document.createElementNS(NS, "path");
  e.setAttribute("fill", face.fill);
  // A hair of its own colour closes the seams between neighbours.
  if (face.line || !face.opacity) e.setAttribute("stroke", face.line || face.fill);
  if (face.opacity) e.setAttribute("opacity", face.opacity);
  if (parent) parent.append(e);
  return { ...face, e };
}
export function drawFace(cam, { e, points, line, from, hull: round }) {
  const hidden = from && outside(cam, from) <= 0;
  e.style.display = hidden ? "none" : "";
  if (hidden) return;
  const pts = cam.clip(points, !!line);
  e.setAttribute("d", path(round ? hull(pts) : pts, !!line));
}
