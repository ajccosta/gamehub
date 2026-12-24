// Minhocas' computer players (games/index.js `ai`): decide() tries shots out in the rules' own simulation.
// From where the worm stands, and for the better levels from a short walk away, it traces a fan of
// directions and powers without touching the land, plays the most promising to the end on a copy, and
// keeps the one that hurts the others most and its own side least. The level's error goes on the aim last.
// The strongest level is another player altogether, expert.js: a level with `think` uses that instead.
import { nextSeed } from "../bodies.js";
import { WEAPONS, WEAPON_KEYS } from "./weapons.js";
import { W, landOf, solid, dice } from "./land.js";
import { world, wormAt, stroll, trace, use, settle, blast, force, fits, BODY, DIRS, IDLE, LEFT, RIGHT, HOP, STEPS } from "./sim.js";
import { ammoOf, shotOf, active } from "./rules.js";
import { think } from "./expert.js";
import { WEIGHTS } from "./weights.js";

// step: how far apart the directions and powers tried are   walks: whether it moves first
// full: how many shots are played to the end                a, p: most error on direction (of 1024) and power
const LEVELS = [
  { id: "easy", name: "Easy", step: [32, 12], fuses: [3], walks: false, full: 5, a: 44, p: 14 },
  { id: "medium", name: "Medium", def: true, step: [22, 9], fuses: [2, 4], walks: false, full: 8, a: 15, p: 5 },
  { id: "hard", name: "Hard", step: [16, 7], fuses: [1, 3, 5], walks: true, full: 14, a: 2, p: 1 },
  { id: "max", name: "Strongest", think: (g, seat) => think(g, seat, WEIGHTS) },
];
// The hover preview's (demo.js): quick, and a fair shot.
export const DEMO = { step: [32, 12], fuses: [3], walks: false, full: 4, a: 8, p: 3 };

const OWN = 1.5, KILL = 35, SAVE = 9;   // what a point of its own health, a kill, and a scarce weapon count for

const dist = (x, y, b) => { const dx = b.x - x, dy = b.y - BODY - y; return Math.sqrt(dx * dx + dy * dy); };
const foes = (g, seat) => g.worms.flatMap((t, s) => s === seat ? [] : t).filter(b => b.hp > 0);
// What losing n health is worth, to the seat, on a worm that had hp.
const worth = (mine, hp, n) => (mine ? -OWN : 1) * (Math.min(hp, n) + (n >= hp ? KILL : 0));

// A guess at what blasts [[x, y, spec]] would do, with a little for landing near someone.
function guess(w, seat, booms) {
  let v = 0, near = 2000;
  for (const b of w.worms) {
    if (b.gone) continue;
    let n = 0;
    for (const [x, y, s] of booms) {
      const d = dist(x, y, b);
      n += s.dmg * force(d, s.r);
      if (b.team !== seat) near = Math.min(near, d);
    }
    if (n > 0) v += worth(b.team === seat, b.hp, n);
  }
  return v - near / 100;
}

// What an action really does, played to the end.
function outcome(g, seat, a) {
  const w = world(g, landOf(g).slice()), me = wormAt(w, seat, g.cur[seat]);
  if (!stroll(w, me, a.walk)) return -1000;
  use(w, me, shotOf(a));
  if (WEAPONS[a.w].kind === "drop") {
    const at = [me.x, me.y - 3];
    stroll(w, me, flee(g, w, me, at));
    blast(w, ...at, WEAPONS[a.w]);
  }
  settle(w);
  let v = 0;
  for (const b of w.worms) { const hp = g.worms[b.team][b.i].hp, n = hp - (b.gone ? 0 : b.hp); if (hp > 0 && n > 0) v += worth(b.team === seat, hp, n); }
  return v - (WEAPONS[a.w].ammo > 0 ? SAVE : 0);
}

// Walks either way, hopping what's in the way, for about n steps.
const strolls = n => [LEFT, RIGHT].flatMap(d => [[d, n], [d, Math.floor(n / 3), HOP, 1, IDLE, 45, d, Math.floor(n / 3)], [d, 1, HOP, 1, IDLE, 45, d, Math.floor(n / 2)]]);
// Where a walk ends, or null if it hurts.
function after(w, b, walk) {
  const t = { ...w, worms: w.worms.map(o => ({ ...o })), rec: null, step: 0 }, me = t.worms[w.worms.indexOf(b)];
  return stroll(t, me, walk) ? me : null;
}
// The walk that gets b furthest from a spot in its retreat.
function flee(g, w, b, [x, y]) {
  let best = [], far = dist(x, y, b);
  for (const walk of strolls(4 * STEPS)) {
    const to = after(w, b, walk);
    if (to && dist(x, y, to) > far) { far = dist(x, y, to); best = walk; }
  }
  return best;
}

// Shots worth a closer look from where `me` stands, [[guess, action]].
function shots(g, seat, w, me, walk, lv, rand) {
  const out = [], can = k => g.using ? g.using === k : ammoOf(g, seat, k) !== 0, others = w.worms.filter(b => !b.gone && b.team !== seat);
  const add = (a, v) => out.push([v, { t: "fire", walk, ...a }]);
  const tryOut = a => add(a, guess(w, seat, trace(w, me, shotOf(a))));
  const toward = b => { const dx = b.x - me.x, dy = me.y - b.y, at = Math.round(Math.atan2(dy, dx) / 2 / Math.PI * DIRS); return (at + DIRS) % DIRS; };
  const byKind = {
    throw(k) {
      const off = Math.floor(rand() * lv.step[0]);
      for (const f of WEAPONS[k].fuse ? lv.fuses : [undefined]) for (let a = -100 + off; a < DIRS / 2 + 100; a += lv.step[0]) for (let p = 100; p > 15; p -= lv.step[1])
        tryOut({ w: k, a: (a + DIRS) % DIRS, p, ...(f && { f }) });
    },
    ray(k) { for (const b of others) add({ w: k, a: toward(b) }, 20 - dist(me.x, me.y, b) / 40); },
    bat(k) { for (const b of others) if (dist(me.x, me.y - BODY, b) < WEAPONS[k].reach) for (const up of [90, 170]) add({ w: k, a: b.x >= me.x ? up : DIRS / 2 - up }, 40); },
    drop(k) { if (others.some(b => dist(me.x, me.y - BODY, b) < 45)) add({ w: k }, 60); },
    strike(k) { for (const b of others) add({ w: k, x: Math.max(0, Math.min(W - 1, b.x)), y: Math.max(0, b.y) }, 25); },
    teleport() {},
  };
  for (const k of WEAPON_KEYS) if (can(k)) byKind[WEAPONS[k].kind](k);
  return out;
}

export function choose(g, seat, lv) {
  const w = world(g, landOf(g)), me = wormAt(w, seat, g.cur[seat]);
  if (g.phase === "retreat") return { t: "end", walk: g.charge ? flee(g, w, me, g.charge) : [], show: true };
  if (!foes(g, seat).length) return { t: "end", walk: [] };
  const rand = dice(nextSeed(g.seed + g.n * 97 + 1));
  const from = [[me, []]];
  if (lv.walks && !g.using) for (const walk of strolls(80)) { const to = after(w, me, walk); if (to && Math.abs(to.x - me.x) > 20) from.push([to, walk]); }
  const all = [];
  // The walks get a coarser look than standing still.
  from.forEach(([at, walk], i) => {
    Object.assign(me, at);
    all.push(...shots(g, seat, w, me, walk, i ? { ...lv, step: [lv.step[0] * 2, lv.step[1] * 2], fuses: [3] } : lv, rand));
  });
  all.sort((a, b) => b[0] - a[0]);
  // The best of each weapon, then the best of the rest, and a finer look around the leaders.
  const seen = new Set(), firsts = all.filter(([, a]) => !seen.has(a.w) && seen.add(a.w));
  const list = [...firsts, ...all.slice(0, lv.full)].map(([, a]) => a);
  for (const a of list.slice(0, 4).filter(a => a.p)) for (const [da, dp] of [[-7, 0], [7, 0], [0, -3], [0, 3]]) list.push({ ...a, a: (a.a + da + DIRS) % DIRS, p: Math.max(1, Math.min(100, a.p + dp)) });
  let best = null, top = -Infinity;
  for (const a of new Set(list)) { const v = outcome(g, seat, a); if (v > top) { top = v; best = a; } }
  if (top <= -20) return away(g, seat, rand) || { t: "end", walk: [] };
  if (top <= 0 && rand() < .5) { const t = away(g, seat, rand); if (t) return t; }
  // The hand shakes; not into its own worms, if it can be helped.
  for (let k = 0; k < 4; k++) {
    const off = n => Math.round((rand() * 2 - 1) * n), a = { ...best, show: true };
    if (a.a !== undefined) a.a = (a.a + off(lv.a) + DIRS) % DIRS;
    if (a.p) a.p = Math.max(1, Math.min(100, a.p + off(lv.p)));
    if (a.x !== undefined) a.x = Math.max(0, Math.min(W - 1, a.x + off(lv.a)));
    if (outcome(g, seat, a) > -15) return a;
  }
  return { ...best, show: true };
}

// Nothing to hit from here: a teleport nearer somebody, if there's one left.
function away(g, seat, rand) {
  if (g.using || !ammoOf(g, seat, "teleport")) return null;
  const m = landOf(g), near = foes(g, seat), me = active(g);
  for (let k = 0; k < 40; k++) {
    const b = near[Math.floor(rand() * near.length)], x = Math.round(b.x + (rand() < .5 ? -1 : 1) * (90 + rand() * 120));
    if (x < 60 || x > W - 60 || Math.abs(x - me.x) < 60) continue;
    for (let y = Math.max(20, b.y - 130); y < g.water - 60; y++) if (fits(m, x, y) && solid(m, x, y + 1)) return { t: "fire", walk: [], w: "teleport", x, y, show: true };
  }
  return null;
}

const play = (g, seat, lv) => lv.think ? lv.think(g, seat) : choose(g, seat, lv);
export const ai = { levels: LEVELS, decide: (g, seat, level) => seat === g.turn && !g.done ? play(g, seat, LEVELS.find(l => l.id === level) || LEVELS[1]) : null };
