// Portals' physics: pure and deterministic. The world moves in fixed steps on a shared grid of
// DT ms, and what players do is stamped with a time and applied at that step, so the host and every
// screen that runs the same inputs get exactly the same chamber.
import { CHAMBERS } from "./chambers.js";
import { clamp, clone } from "../bodies.js";

export const DT = 16;
export const snap = t => Math.floor(t / DT) * DT;
export const GRAVITY = 0.00046;
export const JUMP_V = 0.17;      // rises about 31, less than two cubes: heights need portals
export const RUN_V = 0.13;
export const PROPEL_V = 0.27;
export const RUN_ACC = 0.0012;
export const AIR_ACC = 0.00032;
export const BOUNCE_MIN = 0.28;
export const MAX_SPEED = 0.45;
export const PHW = 5, PHH = 9;
export const CHW = 6, CHH = 6;
export const PORTAL_HALF = 11;
export const GRAB_REACH = 30;
export const BUTTON_HALF = 13;
const GRATE_HALF = 4;
const TOUCH = 0.01;             // bodies this little inside something only touch it
const SINK = 0.05;               // slower than this onto a floor portal, you have to be well over it
const FX_MS = 1500;
const EYE_DY = -2;
const PORTAL_CD = 150;
export const COYOTE_MS = 95;
const JUMP_BUF_MS = 120;

export const PAD_HALF = 10;

export const chamberOf = g => CHAMBERS[g.chambers[g.chamber]];

/** What presses a button, and how long it stays on after that. One entry per kind. */
export const BUTTON_KINDS = {
  plain: { cubes: true, stays: () => false },
  person: { cubes: false, stays: () => false },
  timer: { cubes: true, stays: (btn, ago) => ago < btn.ms },
  switch: { cubes: true, stays: () => true },
};
export const buttonKind = btn => BUTTON_KINDS[btn.kind ?? "plain"];

/**
 * Parts that come and go with the buttons and sensors named in `by`: on when all of them are at once
 * (with `any`, when one of them is; with `not`, the other way round). A list inside `by` counts as one:
 * all of its own. Doors and grilles are in the way while they are off, bridges are there while they are on.
 * Only what `blocks` stops shots and lasers too.
 */
export const GATE_KINDS = {
  door: { there: on => !on, blocks: true },
  grille: { there: on => !on, blocks: false },
  bridge: { there: on => on, blocks: false },
};
export const gateOn = (gate, has) => {
  const met = by => Array.isArray(by) ? by.every(has) : has(by);
  return (gate.any ? gate.by.some(met) : gate.by.every(met)) !== !!gate.not;
};

const worldCache = new WeakMap();
/** A chamber as it stands with some of its buttons on: shut doors are steel, bridges that are off are not there. */
export function world(ch, on) {
  if (!ch.gates.length) return ch;
  let all = worldCache.get(ch);
  if (!all) worldCache.set(ch, all = new Map());
  const state = ch.gates.map(gate => gateOn(gate, id => on.includes(id))), key = state.join();
  let w = all.get(key);
  if (!w) {
    const there = ch.gates.filter((gate, i) => GATE_KINDS[gate.kind].there(state[i]));
    const steel = there.filter(d => GATE_KINDS[d.kind].blocks);
    w = { ...ch, gateOn: state, solids: [...ch.solids, ...steel], bars: there.filter(d => !steel.includes(d)) };
    all.set(key, w);
  }
  return w;
}
export const worldOf = g => world(chamberOf(g), g.on);

/** Where the `rank`th of the players still in begins. */
export function spawnBody(ch, rank) {
  const [x, y] = ch.spawns?.[rank % ch.spawns.length] ?? [ch.spawn[0] + rank * 14, ch.spawn[1]];
  return {
    x, y,
    vx: 0, vy: 0, face: 1, grounded: false, coyote: 0, jumpBuf: 0,
    portalCd: 0, hold: -1, input: 0, flip: false,
  };
}

const spawnCube = c => ({ x: c.x, y: c.y, vx: 0, vy: 0, grounded: false, portalCd: 0, heldBy: -1 });
export const spawnCubes = ch => ch.cubes.map(spawnCube);

const rankOf = (g, seat) => g.players.slice(0, seat).filter(p => !p.out).length;

/** Put everyone at the start of the chamber they are in. */
export function enterChamber(g) {
  const ch = chamberOf(g);
  g.bodies = g.players.map((_, i) => spawnBody(ch, rankOf(g, i)));
  g.cubes = spawnCubes(ch);
  g.portals = g.players.map(() => [null, null]);
  g.on = [];
  g.pressed = {};
  g.k = 0;
}

/** Something to see or hear: kept for a moment, so a screen that missed the exact step still gets it. */
export const say = (g, kind, more = {}) => { g.fx.push({ kind, at: g.t, ...more }); };

/** Everything that stops a body, in a chamber: steel, panels, grates, shut doors and bridges. */
const solidCache = new WeakMap();
export function walls(ch) {
  let w = solidCache.get(ch);
  if (!w) {
    w = [...ch.solids, ...(ch.bars ?? []), ...ch.grates.map(r => ({ x: r.x - GRATE_HALF, y: r.y1, w: GRATE_HALF * 2, h: r.y2 - r.y1 }))];
    solidCache.set(ch, w);
  }
  return w;
}

export function rayRect(ox, oy, dx, dy, r) {
  let tmin = 0, tmax = 1e9, nx = 0, ny = 0;
  const checks = [
    [ox, dx, r.x, r.x + r.w, -1, 0],
    [oy, dy, r.y, r.y + r.h, 0, -1],
  ];
  for (const [o, d, lo, hi, ax, ay] of checks) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      let s = 1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = -1; }
      if (t1 > tmin) { tmin = t1; nx = ax * s; ny = ay * s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  return tmin > 1e-4 ? { t: tmin, nx, ny } : null;
}

function raySeg(ox, oy, dx, dy, x1, y1, x2, y2) {
  const sx = x2 - x1, sy = y2 - y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((x1 - ox) * sy - (y1 - oy) * sx) / denom;
  const u = ((x1 - ox) * dy - (y1 - oy) * dx) / denom;
  return t > 1e-4 && u >= 0 && u <= 1 ? { t, u } : null;
}

// Finds if (hx, hy) with normal (nx, ny) lies on a white portalable panel, clamped to fit PORTAL_HALF.
function matchPanel(ch, hx, hy, nx, ny) {
  for (let i = 0; i < ch.panels.length; i++) {
    const p = ch.panels[i];
    if (p.nx * nx + p.ny * ny < 0.9) continue;
    const dx = p.x2 - p.x1, dy = p.y2 - p.y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < PORTAL_HALF * 2 - 0.5) continue;
    const ux = dx / len, uy = dy / len;
    const perp = Math.abs((hx - p.x1) * p.nx + (hy - p.y1) * p.ny);
    if (perp > 1.5) continue;
    const along = (hx - p.x1) * ux + (hy - p.y1) * uy;
    if (along < -2 || along > len + 2) continue;
    const c = clamp(along, PORTAL_HALF, len - PORTAL_HALF);
    return { x: p.x1 + ux * c, y: p.y1 + uy * c, nx: p.nx, ny: p.ny, panel: i };
  }
  return null;
}

// Raycast from (ox, oy) toward (tx, ty). Portals stop on solids and fizzlers, pass through grates.
export function raycast(ch, ox, oy, tx, ty, { ignoreFizzlers = false } = {}) {
  const rx = tx - ox, ry = ty - oy;
  const len = Math.sqrt(rx * rx + ry * ry);
  if (len < 1e-5) return null;
  const dx = rx / len, dy = ry / len;
  let best = null;
  for (const r of ch.solids) {
    const h = rayRect(ox, oy, dx, dy, r);
    if (h && (!best || h.t < best.t)) best = { t: h.t, x: ox + dx * h.t, y: oy + dy * h.t, nx: h.nx, ny: h.ny, kind: "solid" };
  }
  if (!ignoreFizzlers) {
    for (const f of ch.fizzlers) {
      const h = raySeg(ox, oy, dx, dy, f.x, f.y1, f.x, f.y2);
      if (h && (!best || h.t < best.t)) best = { t: h.t, x: ox + dx * h.t, y: oy + dy * h.t, nx: dx > 0 ? -1 : 1, ny: 0, kind: "fizzler" };
    }
  }
  if (!best) return null;
  best.panel = best.kind === "solid" ? matchPanel(ch, best.x, best.y, best.nx, best.ny) : null;
  return best;
}

// Attempts to open portal `slot` (0 or 1) for `seat` aimed at (tx, ty).
export function firePortal(g, seat, slot, tx, ty) {
  const ch = worldOf(g), b = g.bodies[seat];
  const ox = b.x, oy = b.y + EYE_DY;
  if (Math.abs(tx - ox) > 1) b.face = tx >= ox ? 1 : -1;
  const hit = raycast(ch, ox, oy, tx, ty);
  if (!hit) return false;
  const miss = () => { say(g, "fizzle", { x: hit.x, y: hit.y, seat, slot }); return false; };
  if (!hit.panel) return miss();
  const cand = { x: hit.panel.x, y: hit.panel.y, nx: hit.panel.nx, ny: hit.panel.ny, panel: hit.panel.panel };
  // Avoid overlapping another portal on the same panel.
  for (let s = 0; s < g.portals.length; s++) {
    for (let k = 0; k < 2; k++) {
      if (s === seat && k === slot) continue;
      const other = g.portals[s][k];
      if (!other || other.panel !== cand.panel) continue;
      const d = Math.sqrt((other.x - cand.x) ** 2 + (other.y - cand.y) ** 2);
      if (d < PORTAL_HALF * 2 - 1) return miss();
    }
  }
  g.portals[seat][slot] = cand;
  g.shots++;
  say(g, "open", { x: cand.x, y: cand.y, nx: cand.nx, ny: cand.ny, seat, slot });
  return true;
}

const free = (ch, x, y, hw, hh) => !walls(ch).some(r => overlapsRect(x, y, hw, hh, r));

const crosses = (f, x0, x1, y, hh) => y + hh > f.y1 && y - hh < f.y2 && (x0 - f.x) * (x1 - f.x) <= 0;

/** Can a hand reach straight from one point to the other? Not through steel, a grate or a fizzler. */
export function reachable(ch, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1e-6) return true;
  return !walls(ch).some(r => { const h = rayRect(x0, y0, dx / len, dy / len, r); return h && h.t < len; })
    && !ch.fizzlers.some(f => { const h = raySeg(x0, y0, dx / len, dy / len, f.x, f.y1, f.x, f.y2); return h && h.t < len; });
}

/** Where a carried cube sits: out in front, pulled in when something is in the way. */
function carrySpot(ch, b) {
  let x = b.x;
  for (const d of [3, 6, 9, 12]) {
    if (!free(ch, b.x + b.face * d, b.y - 3, CHW, CHH)) break;
    x = b.x + b.face * d;
  }
  return { x, y: b.y - 3 };
}

export function toggleGrab(g, seat) {
  const ch = worldOf(g), b = g.bodies[seat];
  if (b.hold >= 0) {
    const c = g.cubes[b.hold];
    c.heldBy = -1;
    Object.assign(c, carrySpot(ch, b));
    // Standing still puts it down; on the move, it is thrown.
    const thrown = !b.grounded || Math.abs(b.vx) > 0.03;
    c.vx = thrown ? b.vx + b.face * 0.045 : 0;
    c.vy = thrown ? b.vy - 0.02 : 0;
    resolveSolids(c, CHW, CHH, ch);
    b.hold = -1;
    say(g, "drop", { seat });
    return true;
  }
  let best = -1, bestD = GRAB_REACH;
  for (let i = 0; i < g.cubes.length; i++) {
    const c = g.cubes[i];
    if (c.heldBy >= 0) continue;
    const d = Math.sqrt((c.x - b.x) ** 2 + (c.y - b.y) ** 2);
    if (d < bestD && reachable(ch, b.x, b.y, c.x, c.y)) { bestD = d; best = i; }
  }
  if (best < 0) return false;
  g.cubes[best].heldBy = seat;
  b.hold = best;
  say(g, "grab", { seat });
  return true;
}

function allPortalPairs(portals) {
  const pairs = [];
  for (let s = 0; s < portals.length; s++) {
    const [a, b] = portals[s];
    if (a && b) pairs.push([a, b, s, 0], [b, a, s, 1]);
  }
  return pairs;
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  const k = l2 < 1e-9 ? 0 : clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
  return Math.sqrt((px - (x1 + dx * k)) ** 2 + (py - (y1 + dy * k)) ** 2);
}

// Traces all chamber lasers, routing beams through linked portals and activating receivers.
export function computeLasers(ch, portals) {
  const beams = [], lit = new Set();
  const pairs = allPortalPairs(portals);
  for (const em of ch.lasers) {
    let ox = em.x + em.dx * 1.5, oy = em.y + em.dy * 1.5, dx = em.dx, dy = em.dy;
    for (let bounce = 0; bounce < 4; bounce++) {
      const hit = raycast(ch, ox, oy, ox + dx * 600, oy + dy * 600, { ignoreFizzlers: true });
      if (!hit) break;
      beams.push([ox, oy, hit.x, hit.y]);
      for (const rec of ch.receivers) {
        if (distToSeg(rec.x, rec.y, ox, oy, hit.x, hit.y) <= 10) lit.add(rec.id);
      }
      // Check if hit point lands inside an open portal aperture facing the incoming beam.
      let next = null;
      for (const [a, b] of pairs) {
        if (dx * a.nx + dy * a.ny > -0.1) continue;
        const perp = Math.abs((hit.x - a.x) * a.nx + (hit.y - a.y) * a.ny);
        const tang = Math.abs((hit.x - a.x) * (-a.ny) + (hit.y - a.y) * a.nx);
        if (perp <= 2.5 && tang <= PORTAL_HALF + 1) { next = b; break; }
      }
      if (!next) break;
      ox = next.x + next.nx * 1.5;
      oy = next.y + next.ny * 1.5;
      dx = next.nx;
      dy = next.ny;
    }
  }
  return { beams, lit };
}

const onButton = (btn, x, footY) => Math.abs(x - btn.x) <= BUTTON_HALF && Math.abs(footY - btn.y) <= 4;

export function activeIds(ch, g) {
  const { beams, lit } = computeLasers(ch, g.portals);
  const active = new Set(lit), pressed = [];
  for (const btn of ch.buttons) {
    const kind = buttonKind(btn);
    const on = g.bodies.some((b, i) => !g.players[i].out && onButton(btn, b.x, b.y + PHH))
      || (kind.cubes && g.cubes.some(c => c.heldBy < 0 && onButton(btn, c.x, c.y + CHH)));
    if (on) pressed.push(btn.id);
    if (on || (btn.id in g.pressed && kind.stays(btn, g.t - g.pressed[btn.id]))) active.add(btn.id);
  }
  return { active, pressed, beams, open: ch.exit.req.every(id => active.has(id)) };
}

function gelUnder(ch, x, footY) {
  for (const gel of ch.gels) {
    if (x >= gel.x1 - 4 && x <= gel.x2 + 4 && Math.abs(footY - gel.y) <= 2.5) return gel.kind;
  }
  return null;
}

/** Take a body through a portal it has reached, keeping its speed. Returns the pair, or null. */
function tryPortal(body, hw, hh, pairs, moveInput) {
  if (body.portalCd > 0) return null;
  for (const [a, b] of pairs) {
    const dist = (body.x - a.x) * a.nx + (body.y - a.y) * a.ny;
    const tang = Math.abs((body.x - a.x) * (-a.ny) + (body.y - a.y) * a.nx);
    const nHalf = Math.abs(a.nx) * hw + Math.abs(a.ny) * hh;
    if (dist > nHalf + 2.5 || dist < -nHalf - 4 || tang > PORTAL_HALF + 2) continue;
    const vn = body.vx * a.nx + body.vy * a.ny;
    const floor = a.ny < -0.5;
    // A floor portal is a hole: its own weight takes a body in. A wall needs a push.
    if (floor) {
      if (vn >= 0 || (vn > -SINK && tang > PORTAL_HALF - 3)) continue;
    } else if (vn >= -0.008 && !(moveInput * a.nx < 0)) continue;
    const pressing = !floor && moveInput * a.nx < 0;
    const inSpeed = Math.max(-vn, pressing ? RUN_V : 0.11);
    const outSpeed = clamp(b.ny < -0.5 && inSpeed > 0.14 ? Math.max(inSpeed, 0.20) : inSpeed, 0.11, MAX_SPEED);
    const vt = body.vx * (-a.ny) + body.vy * a.nx;
    body.vx = b.nx * outSpeed + (-b.ny) * (-vt * 0.35);
    body.vy = b.ny * outSpeed + (b.nx) * (-vt * 0.35);
    const outN = Math.abs(b.nx) * hw + Math.abs(b.ny) * hh + 3;
    body.x = b.x + b.nx * outN;
    body.y = b.y + b.ny * outN;
    body.portalCd = PORTAL_CD;
    body.grounded = false;
    return [a, b];
  }
  return null;
}

/**
 * Push a body out of what it is in. `from` is where it was a step ago, which tells what it ran into from
 * what it stands on: walls made of several pieces have no footholds where they meet. Returns the speed a
 * bounce gel threw it back with, or 0.
 */
function resolveSolids(body, hw, hh, ch, from = null) {
  let bounced = 0;
  body.grounded = false;
  const inX = (x, r) => (hw + r.w / 2) - Math.abs(x - (r.x + r.w / 2));
  const inY = (y, r) => (hh + r.h / 2) - Math.abs(y - (r.y + r.h / 2));
  const push = (r, sideways) => {
    const ox = inX(body.x, r), oy = inY(body.y, r);
    if (ox <= 0 || oy <= 0) return;
    if (sideways ?? ox < oy) {
      body.x += body.x < r.x + r.w / 2 ? -ox : ox;
      body.vx = 0;
    } else if (body.y < r.y + r.h / 2) {
      const impact = body.vy;
      body.y -= oy;
      if (gelUnder(ch, body.x, body.y + hh) === "bounce" && (impact > 0.04 || Math.abs(body.vx) > 0.04)) {
        bounced = clamp(Math.abs(impact) * 1.12, BOUNCE_MIN, MAX_SPEED);
        body.vy = -bounced;
        body.grounded = false;
      } else {
        body.vy = 0;
        body.grounded = true;
      }
    } else {
      body.y += oy;
      if (body.vy < 0) body.vy = 0;
    }
  };
  // First what it was beside, above or below already, then the corners: most of those are out of reach by then.
  const corners = [];
  for (const r of walls(ch)) {
    if (inX(body.x, r) <= 0 || inY(body.y, r) <= 0) continue;
    const level = from && inY(from.y, r) > TOUCH, over = from && inX(from.x, r) > TOUCH;
    // A bridge that appears around someone lets them through.
    if (level && over && r.kind === "bridge") continue;
    if (level !== over) push(r, level); else corners.push(r);
  }
  for (const r of corners) push(r);
  return bounced;
}

function overlapsRect(x, y, hw, hh, r) {
  return x + hw > r.x && x - hw < r.x + r.w && y + hh > r.y && y - hh < r.y + r.h;
}

/** A launch pad throws whatever lands on it, always the same way. */
function launch(g, body, hh, ch) {
  const pad = body.grounded && ch.pads.find(p => Math.abs(body.x - p.x) <= PAD_HALF && Math.abs(body.y + hh - p.y) <= 2.5);
  if (!pad) return;
  Object.assign(body, { x: pad.x, vx: pad.vx, vy: pad.vy, grounded: false, coyote: 0 });
  say(g, "pad", { x: pad.x, y: pad.y });
}

/** A cube that is gone comes back where the chamber keeps it. */
function dissolve(g, k) {
  const ch = chamberOf(g), c = g.cubes[k];
  say(g, "dissolve", { x: c.x, y: c.y });
  if (c.heldBy >= 0) g.bodies[c.heldBy].hold = -1;
  g.cubes[k] = spawnCube(ch.cubes[k]);
}

const heading = b => (b.flip ? -b.input : b.input);

function stepPlayer(g, i, ch, pairs) {
  const b = g.bodies[i], prevX = b.x, from = { x: b.x, y: b.y };
  if (b.portalCd > 0) b.portalCd = Math.max(0, b.portalCd - DT);
  if (b.jumpBuf > 0) b.jumpBuf = Math.max(0, b.jumpBuf - DT);
  b.coyote = b.grounded ? COYOTE_MS : Math.max(0, b.coyote - DT);

  const move = heading(b);
  const fast = b.grounded && gelUnder(ch, b.x, b.y + PHH) === "speed";
  if (move) {
    b.face = move;
    if (b.grounded) {
      const top = fast ? PROPEL_V : RUN_V;
      b.vx = clamp(b.vx + move * RUN_ACC * (fast ? 1.5 : 1) * DT, -top, top);
    } else {
      // Steering in the air never takes speed from a fling that is faster than a run.
      const target = b.vx + move * AIR_ACC * DT;
      if (Math.abs(target) <= RUN_V || Math.abs(target) < Math.abs(b.vx)) b.vx = target;
    }
  } else if (b.grounded) {
    b.vx *= fast ? 0.96 : 0.78;
    if (Math.abs(b.vx) < 0.002) b.vx = 0;
  }

  if (b.jumpBuf > 0 && b.coyote > 0) {
    b.vy = -JUMP_V;
    b.grounded = false;
    b.coyote = 0;
    b.jumpBuf = 0;
    say(g, "jump", { seat: i });
  }

  b.vy = clamp(b.vy + GRAVITY * DT, -MAX_SPEED, MAX_SPEED);
  b.x += b.vx * DT;
  b.y += b.vy * DT;

  const went = tryPortal(b, PHW, PHH, pairs, move);
  if (went) {
    g.transits++;
    // Into one wall and out of another that faces the same way: keep walking the way you came out,
    // until the player says otherwise, instead of straight back in.
    if (went[0].nx * went[1].nx > 0.5) b.flip = !b.flip;
    say(g, "transit", { seat: i });
  }
  if (resolveSolids(b, PHW, PHH, ch, went ? null : from)) say(g, "bounce", { seat: i });
  launch(g, b, PHH, ch);

  // A fizzler closes your portals and dissolves the cube you carry.
  if (ch.fizzlers.some(f => crosses(f, prevX, b.x, b.y, PHH) || crosses(f, b.x - PHW, b.x + PHW, b.y, PHH))) {
    if (g.portals[i][0] || g.portals[i][1]) { g.portals[i] = [null, null]; say(g, "close", { seat: i }); }
    if (b.hold >= 0) dissolve(g, b.hold);
  }
  if (ch.goo.some(r => overlapsRect(b.x, b.y, PHW, PHH, r))) {
    if (b.hold >= 0) dissolve(g, b.hold);
    say(g, "goo", { seat: i, x: b.x, y: b.y });
    g.bodies[i] = { ...spawnBody(ch, rankOf(g, i)), input: b.input };
  }
}

function stepCube(g, k, ch, pairs) {
  const c = g.cubes[k], prevX = c.x, from = { x: c.x, y: c.y };
  if (c.heldBy >= 0) {
    const h = g.bodies[c.heldBy];
    Object.assign(c, carrySpot(ch, h), { vx: h.vx, vy: h.vy });
    if (ch.fizzlers.some(f => crosses(f, h.x, c.x + h.face * CHW, c.y, CHH))) dissolve(g, k);
    return;
  }
  if (c.portalCd > 0) c.portalCd = Math.max(0, c.portalCd - DT);
  if (c.grounded) { c.vx *= 0.8; if (Math.abs(c.vx) < 0.002) c.vx = 0; }
  c.vy = clamp(c.vy + GRAVITY * DT, -MAX_SPEED, MAX_SPEED);
  c.x += c.vx * DT;
  c.y += c.vy * DT;
  const went = tryPortal(c, CHW, CHH, pairs, 0);
  if (went) say(g, "transit", {});
  resolveSolids(c, CHW, CHH, ch, went ? null : from);
  launch(g, c, CHH, ch);
  if ((!went && ch.fizzlers.some(f => crosses(f, prevX, c.x, c.y, CHH)))
      || ch.goo.some(r => overlapsRect(c.x, c.y, CHW, CHH, r))) dissolve(g, k);
}

/** Is a body here at the door? Up to the wall behind it too, so holding the key on doesn't run past it. */
export const atDoor = (ch, x, y, slack = 0) => x >= ch.exit.x - 14 - slack && x <= ch.exit.x + 20 + slack && Math.abs(y + PHH - ch.exit.y) <= 16 + slack;

/** Has everyone who is still playing reached the open door? */
function atExit(g, ch) {
  const here = g.bodies.filter((_, i) => !g.players[i].out);
  return here.length > 0 && here.every(b => atDoor(ch, b.x, b.y));
}

/** What a player can do, by name: each takes the game, the seat and what was sent with it. */
export const DEEDS = {
  move(g, seat, { m }) {
    const b = g.bodies[seat];
    b.input = m > 0 ? 1 : m < 0 ? -1 : 0;
    b.flip = false;
  },
  jump(g, seat) { g.bodies[seat].jumpBuf = JUMP_BUF_MS; },
  portal(g, seat, { slot, x, y }) { firePortal(g, seat, slot === 1 ? 1 : 0, x, y); },
  grab(g, seat) { toggleGrab(g, seat); },
  reset(g) { enterChamber(g); say(g, "reset"); },
};

function step(g) {
  g.t += DT;
  if (g.fx.length && g.fx[0].at < g.t - FX_MS) g.fx = g.fx.filter(e => e.at >= g.t - FX_MS);
  while (g.inputs.length && g.inputs[0].at <= g.t) {
    const a = g.inputs.shift();
    g.ids[a.s] = Math.max(g.ids[a.s], a.id);
    if (!g.players[a.s].out) DEEDS[a.do](g, a.s, a);
  }
  g.k++;

  const ch = worldOf(g), pairs = allPortalPairs(g.portals);
  for (let i = 0; i < g.bodies.length; i++) if (!g.players[i].out) stepPlayer(g, i, ch, pairs);
  for (let k = 0; k < g.cubes.length; k++) stepCube(g, k, ch, pairs);

  const { active, pressed, open } = activeIds(ch, g);
  for (const id of pressed) g.pressed[id] = g.t;
  const on = [...active].sort();
  for (const id of on) if (!g.on.includes(id)) say(g, "on", { id });
  for (const id of g.on) if (!active.has(id)) say(g, "off", { id });
  g.on = on;
  if (!open || !atExit(g, ch)) return;
  g.cleared.push(ch.id);
  g.chamber++;
  if (g.chamber >= g.chambers.length) {
    g.done = true;
    g.finishedAt = g.t;
    say(g, "won");
  } else {
    enterChamber(g);
    say(g, "clear");
  }
}

/** Run the chamber, in place, up to a time on the grid. */
export function stepTo(g, to) {
  while (g.t + DT <= to && !g.done) step(g);
  return g;
}

/** The game at a later time, with `extra` inputs the host may not have yet. */
export function advance(g, to, extra = []) {
  const s = clone(g);
  if (extra.length) {
    const have = new Set(s.inputs.map(a => `${a.s}:${a.id}`));
    s.inputs.push(...extra.filter(a => a.id > s.ids[a.s] && !have.has(`${a.s}:${a.id}`)));
    s.inputs.sort(byTime);
  }
  return stepTo(s, to);
}

export const byTime = (a, b) => a.at - b.at || a.s - b.s || a.id - b.id;
