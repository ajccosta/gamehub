// Minhocas' rules, as pure functions over plain JSON.
//
// How a turn travels: nothing about walking or aiming goes into the game while it happens. The player's
// view runs the walk on its own and shows it to the others over ctx.live; what the rules get is an action
// with the inputs of that walk ([what, how many steps, …], sim.js) and the shot (weapon, direction, power,
// fuse or spot). They walk the worm again from where the game has it, so a claimed position is never
// taken on trust, and work out the shot and all it causes in one go. The state keeps where everything
// ended up and the action (`last`); a view replays it from the state it had before with the same play().
// Everything a turn does comes from + - * / and Math.sqrt, so all devices see the same one.
//
// `reel` is the turn's moment worth an instant replay (replays.js), shown once the turn is over: only the
// next turn's clock depends on it.
//
// The land is its seed, theme and craters (land.js), so the state stays at a few hundred bytes to some KB.
import { clone, nextSeed } from "../bodies.js";
import { THEMES } from "./themes.js";
import { WEAPONS, WEAPON_KEYS, FUSES, aims, charges, targets } from "./weapons.js";
import { W, H, WATER, landOf, remember, dice, places } from "./land.js";
import { world, wormAt, stroll, use, blast, settle, flood, fits, dirOf, DT, STEPS, DIRS, MAX_WIND, TURN } from "./sim.js";
import { reelOf, REEL_MS } from "./replays.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("minhocas");

export const SUDDEN = 12, RISE = 14;      // rounds before the sea starts to rise, and by how much each turn
export const MAX_LEGS = 120;              // a walk's most pieces
const LEAD = 1000, GRACE = 2500;          // ms to look around before the clock starts, and for the last action to arrive
const NEXT_SHOT = 10000;                  // at least this long for a turn's next shot

const pick = (key, label, def, values, say, sum = say) => ({ key, label, def, options: () => values.map(v => [v, say(v)]), summary: v => sum(v) });
const RANDOM = THEMES.length;
export const SETTINGS = [
  pick("worms", "Earthworms each", 3, [1, 2, 3, 4], v => String(v), n => tx("{n} {n|earthworm|earthworms} each", { n })),
  pick("health", "Starting health", 100, [50, 100, 150, 200], v => String(v), n => tx("{n} health", { n })),
  pick("time", "Turn time", 40, [20, 30, 40, 60, 90], n => tx("{n} seconds", { n }), n => tx("{n} s a turn", { n })),
  pick("land", "Landscape", RANDOM, [RANDOM, ...THEMES.keys()], v => v === RANDOM ? tx("Surprise") : tr(THEMES[v].name), v => v === RANDOM ? "" : tr(THEMES[v].name)),
  pick("replays", "Instant replays", 1, [1, 0], v => v ? tx("On") : tx("Off"), v => v ? "" : tx("no instant replays")),
  // Only the view minds it (swing.js): the rules take any aim.
  pick("swing", "Swinging aim", 0, [1, 0], v => v ? tx("On") : tx("Off"), v => v ? tx("swinging aim") : ""),
];
const setting = (st, key) => { const s = SETTINGS.find(s => s.key === key), v = Number(st && st[key]); return s.options().some(([o]) => o === v) ? v : s.def; };

export function newGame(players, settings, now) {
  const seed = Math.abs(Math.floor(now)) % 2147483646 + 1, rand = dice(seed), n = setting(settings, "worms"), land = setting(settings, "land");
  const g = {
    players: players.map(p => ({ ...p })), seed, seed0: seed, theme: land === RANDOM ? Math.floor(rand() * RANDOM) : land, holes: [], water: WATER,
    worms: [], cur: players.map(() => n - 1), ammo: players.map(() => WEAPON_KEYS.map(k => WEAPONS[k].ammo)),
    time: setting(settings, "time"), full: setting(settings, "health"), replays: setting(settings, "replays"), swing: setting(settings, "swing"), reel: null, extra: 0,
    turn: 0, round: 1, wind: 0, phase: "aim", using: null, left: 0, walked: 0, charge: null,
    n: 0, last: null, at: now, dur: 0, until: 0, done: false, winner: null,
  };
  const spots = places(landOf(g), players.length * n, rand);
  g.worms = players.map((_, t) => Array.from({ length: n }, (_, i) => {
    const [x, y] = spots[i * players.length + t];
    return { x, y, hp: g.full, f: x < W / 2 ? 1 : -1 };
  }));
  startTurn(g, Math.floor(rand() * players.length));
  return g;
}

export const alive = (g, seat) => g.worms[seat].some(b => b.hp > 0);
export const health = (g, seat) => g.worms[seat].reduce((a, b) => a + b.hp, 0);
export const turnOf = g => g.done ? -1 : g.turn;
// Nothing has been fired yet: right after a turn has passed, until the shot.
export const freshTurn = g => g.phase === "aim" && !g.using;
export const active = g => g.worms[g.turn][g.cur[g.turn]];
export const ammoOf = (g, seat, w) => g.ammo[seat][WEAPON_KEYS.indexOf(w)];
// The most steps the worm on turn may still walk.
export const legsLeft = g => g.phase === "aim" ? g.time * STEPS + STEPS + (g.extra || 0) / DT - g.walked : WEAPONS[g.using].retreat / DT + STEPS;

function startTurn(s, seat) {
  s.turn = seat;
  const team = s.worms[seat];
  do s.cur[seat] = (s.cur[seat] + 1) % team.length; while (team[s.cur[seat]].hp <= 0);
  s.seed = nextSeed(s.seed);
  s.wind = s.seed % (2 * MAX_WIND + 1) - MAX_WIND;
  s.phase = "aim"; s.using = null; s.left = 0; s.walked = 0; s.charge = null;
  // The clock waits for the replay of the turn before; whoever skips it may start walking sooner.
  s.extra = s.reel ? REEL_MS : 0;
  s.until = s.at + s.dur + s.extra + LEAD + s.time * 1000;
}

// Whether that left at most one team, and so ended the game.
function over(s) {
  const left = s.players.map((_, i) => i).filter(i => alive(s, i));
  if (left.length > 1) return false;
  s.done = true; s.charge = null;
  s.winner = left.length ? left[0] : null;
  return true;
}
function passOn(s) {
  if (over(s)) return;
  let seat = s.turn;
  do { seat = (seat + 1) % s.players.length; if (seat === 0) s.round++; } while (!alive(s, seat));
  startTurn(s, seat);
}

// ---- Actions --------------------------------------------------------------------------------------
// {t: "fire", walk, w, a?, p?, f?, x?, y?}   walks, then uses weapon w: direction a (sim.js DIRS), power p
//                                            1–100, fuse f in seconds, or the spot x, y
// {t: "end", walk}                           walks, then ends the turn (or the retreat)
// Either with show: true if nobody has seen the walk yet (a computer's), so that views take time over it.

const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function checkWalk(g, walk) {
  if (!Array.isArray(walk) || walk.length % 2 || walk.length > MAX_LEGS * 2) return null;
  let steps = 0;
  for (let i = 0; i < walk.length; i += 2) {
    if (!whole(walk[i], 0, TURN) || !whole(walk[i + 1], 1, 1e5)) return null;
    steps += walk[i + 1];
  }
  return steps <= legsLeft(g) ? steps : null;
}

// The action with only what it needs, or null if it can't be done.
function check(g, a) {
  if (!a || checkWalk(g, a.walk) === null) return null;
  const out = { t: a.t, walk: a.walk.slice(), ...(a.show && { show: true }) };
  if (a.t === "end") return out;
  if (a.t !== "fire" || g.phase !== "aim" || !WEAPON_KEYS.includes(a.w)) return null;
  if (g.using ? g.using !== a.w : ammoOf(g, g.turn, a.w) === 0) return null;
  out.w = a.w;
  if (aims(a.w)) { if (!whole(a.a, 0, DIRS - 1)) return null; out.a = a.a; }
  if (charges(a.w)) { if (!whole(a.p, 1, 100)) return null; out.p = a.p; }
  if (WEAPONS[a.w].fuse) { if (!FUSES.includes(a.f)) return null; out.f = a.f; }
  if (targets(a.w)) {
    if (!whole(a.x, 0, W - 1) || !whole(a.y, 0, H - 1)) return null;
    if (WEAPONS[a.w].kind === "teleport" && (a.y >= g.water || !fits(landOf(g), a.x, a.y))) return null;
    out.x = a.x; out.y = a.y;
  }
  return out;
}
// The shot of a checked action, as the simulation takes it.
export const shotOf = a => ({ w: a.w, dir: aims(a.w) ? dirOf(a.a) : null, power: (a.p || 0) / 100, fuse: a.f, x: a.x, y: a.y });

// A turn's action (checked) worked out; `rec` {frames, events} collects how it went for the view, with
// rec.walked the frames of the walk.
export function play(g, a, now, rec = null) {
  if (g.replays && !rec) rec = { frames: [], events: [] };
  const s = clone(g), w = world(g, landOf(g).slice(), rec), me = wormAt(w, g.turn, g.cur[g.turn]), hp = me.hp;
  const safe = stroll(w, me, a.walk), walked = w.step;
  if (rec) rec.walked = walked;
  let ends = !safe || a.t === "end";
  if (!ends) {
    const spec = WEAPONS[a.w], k = WEAPON_KEYS.indexOf(a.w);
    if (!s.using) {
      if (s.ammo[g.turn][k] > 0) s.ammo[g.turn][k]--;
      s.using = a.w; s.left = spec.shots || 1;
    }
    s.left--;
    s.walked += checkWalk(g, a.walk);
    if (spec.kind === "drop") s.charge = [me.x, me.y];
    use(w, me, shotOf(a));
    settle(w);
    if (!s.left) s.phase = "retreat";
    ends = me.hp < hp || !s.left && !spec.retreat;
  }
  if (ends) {
    if (s.charge) blast(w, s.charge[0], s.charge[1] - 3, WEAPONS[s.using]);
    settle(w);
    if (g.round > SUDDEN) flood(w, Math.max(0, g.water - RISE));
  }
  for (const b of w.worms) { const o = s.worms[b.team][b.i]; o.x = b.x; o.y = b.y; o.f = b.f; o.hp = b.gone ? 0 : b.hp; }
  s.water = w.water;
  if (w.holes !== g.holes) { s.holes = w.holes; remember(s, w.m); }
  s.n++; s.last = a; s.at = now;
  s.dur = (w.step - (a.show ? 0 : walked)) * DT;
  // The turn's best moment so far; the one of the turn before is over with this turn's first action.
  if (g.replays) s.reel = reelOf(freshTurn(g) ? null : g.reel, g, a, rec, s.n);
  if (ends) passOn(s);
  else if (!over(s)) s.until = now + s.dur + (s.left ? Math.max(NEXT_SHOT, g.until - now) : WEAPONS[s.using].retreat);
  return s;
}

export function act(g, seat, a, now) {
  if (g.done || seat !== g.turn) return null;
  const ok = check(g, a);
  return ok && play(g, ok, now);
}

// Time's up, and nothing came: the turn ends where the worm last stood.
export const tick = (g, now) => g.done || now < g.until + GRACE ? null : play(g, { t: "end", walk: [] }, now);

// Their earthworms leave with them.
export function removePlayer(g, seat, now) {
  if (!g.players[seat] || g.players[seat].out) return g;
  const s = clone(g);
  s.players[seat].out = true;
  for (const b of s.worms[seat]) b.hp = 0;
  if (s.done) return s;
  s.n++; s.last = null;
  if (s.reel) s.reel = null;
  if (g.turn === seat) { s.at = now; s.dur = 0; passOn(s); } else over(s);
  return s;
}

export function result(g) {
  if (!g.done) return null;
  return {
    winners: g.winner === null ? [] : [g.winner],
    ...(g.winner === null && { title: tx("Nobody left: a draw") }),
    lines: g.players.map((p, i) => p.out ? tx("{name}: left", { name: p.name })
      : alive(g, i) ? tx("{name}: {n} left, {hp} health", { name: p.name, n: g.worms[i].filter(b => b.hp > 0).length, hp: health(g, i) }) : tx("{name}: all gone", { name: p.name })),
  };
}
