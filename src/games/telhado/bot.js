// The computer's hands: the same two buttons as anybody's, worked out from the state alone, so every
// device plays the same computer.
import { F, FR, DT, armOf, boxesOf, draw, groundAt, physicsOf, press, sin, cos, UP, DEAD_Y } from "./physics.js";
import { W } from "./tables.js";

// The levels, weakest first; the lobby offers them (index.js), and the computer that plays somebody alone,
// or takes over from one who left, is the `def` one.
//   look    how often (ms) it looks at the fight again: how late it reacts
//   miss    how far off (world units) it may let go
//   high    how far above the other's middle it aims: a head goes further
//   wait    how long (ms) it may dawdle before raising its arm again
//   foresee whether it allows for the shot's drop and for how the other is moving
//   careful how often it checks there is roof where a jump would end, and where its own shot would kick it
//   edge    how far from the end of a roof it starts to want to be further in
export const LEVELS = [
  { id: "beginner", name: "Beginner", look: 330, miss: 46, high: 0, wait: 2400, foresee: false, careful: .5, edge: 18 },
  { id: "gentle", name: "Gentle", look: 250, miss: 32, high: 0, wait: 1500, foresee: false, careful: .75, edge: 24 },
  { id: "steady", name: "Steady", look: 180, miss: 22, high: 0, wait: 800, foresee: true, careful: .9, edge: 32, def: true },
  { id: "sharp", name: "Sharp", look: 150, miss: 11, high: 6, wait: 350, foresee: true, careful: 1.05, edge: 40 },
  { id: "pro", name: "Pro", look: 120, miss: 2, high: 10, wait: 0, foresee: true, careful: 1.2, edge: 46 },
];
export const levelOf = id => LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def);

// How far a shot let go now would pass from the other's middle, below (+) or above (-).
function missBy(s, seat, w, ph, lv) {
  const p = s.bodies[seat], q = s.bodies[1 - seat], m = armOf(p);
  const vx = m.ux * w.speed - (lv.foresee ? q.vx * .7 : 0), dx = q.x - m.mx;
  if (dx * vx <= 0) return null;
  const at = dx / vx, g = ph.gravity;
  if (w.life && at * 1000 > w.life) return null;
  let y = m.my + m.uy * w.speed * at, qy = q.y;
  if (lv.foresee) {
    y += w.drop * g / 500 * at * at / 2;
    if (s.t - q.stood > 90) qy = Math.min(q.y + 12, q.y + q.vy * at + g * at * at / 2);
  }
  return y - qy + lv.high;
}

// Whether a jump now, leaning as it is, would end on the roof.
function lands(s, p, ph, boxes) {
  const vx = p.vx * .4 + sin(p.a) * ph.jump * 1.35, up = Math.max(cos(p.a), .45) * ph.jump, air = 2 * up / ph.gravity;
  const x = p.x + vx * air;
  return groundAt(boxes, x - 6) !== null && groundAt(boxes, x + 6) !== null
    // Over a gap to land on the far side is fine; out by the end of the world, one shot is enough.
    && (Math.abs(x - W / 2) < Math.abs(p.x - W / 2) || Math.abs(x - W / 2) < 85);
}

// Whether letting go now could kick it off the roof: in the air, where it would come down; on its feet, a
// slide and a stagger back.
function kicks(s, p, w, ph) {
  const boxes = boxesOf(s), kick = -armOf(p).ux * w.recoil * ph.recoil * (w.burst ? w.burst.n : 1), out = Math.sign(kick) * 8;
  if (s.t - p.stood <= 90) return groundAt(boxes, p.x + kick * .5 + out) === null;
  const y = groundAt(boxes, p.x), fall = y === null ? 0 : Math.max(0, y - 13 - p.y), g = ph.gravity;
  const air = (p.vy + Math.sqrt(p.vy * p.vy + 2 * g * fall)) / g;
  return groundAt(boxes, p.x + (p.vx + kick) * air + out) === null && groundAt(boxes, p.x + p.vx * air) !== null;
}

// One step of the computer in `seat`. Its memory is s.minds[seat].
export function think(s, seat, w) {
  if (s.t < s.go || s.over) { const p = s.bodies[seat]; if (p.j || (p.f && s.t < s.go)) press(s, seat, 0, 0); return; }
  const p = s.bodies[seat], q = s.bodies[1 - seat], m = s.minds[seat], lv = levelOf(s.level[seat]), ph = physicsOf(s);
  let j = 0, f = p.f;
  if (!(s.t < m.next)) {
    m.next = s.t + lv.look;
    const luck = k => draw(s.seed + s.t, seat * 8 + k), boxes = boxesOf(s), on = s.t - p.stood <= 90, lean = sin(p.a);
    const edge = lv.edge + (lv.foresee ? w.recoil * ph.recoil * .2 : 0), range = w.life ? w.life * w.speed / 1000 * .8 : 100;
    const under = groundAt(boxes, p.x), left = groundAt(boxes, p.x - edge) === null, right = groundAt(boxes, p.x + edge) === null;
    const mid = p.x < W / 2 ? 1 : -1;
    if (on) {
      // Away from the edge of the building if it's near one, otherwise about: closer to the other when far
      // from them, and anywhere now and then.
      const away = left && !right ? 1 : right && !left ? -1 : 0;
      const short = Math.abs(q.x - p.x) > range, far = short ? Math.sign(q.x - p.x) : mid;
      const go = away || (luck(0) < (short && w.life ? .7 : .12) * lv.look / 170 ? far : 0);
      const safe = luck(1) >= lv.careful || lands(s, p, ph, boxes);
      if (go && lean * go > .1 && safe) j = 1;
    } else if (p.jumps > 0 && p.vy > 40 && (under === null || luck(3) < .1) && luck(4) < lv.careful) j = 1;
    if (!f && s.t >= p.load && s.t >= m.wait && q.y < DEAD_Y) { f = 1; m.off = (luck(5) * 2 - 1) * lv.miss; m.since = s.t; m.sure = luck(7) < lv.careful - .2; }
  }
  if (f && p.f) {
    const miss = missBy(s, seat, w, ph, lv);
    // It lets go as its aim passes the other, or when it has held on long enough.
    const passing = miss !== null && Math.abs(miss - m.off) < 3.5;
    if ((passing || (p.arm >= UP && s.t - m.since > 1900)) && !(m.sure && kicks(s, p, w, ph))) {
      f = 0;
      m.wait = s.t + w.reload + draw(s.seed + s.t, seat * 8 + 6) * lv.wait;
    }
  }
  if (j !== p.j || f !== p.f) press(s, seat, j, f);
}
