// Pool's physics: balls that slide, roll and spin on cloth, bounce off each other and off cushions,
// and drop into pockets with real jaws. Only + - * / and Math.sqrt are used (Math.sin, exp, hypot and
// friends may differ in the last bit between browsers), so the host, every player's view and the
// computer work out the same shot exactly.
//
// Units are centimetres and milliseconds (1 cm/ms = 10 m/s). A ball has a velocity (vx, vy) and a spin
// (X, Y, Z): its angular velocity times its radius, so also a speed, with z pointing up off the table.
//   rolling           X = -vy, Y = vx: the point touching the cloth stands still
//   follow and draw   more or less of that same spin
//   side              Z, positive when the ball turns from x towards y
//
// Where the numbers and formulas come from:
//   [A] D. Alciatore, Colorado State Univ., "Physical properties of pool balls, cloth, cushions...":
//       https://drdavepoolinfo.com/faq/physics/physical-properties/
//   [B] D. Alciatore's fit of ball-ball friction to Marlow's measurements, as given in [D]
//   [C] I. Han, "Dynamics in carom and three cushion billiards", J. Mech. Sci. Technol. 19 (2005):
//       the ball touches the cushion's nose above its centre
//   [D] E. Kiefl's pool simulator, whose documentation collects these: https://github.com/ekiefl/pooltool

export const DT = 2;                 // ms per step; collisions are found at their exact time within it
export const MAX_SPEED = 0.85;       // cm/ms off the cue at full power (8.5 m/s or 19 mph, a good break)
const G = 0.000981;                  // cm/ms²
const SLIDE = 0.2 * G;               // sliding friction on cloth, 0.15..0.4 [A]
const ROLL = 0.013 * G;              // rolling resistance, 0.005..0.015 [A]
const SPIN = 0.00001;                // side spin dying on the cloth: 10 rad/s² (5..15 [A]), in rad/ms²
const BALL_E = 0.95;                 // ball on ball restitution, 0.92..0.98 [A]
const RAIL_MU = 0.2;                 // ball on cushion friction [D]
const NOSE_S = 0.27, NOSE_C = 0.9629; // sine and cosine of the angle the nose meets the ball at: 0.635 of
                                     // a ball's height above the cloth [C]
const HERTZ = 307;                   // stiffness of phenolic balls (E 5.8 GPa, ν 0.34, 170 g), per mass, in cm and ms
const TINY = 0.01, CROWD = 0.06;     // ms per step while a pack is squashed; cm apart that counts as packed
const SOFT = 0.0005;                 // slower than this (5 mm/s) touches don't bounce
const TIP = 1.25;                    // spin for the speed at the furthest off-centre hit that doesn't
                                     // miscue, half a radius: 5/2 · 1/2
const MAX_STEPS = 30000, MAX_EVENTS = 400, TOUCH = 1e-9;

// A cushion gives back less of a hard hit than of a soft one (0.6..0.9 [A]).
const railE = v => { const e = 0.84 - 0.4 * v; return e > 0.55 ? e : 0.55; };
// Ball on ball friction, 0.01 + 0.108·e^(-1.088·v) with v in m/s [B]; e^x is its series, near enough.
function ballMu(v) {
  const x = 10.88 * v;
  return 0.009951 + 0.108 / (1 + x * (1 + x * (0.5 + x * (1 / 6 + x / 24))));
}

// ---- The table -------------------------------------------------------------------------------------
//
// A table is {L, W, R, corner, middle}: the cushions' noses run along 0..L × 0..W, R is a ball's
// radius. The nose lines stop `corner` short of a corner and `middle` either side of the centre; from
// there the cushions turn into the pocket, by 38° at a corner and 76° in the middle (142° and 104°
// pocket angles, as the WPA's equipment rules have them). A ball drops once its centre is over the hole.
const TURN = { corner: [0.788, 0.616], middle: [0.242, 0.970] };
const made = new Map();

// {pockets: [{x, y, r}], corners first; segs: [{ax, ay, bx, by, ex, ey, len, nx, ny, jaw}]; noses: [{x, y}]}
// with e along a cushion and n pointing out of it, towards the balls.
export function geometry(t) {
  const key = [t.L, t.W, t.R, t.corner, t.middle, t.hole || 0].join();
  if (made.has(key)) return made.get(key);
  const { L, W, corner: c, middle: m } = t, size = t.hole || t.R, segs = [], noses = [];
  const seg = (ax, ay, bx, by, inx, iny, jaw) => {
    const ex = bx - ax, ey = by - ay, len = Math.sqrt(ex * ex + ey * ey);
    let nx = -ey / len, ny = ex / len;
    if (nx * inx + ny * iny < 0) { nx = -nx; ny = -ny; }
    segs.push({ ax, ay, bx, by, ex: ex / len, ey: ey / len, len, nx, ny, jaw });
  };
  // A nose at (x, y) whose cushion turns off along (fx, fy), the pocket lying towards (px, py).
  const nose = (x, y, fx, fy, px, py) => {
    noses.push({ x, y });
    seg(x, y, x + fx * 1.6 * size, y + fy * 1.6 * size, px, py, true);
  };
  const [cc, cs] = TURN.corner, [mc, ms] = TURN.middle;
  for (const [y, s] of [[0, 1], [W, -1]]) {
    seg(c, y, L / 2 - m, y, 0, s, false);
    seg(L / 2 + m, y, L - c, y, 0, s, false);
    nose(c, y, -cc, -s * cs, -1, 0);
    nose(L / 2 - m, y, mc, -s * ms, 1, 0);
    nose(L / 2 + m, y, -mc, -s * ms, -1, 0);
    nose(L - c, y, cc, -s * cs, 1, 0);
  }
  for (const [x, s] of [[0, 1], [L, -1]]) {
    seg(x, c, x, W - c, s, 0, false);
    nose(x, c, -s * cs, -cc, 0, -1);
    nose(x, W - c, -s * cs, cc, 0, 1);
  }
  // The holes: a corner's edge lies a ball's radius inside the jaws, a middle's just behind the noses.
  const cr = 2 * size, co = c / 2 - size - cr / Math.sqrt(2), mr = 1.75 * size, mo = -0.2 * size - mr;
  const pockets = [[co, co, cr], [L - co, co, cr], [co, W - co, cr], [L - co, W - co, cr], [L / 2, mo, mr], [L / 2, W - mo, mr]]
    .map(([x, y, r]) => ({ x, y, r }));
  const out = { pockets, segs, noses };
  made.set(key, out);
  return out;
}
export const pockets = t => geometry(t).pockets;

// ---- A shot ----------------------------------------------------------------------------------------

// Speed off the cue for a power of 0..1: squared, so soft shots get most of the slider.
export const speedOf = power => MAX_SPEED * power * power;

// A shot about to be played: balls [{id, x, y}] at rest, ball 0 the white, struck towards (dx, dy) (a
// unit vector) at `power`, the tip `spin` above the centre (-1 full draw .. 1 full follow) and `side` to
// its right (-1 .. 1). Together they stay within the circle that doesn't miscue.
// The simulation counts what the rules ask about: the ball the white hit `first`, whether anything
// reached a cushion after that (`rail`), which balls did (`rails`), and `potted`. With `hits` an array,
// it also notes every knock in it, {type: "ball" | "rail" | "pocket", v, at (ms)}, for the sounds.
export function start(t, balls, shot, hits = null) {
  const geo = geometry(t);
  const sim = { t, geo, steps: 0, moving: true, first: null, rail: false, rails: [], potted: [], hits,
    balls: balls.map(b => ({ id: b.id, x: b.x, y: b.y, vx: 0, vy: 0, X: 0, Y: 0, Z: 0 })) };
  const cue = sim.balls.find(b => b.id === 0);
  if (cue) {
    let up = shot.spin || 0, side = shot.side || 0;
    const off = Math.sqrt(up * up + side * side), v = speedOf(shot.power);
    if (off > 1) { up /= off; side /= off; }
    cue.vx = shot.dx * v; cue.vy = shot.dy * v;
    cue.X = -shot.dy * v * TIP * up; cue.Y = shot.dx * v * TIP * up; cue.Z = -v * TIP * side;
  }
  return sim;
}

const resting = b => b.vx === 0 && b.vy === 0 && b.X === 0 && b.Y === 0;

// The cloth, for `dt` ms. Where the ball touches it slips at s = (vx - Y, vy + X): friction pulls
// against that, slowing the ball and turning it, so the slip shrinks 7/2 as fast as friction alone would
// slow it. When it's gone the ball rolls (a ball struck dead centre by then has 5/7 of its speed left).
function cloth(b, dt, R) {
  if (b.Z !== 0) {
    const d = SPIN * R * dt;
    b.Z = b.Z > d ? b.Z - d : b.Z < -d ? b.Z + d : 0;
  }
  const sx = b.vx - b.Y, sy = b.vy + b.X, slip = Math.sqrt(sx * sx + sy * sy);
  if (slip > 1e-12) {
    const until = slip / (3.5 * SLIDE), k = SLIDE * (until < dt ? until : dt) / slip;
    b.vx -= sx * k; b.vy -= sy * k;
    b.X -= 2.5 * sy * k; b.Y += 2.5 * sx * k;
    if (until >= dt) return;
    dt -= until;
  }
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy), d = ROLL * dt;
  if (v <= d) { b.vx = b.vy = b.X = b.Y = 0; return; }
  const k = (v - d) / v;
  b.vx *= k; b.vy *= k; b.X = -b.vy; b.Y = b.vx;
}

// Balls a and b rub where they touch, n = (nx, ny) from a to b, while pressed together with impulse J.
// It throws the object ball a little off the line of centres and passes some spin on. Friction at most
// stops the slip, which takes a seventh of it; its up and down part only turns the balls, as gravity
// and the cloth hold them down.
function rub(a, b, nx, ny, J) {
  // The slip along t = (-ny, nx) and up.
  const st = (b.vx - a.vx) * ny + (a.vy - b.vy) * nx + a.Z + b.Z, sz = (a.X + b.X) * ny - (a.Y + b.Y) * nx;
  const slip = Math.sqrt(st * st + sz * sz);
  if (slip < 1e-12) return;
  const grip = ballMu(slip) * J, k = (grip < slip / 7 ? grip : slip / 7) / slip, jt = -st * k, jz = -sz * k;
  a.vx -= jt * ny; a.vy += jt * nx; b.vx += jt * ny; b.vy -= jt * nx;
  a.Z += 2.5 * jt; a.X += 2.5 * jz * ny; a.Y -= 2.5 * jz * nx;
  b.Z += 2.5 * jt; b.X += 2.5 * jz * ny; b.Y -= 2.5 * jz * nx;
}

function noteHit(sim, a, b, v) {
  if (sim.first === null && (a.id === 0 || b.id === 0)) sim.first = a.id === 0 ? b.id : a.id;
  if (sim.hits && v > SOFT) sim.hits.push({ type: "ball", v, at: sim.steps * DT });
}

// Balls a and b meet on their own. They part with BALL_E of the speed they met at.
function hitBall(sim, a, b) {
  let nx = b.x - a.x, ny = b.y - a.y;
  const d = Math.sqrt(nx * nx + ny * ny);
  nx /= d; ny /= d;
  const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny, J = (1 + (vn < SOFT ? 0 : BALL_E)) / 2 * vn;
  rub(a, b, nx, ny, J);
  a.vx -= J * nx; a.vy -= J * ny; b.vx += J * nx; b.vy += J * ny;
  noteHit(sim, a, b, vn);
}

// Is either of a and b up against a third ball?
function crowded(sim, a, b) {
  const r = 2 * sim.t.R + CROWD;
  for (const c of sim.balls) {
    if (c === a || c === b) continue;
    if ((c.x - a.x) * (c.x - a.x) + (c.y - a.y) * (c.y - a.y) < r * r || (c.x - b.x) * (c.x - b.x) + (c.y - b.y) * (c.y - b.y) < r * r) return true;
  }
  return false;
}

// Balls packed together, like the rack on the break: a knock is still passing through one pair when the
// next pair feels it, so taking them one by one would send it all down a single row. Here the balls are
// springs instead (Hertz's contact: a force of HERTZ · squash^1.5, for about 0.3 ms a hit), run in tiny
// steps until none are squashed. Springing back at BALL_E² of the force gives the same rebound as
// hitBall. Returns the ms it took.
function hitPack(sim) {
  const { balls, t: { R } } = sim, touching = new Set();
  let n = 0;
  for (let any = true; any && n < 3000; n++) {
    any = false;
    for (const b of balls) { b.x += b.vx * TINY; b.y += b.vy * TINY; }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j], dx = b.x - a.x;
      if (dx > 2 * R || dx < -2 * R) continue;
      const dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R) { touching.delete(i * 64 + j); continue; }
      any = true;
      const d = Math.sqrt(d2), squash = 2 * R - d, nx = dx / d, ny = dy / d, vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (!touching.has(i * 64 + j)) { touching.add(i * 64 + j); noteHit(sim, a, b, vn); }
      const J = HERTZ * squash * Math.sqrt(squash) * TINY * (vn > 0 ? 1 : BALL_E * BALL_E);
      a.vx -= J * nx; a.vy -= J * ny; b.vx += J * nx; b.vy += J * ny;
      rub(a, b, nx, ny, J);
    }
  }
  return n * TINY;
}

// Ball b runs into a cushion whose face points along (nx, ny). The nose touches it above the centre, so
// follow, draw and side all rub against it: side widens or narrows the angle, a rolling ball comes off
// shorter than a sliding one [C].
function hitRail(sim, b, nx, ny) {
  const vn = -(b.vx * nx + b.vy * ny), J = (1 + (vn < SOFT ? 0 : railE(vn))) * NOSE_C * vn;
  const st = b.vy * nx - b.vx * ny - NOSE_C * b.Z - NOSE_S * (b.X * nx + b.Y * ny), su = b.Y * nx - b.X * ny - NOSE_S * vn;
  const slip = Math.sqrt(st * st + su * su);
  let out = J * NOSE_C;
  if (slip > 1e-12) {
    const grip = RAIL_MU * J, k = (grip < slip * 2 / 7 ? grip : slip * 2 / 7) / slip, jt = -st * k, ju = -su * k;
    out += NOSE_S * ju;
    b.vx -= jt * ny; b.vy += jt * nx;
    b.Z -= 2.5 * NOSE_C * jt;
    b.X -= 2.5 * (NOSE_S * jt * nx + ju * ny); b.Y -= 2.5 * (NOSE_S * jt * ny - ju * nx);
  }
  b.vx += out * nx; b.vy += out * ny;
  if (sim.first !== null) {
    sim.rail = true;
    if (b.id !== 0 && !sim.rails.includes(b.id)) sim.rails.push(b.id);
  }
  if (sim.hits && vn > SOFT) sim.hits.push({ type: "rail", v: vn, at: sim.steps * DT });
}

// When, within `rem` ms, a point at (dx, dy) moving at (wx, wy) comes within `r` of the origin, else -1.
function meet(dx, dy, wx, wy, r, rem) {
  const along = dx * wx + dy * wy;
  if (along >= 0) return -1;
  const c = dx * dx + dy * dy - r * r;
  if (c + 2 * along * rem > 0) return -1;            // too far to get there in time
  if (c <= 0) return along < -TOUCH * r ? 0 : -1;    // touching already, and closing
  const disc = along * along - (wx * wx + wy * wy) * c;
  if (disc < 0) return -1;
  const at = c / (Math.sqrt(disc) - along);
  return at <= rem ? at : -1;
}

// The first thing ball b does within `rem` ms besides roll on, into `next` if it's sooner.
function edges(sim, b, rem, next) {
  const { L, W, R } = sim.t, geo = sim.geo;
  const rx = (b.vx < 0 ? -b.vx : b.vx) * rem + R, ry = (b.vy < 0 ? -b.vy : b.vy) * rem + R;
  if (b.x > rx && b.x < L - rx && b.y > ry && b.y < W - ry) return;
  for (const p of geo.pockets) {
    const at = (b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y) <= p.r * p.r ? 0 : meet(b.x - p.x, b.y - p.y, b.vx, b.vy, p.r, rem);
    if (at >= 0 && at < next.at) { next.at = at; next.a = b; next.b = null; next.pocket = p; }
  }
  for (const s of geo.segs) {
    const vn = b.vx * s.nx + b.vy * s.ny;
    if (vn >= -TOUCH) continue;
    const gap = (b.x - s.ax) * s.nx + (b.y - s.ay) * s.ny - R;
    if (gap < -0.5 * R) continue;
    const at = gap > 0 ? gap / -vn : 0;
    if (at > rem || at >= next.at) continue;
    const k = (b.x + b.vx * at - s.ax) * s.ex + (b.y + b.vy * at - s.ay) * s.ey;
    if (k < 0 || k > s.len) continue;
    next.at = at; next.a = b; next.b = null; next.pocket = null; next.nx = s.nx; next.ny = s.ny;
  }
  for (const q of geo.noses) {
    const dx = b.x - q.x, dy = b.y - q.y, at = meet(dx, dy, b.vx, b.vy, R, rem);
    if (at < 0 || at >= next.at) continue;
    const nx = dx + b.vx * at, ny = dy + b.vy * at, d = Math.sqrt(nx * nx + ny * ny);
    next.at = at; next.a = b; next.b = null; next.pocket = null; next.nx = nx / d; next.ny = ny / d;
  }
}

function drop(sim, b, pocket) {
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  sim.potted.push({ id: b.id, pocket, at: sim.steps * DT });
  sim.balls.splice(sim.balls.indexOf(b), 1);
  if (sim.hits) sim.hits.push({ type: "pocket", v, at: sim.steps * DT });
}

// One step of DT ms. Returns whether anything is still moving.
export function step(sim) {
  if (!sim.moving) return false;
  const { L, W, R } = sim.t, balls = sim.balls;
  let any = false;
  for (const b of balls) if (!resting(b)) { any = true; cloth(b, DT, R); }
  if (!any || ++sim.steps >= MAX_STEPS) {
    for (const b of balls) b.vx = b.vy = b.X = b.Y = b.Z = 0;
    return (sim.moving = false);
  }
  // Within the step the balls move in straight lines from one collision to the next, however many.
  const next = { at: 0, a: null, b: null, pocket: null, nx: 0, ny: 0 };
  for (let rem = DT, events = 0; rem > 0; events++) {
    next.at = Infinity; next.a = null;
    if (events < MAX_EVENTS) for (let i = 0; i < balls.length; i++) {
      const a = balls[i], moves = a.vx !== 0 || a.vy !== 0;
      if (moves) edges(sim, a, rem, next);
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (!moves && b.vx === 0 && b.vy === 0) continue;
        const at = meet(b.x - a.x, b.y - a.y, b.vx - a.vx, b.vy - a.vy, 2 * R, rem);
        if (at >= 0 && at < next.at) { next.at = at; next.a = a; next.b = b; }
      }
    }
    const go = next.a ? next.at : rem;
    if (go > 0) for (const b of balls) { b.x += b.vx * go; b.y += b.vy * go; }
    if (!next.a) break;
    rem -= go;
    if (next.b && crowded(sim, next.a, next.b)) rem -= hitPack(sim);
    else if (next.b) hitBall(sim, next.a, next.b);
    else if (next.pocket) drop(sim, next.a, sim.geo.pockets.indexOf(next.pocket));
    else hitRail(sim, next.a, next.nx, next.ny);
  }
  // Should a pile-up ever outlast MAX_EVENTS: nothing stays inside another ball or off the table.
  for (let i = balls.length - 1; i >= 0; i--) {
    const a = balls[i];
    for (let j = 0; j < i; j++) {
      const b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R - 1e-6 || d2 === 0) continue;
      const d = Math.sqrt(d2), k = (R - d / 2) / d;
      a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k;
    }
    if (a.x < -3 * R || a.x > L + 3 * R || a.y < -3 * R || a.y > W + 3 * R) drop(sim, a, nearestPocket(sim, a));
  }
  return true;
}

function nearestPocket(sim, b) {
  let best = 0, near = Infinity;
  sim.geo.pockets.forEach((p, k) => { const d = (p.x - b.x) * (p.x - b.x) + (p.y - b.y) * (p.y - b.y); if (d < near) { near = d; best = k; } });
  return best;
}

// Plays the shot out until every ball has stopped.
export function run(sim) {
  while (step(sim));
  return sim;
}

// ---- Looking ahead ---------------------------------------------------------------------------------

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
