// The pitch both soccer games share: its size, the line-ups and the round bodies on it (the ball and
// the players' discs), as pure functions every device works out the same way (only + - * / and
// Math.sqrt). A body is {x, y, vx, vy} moving in pitch units per ms.
//
// The pitch stands W × H: team 0 defends the goal at the bottom (y = H), team 1 the one at the top.

export const W = 100, H = 150, GOAL = 30, DT = 2;
export const SIZES = [1, 2, 3, 4, 5];

export const snap = t => Math.floor(t / DT) * DT;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const clone = g => JSON.parse(JSON.stringify(g));
export const inMouth = x => Math.abs(x - W / 2) < GOAL / 2;
export const goalLine = team => team === 0 ? H : 0;
// The other team's goal mouth, where a team shoots.
export const target = team => ({ x: W / 2, y: goalLine(1 - team) });

// Line-ups on a team's own half, [across, how far up from its own goal line] as fractions of the
// pitch. Slot 0 keeps goal once there are two or more.
export const LINEUPS = [
  null,
  [[.5, .2]],
  [[.5, .07], [.5, .3]],
  [[.5, .07], [.3, .28], [.7, .28]],
  [[.5, .07], [.28, .24], [.72, .24], [.5, .4]],
  [[.5, .06], [.24, .2], [.76, .2], [.36, .4], [.64, .4]],
];
// Where slot k of a team of n lines up (team 1's is turned round).
export function spot(team, n, k) {
  const [fx, fy] = LINEUPS[n][k];
  return team === 0 ? { x: W * fx, y: H * (1 - fy), vx: 0, vy: 0 } : { x: W * (1 - fx), y: H * fy, vx: 0, vy: 0 };
}
// The discs for two teams of n, slot by slot: [{team, slot, x, y, vx, vy}].
export const lineUp = n => [0, 1].flatMap(team => Array.from({ length: n }, (_, k) => ({ team, slot: k, ...spot(team, n, k) })));
export const centre = () => ({ x: W / 2, y: H / 2, vx: 0, vy: 0 });

// Keeps a disc of radius r on the pitch (discs don't go into the goals).
export function keepOn(b, r) {
  b.x = clamp(b.x, r, W - r);
  b.y = clamp(b.y, r, H - r);
  return b;
}

// Bounces body b of radius r off the side lines and the goal lines beside the goal mouths, losing
// speed by e. The ball (ball = true) may cross the goal line in the mouth: returns the team whose goal
// it went into, else -1.
export function walls(b, r, e, ball) {
  if (b.x < r) { b.x = 2 * r - b.x; b.vx = -b.vx * e; }
  else if (b.x > W - r) { b.x = 2 * (W - r) - b.x; b.vx = -b.vx * e; }
  if (ball && inMouth(b.x)) {
    if (b.y < 0) return 1;
    if (b.y > H) return 0;
  } else if (b.y < r) { b.y = 2 * r - b.y; b.vy = -b.vy * e; }
  else if (b.y > H - r) { b.y = 2 * (H - r) - b.y; b.vy = -b.vy * e; }
  return -1;
}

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

// Caps a body's speed at max.
export function cap(b, max) {
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (v > max) { b.vx *= max / v; b.vy *= max / v; }
}
