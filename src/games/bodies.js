// Round bodies rolling on a table seen from above, shared by the games that roll things (Button Soccer,
// Mini Golf): pure functions every device works out the same way (only + - * / and Math.sqrt). A body
// is {x, y, vx, vy}, in the game's own units per ms.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const clone = g => JSON.parse(JSON.stringify(g));

// Bounces two touching bodies apart: a (radius ra, mass ma) and b (rb, mb), restitution e. A body of
// mass 0 is held fixed (a player running wherever they steer). Returns true when they touched.
export function bump(a, ra, ma, b, rb, mb, e) {
  let nx = b.x - a.x, ny = b.y - a.y;
  const d = Math.sqrt(nx * nx + ny * ny), r = ra + rb;
  if (d >= r) return false;
  if (d < 1e-9) { nx = 0; ny = 1; } else { nx /= d; ny /= d; }
  const wa = ma === 0 ? 0 : mb === 0 ? 1 : mb / (ma + mb), wb = 1 - wa; // how much of the push each takes
  const over = r - d;
  a.x -= nx * over * wa; a.y -= ny * over * wa;
  b.x += nx * over * wb; b.y += ny * over * wb;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn < 0) {
    const j = (1 + e) * vn;
    a.vx += j * nx * wa; a.vy += j * ny * wa;
    b.vx -= j * nx * wb; b.vy -= j * ny * wb;
  }
  return true;
}

// Bounces body b of radius r off the wall segment [ax, ay, bx, by], restitution e. The wall may be
// moving at (wvx, wvy): the body then bounces off it as it comes. Returns true when they touched.
export function bounce(b, r, [ax, ay, bx, by], e, wvx = 0, wvy = 0) {
  const ex = bx - ax, ey = by - ay;
  let k = ((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey);
  k = k < 0 ? 0 : k > 1 ? 1 : k;
  const qx = ax + ex * k, qy = ay + ey * k;
  let nx = b.x - qx, ny = b.y - qy;
  const d2 = nx * nx + ny * ny;
  if (d2 >= r * r) return false;
  if (d2 < 1e-12) { nx = -ey; ny = ex; } // dead on the line: out on its left
  const d = Math.sqrt(nx * nx + ny * ny);
  nx /= d; ny /= d;
  const vn = (b.vx - wvx) * nx + (b.vy - wvy) * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
  b.x = qx + nx * r; b.y = qy + ny * r;
  return true;
}

// Caps a body's speed at max.
export function cap(b, max) {
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (v > max) { b.vx *= max / v; b.vy *= max / v; }
}

// A number in [0, 1) from a seed, and the next seed (Park–Miller): for the computer's tries.
export const nextSeed = seed => (seed * 48271) % 2147483647;
