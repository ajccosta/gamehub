// Seeing the table from where you stand: a camera, the way round the table, and how a cue is held over
// it. Pure sums, in the physics' centimetres: x along the table, y across it (to your right when you look
// along x), z up from the cloth.
const NEAR = 6;                            // cm: nothing closer to the eye than this is drawn
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const d = Math.sqrt(dot(a, a)) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// An eye at (x, y, z) facing `heading` (radians from x towards y), looking `pitch` below level, with `f`
// pixels to a radian at the middle of the picture, whose centre is (0, 0) with y down.
export function camera({ x, y, z, heading, pitch, f }) {
  const c = Math.cos(heading), s = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch), eye = [x, y, z];
  const right = [-s, c, 0], down = [-c * sp, -s * sp, -cp], ahead = [c * cp, s * cp, -sp];
  const into = p => { const d = less(p, eye); return [dot(d, right), dot(d, down), dot(d, ahead)]; };
  const flat = v => ({ x: v[0] * f / v[2], y: v[1] * f / v[2], k: f / v[2], far: v[2] });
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
    // Where the line of sight through the picture's (sx, sy) meets the level z = h; null if it doesn't.
    ground(sx, sy, h = 0) {
      const d = [0, 1, 2].map(i => right[i] * sx / f + down[i] * sy / f + ahead[i]), k = (h - z) / d[2];
      return k > 0 && Number.isFinite(k) ? { x: x + d[0] * k, y: y + d[1] * k } : null;
    },
    // How a ball at p turned as m (art.js) looks from here: its [right, down, out] with `out` at the eye.
    turned(p, m) {
      const o = norm(less(eye, p)), r = norm(cross(down, o)), d = cross(o, r);
      return m.map(a => [dot(a, r), dot(a, d), dot(a, o)]);
    },
  };
}

// ---- The way round the table ------------------------------------------------------------------------

const REACH = 60;                          // cm out from the rails: the way's length is measured there
// Round the rails with rounded corners. at(u, out) is the place u along it (it closes on itself after
// `length`), `out` cm from the rails.
export function way(t) {
  const r = REACH, { L, W, rail } = t, l = L + 2 * rail, w = W + 2 * rail, bend = Math.PI / 2 * r, length = 2 * (l + w) + 4 * bend;
  // Clockwise as the table is drawn from above, from the head end's top corner: each side, then its corner.
  const sides = [[-rail, -rail, 1, 0, l], [L + rail, -rail, 0, 1, w], [L + rail, W + rail, -1, 0, l], [-rail, W + rail, 0, -1, w]];
  function at(u, out) {
    u = (u % length + length) % length;
    for (const [x, y, dx, dy, len] of sides) {
      if (u < len) return { x: x + dx * u + dy * out, y: y + dy * u - dx * out };
      u -= len;
      if (u < bend) {
        const a = u / r, c = Math.cos(a), s = Math.sin(a), nx = dy * c + dx * s, ny = -dx * c + dy * s;
        return { x: x + dx * len + nx * out, y: y + dy * len + ny * out };
      }
      u -= bend;
    }
    return at(0, out);
  }
  function best(out, cost) {
    let u = 0, low = Infinity, step = length / 240;
    const look = v => { const c = cost(at(v, out)); if (c < low) { low = c; u = v; } };
    for (let i = 0; i < 240; i++) look(i * step);
    for (; step > .001; step /= 2) { const m = u; look(m - step / 2); look(m + step / 2); }
    return (u + length) % length;
  }
  return {
    length, at,
    // The place nearest to p, and the one from which `a` {dx, dy} is straight ahead over the white at w.
    near: (p, out) => best(out, q => (q.x - p.x) ** 2 + (q.y - p.y) ** 2),
    behind: (w, a, out) => best(out, q => { const x = w.x - q.x, y = w.y - q.y; return 1 - (x * a.dx + y * a.dy) / Math.sqrt(x * x + y * y); }),
    // The shorter way from u to v, signed.
    between: (u, v) => { const d = ((v - u) % length + length) % length; return d > length / 2 ? d - length : d; },
  };
}

// ---- The cue ----------------------------------------------------------------------------------------

const LEVEL = .05, STEEP = .7;             // slopes: as level as a cue is held, and as steep as it gets
// How far a line from p towards {dx, dy} runs before it leaves the box `m` cm wider than the cushions.
export function leaves(t, p, dx, dy, m) {
  const x = dx > 0 ? (t.L + m - p.x) / dx : dx < 0 ? (-m - p.x) / dx : Infinity, y = dy > 0 ? (t.W + m - p.y) / dy : dy < 0 ? (-m - p.y) / dy : Infinity;
  return Math.max(0, Math.min(x, y));
}
// The slope a cue needs, its tip `z` up at the white w and pointing along a, to clear the cushion, the
// rail and the balls behind the white. `top` is how high the wood is.
export function lift(t, balls, w, a, z, top, thick = 1.6) {
  let k = LEVEL;
  const clear = (d, h) => { if (d > t.R) k = Math.max(k, (h + thick - z) / d); };
  clear(leaves(t, w, -a.dx, -a.dy, 0), top); clear(leaves(t, w, -a.dx, -a.dy, t.rail), top);
  for (const b of balls) {
    const x = b.x - w.x, y = b.y - w.y, d = -(x * a.dx + y * a.dy), off = Math.abs(x * a.dy - y * a.dx), r = t.R + thick;
    if (b.id !== 0 && d > 0 && d < 100 && off < r) clear(d, t.R + Math.sqrt(r * r - off * off) - thick);
  }
  return Math.min(k, STEEP);
}
