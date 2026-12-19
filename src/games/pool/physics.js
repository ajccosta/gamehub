// Pool's physics: balls on cloth, run in fixed steps of DT ms with only + - * / and Math.sqrt, so the
// host, every player's view and the computer work out the same shot to the last bit.
//
// A table is {L, W, R, corner, middle} in centimetres: the cushions' noses enclose 0..L × 0..W, R is a
// ball's radius. The cushions are straight segments; where they stop, at the six pockets, their ends
// are the jaws, and a ball whose centre gets past the cushion line there has dropped. Each ball has a
// velocity v and the speed its spin gives the cloth under it, u (rolling when u = v). Struck off
// centre it slides, friction pulling v and u together until it rolls: that is how a stun stops dead,
// a draw comes back and a follow runs on after the object ball. Collisions swap the normal part of v
// and leave spin alone.

export const DT = 1;                 // ms per step
export const MAX_SPEED = 0.7;        // cm/ms off the cue at full power (7 m/s, a firm break)
const G = 0.000981;                  // cm/ms²
const SLIDE = 0.2 * G * DT, ROLL = 0.016 * G * DT;
const BALL_E = 0.95, RAIL_E = 0.75, MAX_STEPS = 45000;

// The six pockets, corners then middles, where a dropped ball is drawn going in.
export function pockets(t) {
  return [[0, 0], [t.L, 0], [0, t.W], [t.L, t.W], [t.L / 2, 0], [t.L / 2, t.W]].map(([x, y]) => ({ x, y }));
}

// The cushions as segments [ax, ay, bx, by], each stopping at a pocket's jaws.
export function cushions(t) {
  const { L, W, corner: c, middle: m } = t;
  return [[c, 0, L / 2 - m, 0], [L / 2 + m, 0, L - c, 0], [c, W, L / 2 - m, W], [L / 2 + m, W, L - c, W], [0, c, 0, W - c], [L, c, L, W - c]];
}

// Speed off the cue for a power of 0..1: squared, so soft shots get most of the slider.
export const speedOf = power => MAX_SPEED * power * power;

// A shot about to be played: balls [{id, x, y}] at rest, ball 0 the white, struck towards (dx, dy) (a
// unit vector) at `power` with `spin` -1 (full draw) .. 1 (full follow).
export function start(t, balls, shot) {
  const sim = { t, segs: cushions(t), pk: pockets(t), steps: 0, moving: true, first: null, rail: false, potted: [],
    balls: balls.map(b => ({ id: b.id, x: b.x, y: b.y, vx: 0, vy: 0, ux: 0, uy: 0 })) };
  const cue = sim.balls.find(b => b.id === 0), v = speedOf(shot.power), u = shot.spin * 1.25 * v;
  if (cue) { cue.vx = shot.dx * v; cue.vy = shot.dy * v; cue.ux = shot.dx * u; cue.uy = shot.dy * u; }
  return sim;
}

const still = b => b.vx === 0 && b.vy === 0 && b.ux === 0 && b.uy === 0;

// Sliding friction pulls v and u together (u moves 2.5 times as fast); once they meet the ball rolls
// and slows a little each step until it stops.
function friction(b) {
  const sx = b.vx - b.ux, sy = b.vy - b.uy, slip = Math.sqrt(sx * sx + sy * sy);
  if (slip > 3.5 * SLIDE) {
    const k = SLIDE / slip;
    b.vx -= sx * k; b.vy -= sy * k; b.ux += 2.5 * sx * k; b.uy += 2.5 * sy * k;
    return;
  }
  if (slip > 0) { b.vx = (5 * b.vx + 2 * b.ux) / 7; b.vy = (5 * b.vy + 2 * b.uy) / 7; }
  const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (s <= ROLL) { b.vx = b.vy = b.ux = b.uy = 0; return; }
  const k = (s - ROLL) / s;
  b.vx *= k; b.vy *= k; b.ux = b.vx; b.uy = b.vy;
}

// Bounces b off any cushion (or jaw) it has run into.
function cushion(sim, b) {
  const R = sim.t.R;
  for (const [ax, ay, bx, by] of sim.segs) {
    const ex = bx - ax, ey = by - ay;
    let k = ((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey);
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const qx = ax + ex * k, qy = ay + ey * k, dx = b.x - qx, dy = b.y - qy, d2 = dx * dx + dy * dy;
    if (d2 >= R * R || d2 === 0) continue;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const un = b.ux * nx + b.uy * ny;
      b.vx -= (1 + RAIL_E) * vn * nx; b.vy -= (1 + RAIL_E) * vn * ny;
      b.ux -= (1 + RAIL_E) * un * nx; b.uy -= (1 + RAIL_E) * un * ny;
      if (sim.first !== null) sim.rail = true;
    }
    b.x = qx + nx * R; b.y = qy + ny * R;
  }
}

function collide(sim, a, b) {
  const R2 = 2 * sim.t.R, dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
  if (d2 >= R2 * R2) return;
  const d = Math.sqrt(d2), nx = d > 0 ? dx / d : 1, ny = d > 0 ? dy / d : 0;
  const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (vn > 0) {
    const k = (1 + BALL_E) / 2 * vn;
    a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny;
    if (sim.first === null && (a.id === 0 || b.id === 0)) sim.first = a.id === 0 ? b.id : a.id;
  }
  const push = (R2 - d) / 2;
  a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
}

// One step. Returns whether anything is still moving.
export function step(sim) {
  if (!sim.moving) return false;
  const { L, W } = sim.t, balls = sim.balls;
  let any = false;
  for (const b of balls) {
    if (still(b)) continue;
    any = true;
    friction(b);
    b.x += b.vx * DT; b.y += b.vy * DT;
  }
  if (!any || ++sim.steps >= MAX_STEPS) {
    for (const b of balls) b.vx = b.vy = b.ux = b.uy = 0;
    return (sim.moving = false);
  }
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (still(b)) continue;
    cushion(sim, b);
    if (b.x < 0 || b.x > L || b.y < 0 || b.y > W) {
      let best = 0, bd = Infinity;
      sim.pk.forEach((p, k) => { const d = (p.x - b.x) * (p.x - b.x) + (p.y - b.y) * (p.y - b.y); if (d < bd) { bd = d; best = k; } });
      sim.potted.push({ id: b.id, pocket: best, at: sim.steps });
      balls.splice(i, 1);
    }
  }
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    if (!still(balls[i]) || !still(balls[j])) collide(sim, balls[i], balls[j]);
  }
  return true;
}

// Plays the shot out until every ball has stopped.
export function run(sim) {
  while (step(sim));
  return sim;
}

// How far along (dx, dy) from (x, y) a ball first touches one of `balls` (skipping id `skip`), and
// which: {t, id} or null. For clear paths and the aiming guide.
export function firstBall(t, balls, x, y, dx, dy, skip = 0) {
  const R2 = 2 * t.R;
  let best = null;
  for (const b of balls) {
    if (b.id === skip) continue;
    const ox = b.x - x, oy = b.y - y, along = ox * dx + oy * dy;
    if (along <= 0) continue;
    const off2 = ox * ox + oy * oy - along * along;
    if (off2 >= R2 * R2) continue;
    const at = along - Math.sqrt(R2 * R2 - off2);
    if (!best || at < best.t) best = { t: at, id: b.id };
  }
  return best;
}

// How far along (dx, dy) from (x, y) a ball's centre meets a cushion line (one ball's width in).
export function toCushion(t, x, y, dx, dy) {
  const R = t.R, hits = [];
  if (dx > 0) hits.push((t.L - R - x) / dx); else if (dx < 0) hits.push((R - x) / dx);
  if (dy > 0) hits.push((t.W - R - y) / dy); else if (dy < 0) hits.push((R - y) / dy);
  return Math.max(0, Math.min(...hits));
}
