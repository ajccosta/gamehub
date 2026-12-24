// Pool's rules, as pure functions over plain JSON: 8-ball, 9-ball and snooker, one entry each in
// VARIANTS. A shot is one action; the rules play it out with physics.js until every ball stops, then
// the variant's settle() decides fouls, points, who shoots next and whether the frame is over. The
// state keeps the balls as they stood before the last shot and the shot itself, so every view can
// replay the same simulation. With a shot clock, `until` is when the turn runs out; it starts once
// everyone has seen the last shot play out.
//
// Two sides play: a player each, or with more than two players a team each. Whatever belongs to a side
// (groups, scores, pots, the winner) is kept by side, 0 or 1, and VARIANTS only know sides. With teams,
// `sides` is each seat's side and `up` who shoots at each side's next visit: team-mates take the visits
// in turn, in seat order. With two players there are neither, and a seat is its side.
//
// Ball 0 is the white. Pool balls are 1..15 (1-7 solids, 8, 9-15 stripes); snooker's reds are 1..15
// and its colours 16..21 (yellow, green, brown, blue, pink, black).
import { start, run, DT } from "./physics.js";
import { scope, many } from "../../i18n.js";
import { dealTeams, emptyTeam, nextOf } from "../../teams.js";

const { t, msg, tr } = scope("pool");

const POOL = { L: 254, W: 127, R: 2.8575, corner: 8.6, middle: 7, rail: 12 };
const SNOOKER = { L: 356.9, W: 177.8, R: 2.625, corner: 7, middle: 5.8, rail: 13 };
const GAP = 0.01, NUDGE = 0.0035;         // cm between racked balls, and how far each sits off its spot: a
                                          // real rack is never perfect, so no two breaks spread alike
const BREAK_RAILS = 4;                    // object balls a break has to send to the cushions, if none drops
const GRACE = 500;                        // ms past the clock for a shot already on its way to arrive
const clone = g => JSON.parse(JSON.stringify(g));

// Snooker's markings: the baulk line, the D and the colours' spots.
const BAULK = 73.7, D_R = 29.2;
const SPOTS = { 16: [BAULK, SNOOKER.W / 2 + D_R], 17: [BAULK, SNOOKER.W / 2 - D_R], 18: [BAULK, SNOOKER.W / 2],
  19: [SNOOKER.L / 2, SNOOKER.W / 2], 20: [SNOOKER.L * .75, SNOOKER.W / 2], 21: [SNOOKER.L - 32.4, SNOOKER.W / 2] };
const COLOURS = { 16: msg("the yellow"), 17: msg("the green"), 18: msg("the brown"), 19: msg("the blue"), 20: msg("the pink"), 21: msg("the black") };
export const snookerValue = id => id >= 16 ? id - 14 : 1;
const isRed = id => id >= 1 && id <= 15;

// Where the white may be put with ball in hand.
export const ZONES = {
  kitchen: (t, x) => x <= t.L / 4,
  table: () => true,
  D: (t, x, y) => x <= BAULK && (x - BAULK) * (x - BAULK) + (y - t.W / 2) * (y - t.W / 2) <= D_R * D_R,
};

// A seeded random 0..1, stepping the seed kept in `box`.
function rand(box) {
  box.seed = (box.seed * 1103515245 + 12345) % 2147483648;
  return box.seed / 2147483648;
}
function shuffle(a, box) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(box) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Rack spots in rows of the given sizes, the first row's ball at (x0, W/2), rows going up the table.
function rack(t, x0, rows, box) {
  const d = 2 * t.R + GAP, dx = d * Math.sqrt(3) / 2, out = [], off = () => (rand(box) * 2 - 1) * NUDGE;
  rows.forEach((n, r) => { for (let j = 0; j < n; j++) out.push({ x: x0 + r * dx + off(), y: t.W / 2 + (j - (n - 1) / 2) * d + off() }); });
  return out;
}

const free = (t, balls, x, y, skip = -1) => x >= t.R && x <= t.L - t.R && y >= t.R && y <= t.W - t.R &&
  balls.every(b => b.id === skip || (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) >= 4 * t.R * t.R);

// Puts ball `id` back on the first free spot of `spots`, else on the line up the table from the first.
function respot(g, id, spots) {
  const t = tableOf(g), at = spots.find(([x, y]) => free(t, g.balls, x, y)) || (() => {
    const [x0, y] = spots[0];
    for (let x = x0; x < t.L - t.R; x += 0.5) if (free(t, g.balls, x, y)) return [x, y];
    for (let x = x0; x > t.R; x -= 0.5) if (free(t, g.balls, x, y)) return [x, y];
    return spots[0];
  })();
  g.balls.push({ id, x: at[0], y: at[1] });
}
// Seat `seat`'s side, the seats still playing for a side, and what to call it in a sentence.
export const sideOf = (g, seat) => g.sides ? g.sides[seat] : seat;
export const membersOf = (g, side) => g.players.map((_, i) => i).filter(i => sideOf(g, i) === side && !g.players[i].out);
const sideName = (g, side) => g.sides ? msg("Team {n}", { n: side + 1 }) : g.players[side].name;

const potsOf = (g, i) => (g.pots || [[], []])[i];
const footSpot = g => [[tableOf(g).L * .75, tableOf(g).W / 2]];

// What settle() returns is a list of sentences (msg), kept in the state for every device to show.
const potText = (g, ids) => ids.length ? msg("Potted {balls}.", { balls: many(ids.map(id => VARIANTS[g.variant].ballName(id))) }) : null;

// What was wrong with a shot in 8-ball and 9-ball, `wrong` naming the ball that shouldn't have been hit first.
function poolFoul(o, wrong) {
  if (o.late) return msg("out of time");
  if (o.cue) return msg("the white went in");
  if (o.first === null) return msg("nothing was hit");
  if (!o.on.includes(o.first)) return wrong();
  if (o.potted.length || (o.shots ? o.rail : o.rails >= BREAK_RAILS)) return null;
  return o.shots ? msg("no ball reached a cushion") : msg("the break was too soft");
}

// Must a shot by `side` say which pocket it is for? `call`: "eight", for the 8 only, or "all".
export const mustCall = (g, side = sideOf(g, g.turn)) => !!g.call && g.shots > 0 && (g.call === "all" || onEight(g, side));
const onEight = (g, side) => !!g.groups[side] && !left(g, g.groups[side]);

// ---- 8-ball -----------------------------------------------------------------------------------------

const groupOf = id => id >= 1 && id <= 7 ? "solids" : id >= 9 ? "stripes" : id === 8 ? "eight" : null;
const left = (g, group) => g.balls.filter(b => groupOf(b.id) === group).length;

const eight = {
  name: msg("8-ball"), table: POOL, zone: "kitchen", inHand: "table",
  ballName: id => id === 0 ? msg("the white") : msg("the {n}", { n: id }),
  rack(box) {
    const spots = rack(POOL, POOL.L * .75, [1, 2, 3, 4, 5], box);
    const solids = shuffle([1, 2, 3, 4, 5, 6, 7], box), stripes = shuffle([9, 10, 11, 12, 13, 14, 15], box);
    const corners = rand(box) < .5 ? [solids.pop(), stripes.pop()] : [stripes.pop(), solids.pop()];
    const rest = shuffle([...solids, ...stripes], box);
    return spots.map((s, i) => ({ id: i === 4 ? 8 : i === 10 ? corners[0] : i === 14 ? corners[1] : rest.pop(), ...s }));
  },
  // The balls the shooter must hit first.
  on(g, side) {
    const mine = g.groups[side];
    const ids = g.balls.map(b => b.id).filter(id => id !== 0);
    if (g.shots === 0) return ids;
    if (!mine) return ids.filter(id => id !== 8);
    const group = ids.filter(id => groupOf(id) === mine);
    return group.length ? group : [8];
  },
  target(g, side) {
    const mine = g.groups[side];
    return !mine ? t("open table") : !left(g, mine) ? t("pot the 8") : mine === "solids" ? t("pot solids") : t("pot stripes");
  },
  score(g, i) {
    const n = left(g, g.groups[i]);
    return !g.groups[i] ? "" : g.groups[i] === "solids" ? t("solids · {n} left", { n }) : t("stripes · {n} left", { n });
  },
  // The balls by a side's name: their group, those still to pot first in line.
  tray(g, i) {
    const group = g.groups[i];
    if (!group) return [];
    const ids = [1, 2, 3, 4, 5, 6, 7].map(id => group === "solids" ? id : id + 8), up = id => g.balls.some(b => b.id === id);
    return [...ids.map(id => ({ id, done: !up(id) })), { id: 8, done: !up(8) }];
  },
  settle(g, side, o) {
    const opp = 1 - side, brk = o.shots === 0, mine = g.groups[side], clear = mine && !o.before.some(id => groupOf(id) === mine);
    const foul = poolFoul(o, () => msg("{ball} was hit first", { ball: eight.ballName(o.first) }));
    const objects = o.potted.filter(id => id !== 0 && id !== 8);
    if (o.potted.includes(8)) {
      if (!brk) {
        g.done = true; g.winner = clear && !foul && o.called(8) ? side : opp;
        return [g.winner === side ? msg("Potted the 8!") : foul ? msg("The 8 went in on a foul ({foul}).", { foul })
          : clear ? msg("The 8 went into the wrong pocket.") : msg("The 8 went in too early.")];
      }
      respot(g, 8, footSpot(g));
    }
    // Only a ball in the pocket called for it counts, where calls are asked for; others stay down.
    const good = objects.filter(o.called);
    if (!foul && !brk && !mine && good.length) {
      g.groups[side] = groupOf(good[0]);
      g.groups[opp] = g.groups[side] === "solids" ? "stripes" : "solids";
    }
    const now = g.groups[side], own = list => now && !brk ? list.filter(id => groupOf(id) === now) : list;
    const keep = !foul && own(good).length > 0;
    g.turn = keep ? side : opp;
    g.inHand = foul ? "table" : null;
    const name = sideName(g, side);
    return [potText(g, o.potted.filter(id => id !== 0)), foul && msg("Foul: {foul}. Ball in hand.", { foul }),
      !foul && !keep && own(objects).length ? msg("Not in the pocket called.") : null,
      mine || !now ? null : now === "solids" ? msg("{name} has solids.", { name }) : msg("{name} has stripes.", { name })];
  },
  // How the frame stands for `me`, -1..1, before whose turn it is.
  value(g, me) {
    const mine = g.groups[me], theirs = g.groups[1 - me];
    return mine ? (left(g, theirs) - left(g, mine)) * .1 : 0;
  },
};

// ---- 9-ball -----------------------------------------------------------------------------------------
const lowest = g => Math.min(...g.balls.map(b => b.id).filter(id => id !== 0));
const nine = {
  name: msg("9-ball"), table: POOL, zone: "kitchen", inHand: "table",
  ballName: eight.ballName,
  rack(box) {
    const spots = rack(POOL, POOL.L * .75, [1, 2, 3, 2, 1], box), rest = shuffle([2, 3, 4, 5, 6, 7, 8], box);
    return spots.map((s, i) => ({ id: i === 0 ? 1 : i === 4 ? 9 : rest.pop(), ...s }));
  },
  on: g => [lowest(g)],
  target: g => t("hit the {n} first", { n: lowest(g) }),
  score: () => "",
  tray: (g, i) => potsOf(g, i).map(id => ({ id })),
  settle(g, side, o) {
    const opp = 1 - side, foul = poolFoul(o, () => msg("the {a} was hit before the {b}", { a: o.first, b: o.on[0] }));
    const objects = o.potted.filter(id => id !== 0);
    if (objects.includes(9)) {
      if (!foul) { g.done = true; g.winner = side; return [msg("Potted the 9!")]; }
      respot(g, 9, footSpot(g));
    }
    g.turn = !foul && objects.length ? side : opp;
    g.inHand = foul ? "table" : null;
    return [potText(g, objects), foul && msg("Foul: {foul}. Ball in hand.", { foul })];
  },
  value: g => (9 - g.balls.length) * .02,
};

// ---- Snooker ----------------------------------------------------------------------------------------
// g.on is "red", "colour" (any colour, after a red) or the id of the one colour left to pot.
const reds = g => g.balls.filter(b => isRed(b.id)).length;
const onAfter = g => reds(g) ? "red" : Math.min(...g.balls.map(b => b.id).filter(id => id >= 16), 21);
const remaining = g => reds(g) * 8 + g.balls.filter(b => b.id >= 16 && (reds(g) || b.id >= g.on)).reduce((a, b) => a + snookerValue(b.id), 0);
const snooker = {
  name: msg("Snooker"), table: SNOOKER, zone: "D", inHand: "D",
  ballName: id => id === 0 ? msg("the white") : isRed(id) ? msg("a red") : COLOURS[id],
  rack(box) {
    const t = SNOOKER, apex = SPOTS[20][0] + 2 * t.R + 0.5;
    return [...rack(t, apex, [1, 2, 3, 4, 5], box).map((s, i) => ({ id: i + 1, ...s })),
      ...Object.entries(SPOTS).map(([id, [x, y]]) => ({ id: +id, x, y }))];
  },
  on(g) {
    const ids = g.balls.map(b => b.id);
    return g.on === "red" ? ids.filter(isRed) : g.on === "colour" ? ids.filter(id => id >= 16) : [g.on];
  },
  target: g => g.on === "red" ? t("on a red") : g.on === "colour" ? t("on a colour") : t("on {ball}", { ball: COLOURS[g.on] }),
  score: (g, i) => String(g.scores[i]),
  tray(g, i) {
    const n = {};
    for (const id of potsOf(g, i)) { const k = isRed(id) ? 1 : id; n[k] = (n[k] || 0) + 1; }
    return Object.keys(n).map(id => ({ id: +id, n: n[id] }));
  },
  settle(g, side, o) {
    const opp = 1 - side, nominated = g.on === "colour" && o.first >= 16 ? o.first : null;
    const legalPot = id => g.on === "red" ? isRed(id) : g.on === "colour" ? id === nominated : id === g.on;
    let foul = null;
    if (o.late) foul = msg("out of time");
    else if (o.cue) foul = msg("the white went in");
    else if (o.first === null) foul = msg("nothing was hit");
    else if (!o.on.includes(o.first)) foul = msg("{ball} was hit first", { ball: snooker.ballName(o.first) });
    else { const bad = o.potted.find(id => !legalPot(id)); if (bad !== undefined) foul = msg("{ball} went in", { ball: snooker.ballName(bad) }); }
    const objects = o.potted.filter(id => id !== 0), last = g.on === 21;
    const text = [potText(g, objects)];
    if (foul) {
      const onValue = g.on === "red" ? 1 : g.on === "colour" ? 7 : snookerValue(g.on);
      const pts = Math.max(4, g.on === "colour" ? 4 : onValue, o.first === null ? 0 : snookerValue(o.first), ...objects.map(snookerValue));
      g.scores[opp] += pts;
      text.push(msg("Foul: {foul}. {pts} to {name}.", { foul, pts, name: sideName(g, opp) }));
    } else g.scores[side] += objects.reduce((a, id) => a + snookerValue(id), 0);
    // Colours come back while reds are left, after a foul, or when not the one on.
    for (const id of objects) if (id >= 16 && (foul || g.on === "red" || g.on === "colour" || id !== g.on)) respot(g, id, [SPOTS[id], ...[21, 20, 19, 18, 17, 16].map(c => SPOTS[c])]);
    if (last && (foul || objects.includes(21))) {
      if (g.scores[0] === g.scores[1]) {
        if (objects.includes(21) && !g.balls.some(b => b.id === 21)) respot(g, 21, [SPOTS[21]]);
        g.balls = g.balls.filter(b => b.id !== 0);
        g.turn = opp; g.inHand = "D"; g.on = 21;
        return [...text, msg("Level: the black is spotted again.")];
      }
      g.done = true; g.winner = g.scores[0] > g.scores[1] ? 0 : 1;
      return text;
    }
    const keep = !foul && objects.length > 0;
    if (keep) g.on = g.on === "red" ? "colour" : g.on === "colour" ? onAfter(g) : g.on + 1;
    else g.on = onAfter(g);
    g.turn = keep ? side : opp;
    g.inHand = o.cue || !g.balls.some(b => b.id === 0) ? "D" : null;
    return text;
  },
  value: (g, me) => (g.scores[me] - g.scores[1 - me]) / (remaining(g) + 25),
};

export const VARIANTS = { eight, nine, snooker };
export const tableOf = g => VARIANTS[g.variant].table;
// The balls to show by a side's name: [{id, done? (already off the table), n? (how many)}].
export const tray = (g, side) => VARIANTS[g.variant].tray(g, side);
export const onBalls = (g, seat = g.turn) => VARIANTS[g.variant].on(g, sideOf(g, seat));
export const targetOf = (g, seat = g.turn) => VARIANTS[g.variant].target(g, sideOf(g, seat));

// How much of a shot the table shows beforehand (`aim`), and which shots must name their pocket (`call`).
const AIDS = { full: msg("All the lines"), first: msg("To the first ball"), off: msg("Only the cue") };
const CALLS = { off: msg("None"), eight: msg("The 8"), all: msg("Every shot") };
const clockName = v => v ? t("{n} seconds", { n: v }) : t("Off");
export const SETTINGS = [
  { key: "variant", label: "Game", def: "eight", options: () => Object.entries(VARIANTS).map(([k, v]) => [k, tr(v.name)]), summary: v => tr((VARIANTS[v] || eight).name) },
  { key: "clock", label: "Shot clock", def: 30, options: () => [15, 30, 60, 0].map(v => [v, clockName(v)]), summary: v => v ? t("{n} s a shot", { n: v }) : t("no clock") },
  { key: "aim", label: "Aim assist", def: "full", options: () => Object.entries(AIDS).map(([k, v]) => [k, tr(v)]),
    summary: v => v === "off" ? t("no aim assist") : v === "first" ? t("short aim assist") : "" },
  { key: "call", label: "Call the pocket", def: "off", hidden: st => st.variant !== "eight", options: () => Object.entries(CALLS).map(([k, v]) => [k, tr(v)]),
    summary: v => v === "eight" ? t("the 8's pocket is called") : v === "all" ? t("every pocket is called") : "" },
];
export const MAX_PLAYERS = 8;

export function newGame(players, settings, now) {
  const variant = VARIANTS[settings.variant] ? settings.variant : "eight", V = VARIANTS[variant], t = V.table;
  const limit = (settings.clock === undefined ? 30 : +settings.clock || 0) * 1000;
  const box = { seed: Math.floor(Math.abs(now || 0)) % 2147483647 + 1 };
  const balls = V.rack(box);
  const cue = variant === "snooker" ? { x: BAULK - 12, y: t.W / 2 + 10 } : { x: t.L / 4 - 10, y: t.W / 2 };
  const first = Math.floor(box.seed / 7) % 2, seated = players.slice(0, MAX_PLAYERS).map(({ team, ...p }) => p);
  let sides = null, up;
  if (seated.length > 2) {
    sides = dealTeams(players.slice(0, MAX_PLAYERS), 2);
    if (emptyTeam(sides, 2)) sides = dealTeams(seated, 2);
    up = [sides.indexOf(0), sides.indexOf(1)];
  }
  return {
    variant, players: seated, ...(sides && { sides, up }),
    ...(AIDS[settings.aim] && settings.aim !== "full" && { aim: settings.aim }),
    ...(variant === "eight" && CALLS[settings.call] && settings.call !== "off" && { call: settings.call }),
    balls: [{ id: 0, ...cue }, ...balls], turn: sides ? up[first] : first, inHand: V.zone, shots: 0,
    groups: [null, null], scores: [0, 0], pots: [[], []], on: "red",
    n: 0, last: null, done: false, winner: -1,
    limit, until: limit ? (now || 0) + START_MS + limit : null,
  };
}

// How long a view takes over a shot of `steps` simulation steps: the cue's strike, then the balls, a
// little faster than life.
export const STRIKE_MS = 170, RATE = 1.3;
export const showMs = steps => STRIKE_MS + steps * DT / RATE;
const START_MS = 3000;                    // a new game's first clock waits for everyone to see the table

// Ends seat's turn in s: the variant settles outcome `o`, and the next clock starts after `show` ms.
function settle(s, seat, o, last, now, show) {
  const V = VARIANTS[s.variant], side = sideOf(s, seat), said = V.settle(s, side, o).filter(Boolean), foul = said.some(m => m.k.startsWith("Foul: "));
  s.pots = s.pots || [[], []];
  // The variant leaves the side that shoots next in `turn`; a visit over, the next one is a team-mate's.
  if (s.sides) {
    if (s.turn === side) s.turn = seat;
    else { s.up[side] = nextOf(membersOf(s, side), seat); s.turn = s.up[s.turn]; }
  }
  if (!foul) s.pots[side].push(...o.potted.filter(id => id !== 0));
  s.n = (s.n || 0) + 1;
  s.last = { ...last, seat, foul, text: said.length ? many(said, " ") : "", n: s.n };
  if (s.limit) s.until = (now || 0) + show + s.limit;
  return s;
}

// The shot clock: ms left for the player whose turn it is, and the foul when it has run out.
export const clock = (g, seat, now) => g.done || !g.limit || seat !== g.turn ? null : Math.max(0, Math.min(g.limit, g.until - now));
export function tick(g, now) {
  if (g.done || !g.limit || now < g.until + GRACE) return null;
  const s = clone(g), V = VARIANTS[s.variant];
  settle(s, g.turn, { late: true, first: null, rail: false, rails: 0, potted: [], cue: false, called: () => true, on: onBalls(s), before: s.balls.map(b => b.id), shots: s.shots }, {}, now, 0);
  if (!s.shots && !s.done) s.inHand = V.zone;       // the break is still to come
  return s;
}

// May the white go at (x, y) with ball in hand?
export function canPlace(g, x, y) {
  const t = tableOf(g);
  return !!g.inHand && ZONES[g.inHand](t, x, y) && free(t, g.balls, x, y, 0);
}

// Actions, from the seat whose turn it is:
//   {t: "shot", dx, dy, power 0..1, spin -1..1, side? -1..1, at?: {x, y}}   strike the white
//                  towards (dx, dy), the tip `spin` above its centre and `side` to the right; with
//                  ball in hand, from `at` first; `call` is the pocket (0..5) where one must be called
//   {t: "concede"}                                              from anyone: the other side wins
export function act(g, seat, a, now) {
  if (g.done || !a || !g.players[seat] || g.players[seat].out) return null;
  if (a.t === "concede") { const s = clone(g); s.done = true; s.winner = 1 - sideOf(s, seat); s.conceded = seat; return s; }
  if (a.t !== "shot" || seat !== g.turn || ![a.dx, a.dy, a.power, a.spin].every(Number.isFinite)) return null;
  const len = Math.sqrt(a.dx * a.dx + a.dy * a.dy);
  if (len < 1e-9 || !(a.power > 0 && a.power <= 1) || Math.abs(a.spin) > 1) return null;
  const side = a.side === undefined ? 0 : a.side;
  if (!Number.isFinite(side) || Math.abs(side) > 1) return null;
  const calls = mustCall(g);
  if (calls && !(Number.isInteger(a.call) && a.call >= 0 && a.call < 6)) return null;
  const s = clone(g), V = VARIANTS[s.variant];
  if (a.at) {
    if (!Number.isFinite(a.at.x) || !Number.isFinite(a.at.y) || !canPlace(s, a.at.x, a.at.y)) return null;
    s.balls = [{ id: 0, x: a.at.x, y: a.at.y }, ...s.balls.filter(b => b.id !== 0)];
  }
  if (!s.balls.some(b => b.id === 0)) return null;
  const shot = { dx: a.dx / len, dy: a.dy / len, power: a.power, spin: a.spin, side };
  const before = s.balls, sim = run(start(V.table, before, shot));
  const o = { first: sim.first, rail: sim.rail, rails: sim.rails.length, potted: sim.potted.map(p => p.id), cue: sim.potted.some(p => p.id === 0),
    called: id => !calls || sim.potted.some(p => p.id === id && p.pocket === a.call),
    on: onBalls(s), before: before.map(b => b.id), shots: s.shots };
  s.balls = sim.balls.map(b => ({ id: b.id, x: b.x, y: b.y }));
  s.shots++;
  return settle(s, seat, o, { before, shot, ...(calls && { call: a.call }), potted: sim.potted.map(p => ({ id: p.id, pocket: p.pocket })) }, now, showMs(sim.steps));
}

// A player who leaves hands the frame to the other side, unless there are team-mates to play on: then
// the next of them takes over.
export function removePlayer(g, seat, now) {
  if (g.done) return g;
  const s = clone(g), side = sideOf(s, seat);
  s.players[seat].out = true;
  const mates = membersOf(s, side);
  if (!mates.length) { s.done = true; s.winner = 1 - side; return s; }
  if (s.up[side] === seat) s.up[side] = nextOf(mates, seat);
  if (s.turn === seat) { s.turn = s.up[side]; if (s.limit) s.until = (now || 0) + s.limit; }
  return s;
}
