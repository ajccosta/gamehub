// Darts: pure rules, no DOM. A throw is {x, y, push, side}: where the mark was on the board (mm), how
// hard the dart went against the ideal (1), and how far sideways the wrist sent it (mm). Everything after
// that is arithmetic, so every device puts the dart in the same bed.
import { bedAt, points, sticks, BEDS, REACH } from "./board.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("darts");

export const VISIT = 3;                    // darts to a visit
const DROP = 460;                          // mm a dart falls on its way to the board, thrown just right
const clone = g => JSON.parse(JSON.stringify(g));
const others = (g, seat) => g.sheets.filter((s, i) => i !== seat && !g.players[i].out);

// Where a throw lands: too soft falls low, too hard flies high.
export function landing({ x, y, push, side }) {
  const tenth = v => Math.round(v * 10) / 10;
  return { x: tenth(x + side), y: tenth(y + DROP * (1 - 1 / (push * push))) };
}

// ---- The games. A new one is one entry here ---------------------------------------------------------
//   start()              a player's sheet at the start of a leg
//   dart(g, seat, bed)   marks it, and says "won" (the leg) or "bust" (the visit counts for nothing)
//   figure(sheet)        the big number beside the name; `what`, the word under it, if it needs one
//   aims(g, seat)        the numbers worth lighting up on the board, if there are few
// `counted` games go down from a number, so they have a way to finish and checkouts to hint at.
const x01 = from => ({
  name: String(from), counted: true, from,
  start: () => ({ left: from }),
  dart(g, seat, bed) {
    const s = g.sheets[seat], left = s.left - points(bed), doubles = g.finish === "double";
    if (left < 0 || (doubles && (left === 1 || (left === 0 && bed.m !== 2)))) return "bust";
    s.left = left;
    return left === 0 ? "won" : undefined;
  },
  figure: s => s.left,
});

export const CRICKET = [20, 19, 18, 17, 16, 15, 25];
export const CLOSED = 3;                   // marks that close a number
export const CLOCK = [...Array(20).keys()].map(i => i + 1).concat(25);

export const VARIANTS = {
  301: x01(301),
  501: x01(501),
  cricket: {
    name: msg("Cricket"), what: msg("points"),
    start: () => ({ marks: CRICKET.map(() => 0), points: 0 }),
    dart(g, seat, { n, m }) {
      const s = g.sheets[seat], k = CRICKET.indexOf(n), rest = others(g, seat);
      if (k < 0) return;
      const over = Math.max(0, s.marks[k] + m - CLOSED);
      s.marks[k] = Math.min(CLOSED, s.marks[k] + m);
      if (over && rest.some(o => o.marks[k] < CLOSED)) s.points += over * n;
      if (s.marks.every(c => c === CLOSED) && rest.every(o => s.points >= o.points)) return "won";
    },
    figure: s => s.points,
  },
  clock: {
    name: msg("Around the Clock"), what: msg("next"),
    start: () => ({ at: 0 }),
    dart(g, seat, { n }) {
      const s = g.sheets[seat];
      if (n === CLOCK[s.at] && ++s.at === CLOCK.length) return "won";
    },
    figure: s => s.at < CLOCK.length ? CLOCK[s.at] === 25 ? "Bull" : CLOCK[s.at] : "–",
    aims: (g, seat) => [CLOCK[g.sheets[seat].at]],
  },
};
export const variantOf = g => VARIANTS[g.variant];
export const figure = (g, seat) => variantOf(g).figure(g.sheets[seat]);

// feel: how much of a throw's error reaches the board, and whether the mark is shown while aiming.
export const FEELS = {
  easy: { name: msg("Steady"), k: .45, mark: true },
  normal: { name: msg("Pub"), k: 1, mark: true },
  hard: { name: msg("By eye"), k: 1.4, mark: false },
};

const pick = table => () => Object.entries(table).map(([id, v]) => [id, tr(v.name)]);
const ORDERED = ["501", "301", "cricket", "clock"];
export const SETTINGS = [
  { key: "variant", label: "Game", def: "501", options: () => ORDERED.map(id => [id, tr(VARIANTS[id].name)]), summary: v => tr(VARIANTS[v].name) },
  { key: "finish", label: "Finish on", def: "double", options: () => [["double", t("a double")], ["any", t("anything")]],
    hidden: st => !VARIANTS[st.variant || "501"].counted, hint: "Double: the dart that brings you to zero must land in the thin outer ring or the bull.",
    summary: v => v === "any" ? t("finish on anything") : t("double out") },
  { key: "legs", label: "Legs to win", def: 1, options: () => [1, 2, 3, 5].map(n => [n, String(n)]),
    summary: v => v > 1 ? t("first to {n} legs", { n: v }) : "" },
  { key: "feel", label: "Throwing", def: "normal", options: pick(FEELS), hint: "Steady forgives a rough throw. By eye hides the mark you aim with.",
    summary: v => v === "normal" ? "" : tr(FEELS[v].name) },
  { key: "hint", label: "Checkout hints", def: "on", options: () => [["on", t("On")], ["off", t("Off")]], hidden: st => !VARIANTS[st.variant || "501"].counted,
    summary: v => v === "off" ? t("no checkout hints") : "" },
];
const chosen = (settings, key) => {
  const s = SETTINGS.find(s => s.key === key), v = (settings || {})[key], o = s.options().find(([id]) => String(id) === String(v));
  return o ? o[0] : s.def;
};

export function newGame(players, settings, now) {
  const variant = chosen(settings, "variant"), start = VARIANTS[variant].start;
  return {
    players: players.map(p => ({ ...p })), variant, finish: chosen(settings, "finish"), legs: chosen(settings, "legs"), feel: chosen(settings, "feel"), hint: chosen(settings, "hint") === "on",
    seed: Math.floor(now) % 2147483646 + 1, n: 0,
    leg: 1, starter: 0, turn: 0, won: players.map(() => 0),
    sheets: players.map(start), before: start(),      // the thrower's sheet as their visit began, for a bust
    visit: [],                                        // this visit's beds
    stuck: [],                                        // the darts on the board [{x, y, stuck}], till the next visit's first
    stats: players.map(() => ({ darts: 0, points: 0, best: 0 })),
    last: null, done: false, winner: null,
  };
}

// ---- Turns ---------------------------------------------------------------------------------------------
function visitBy(g, seat) {
  g.turn = seat; g.visit = []; g.before = clone(g.sheets[seat]);
}
function next(g, from) {
  const n = g.players.length;
  for (let k = 1; k <= n; k++) if (!g.players[(from + k) % n].out) return (from + k) % n;
  return from;
}

const num = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
export const PUSH = [.7, 1.3], SIDE = 300;

export function act(g0, seat, a) {
  if (g0.done || seat !== g0.turn || !a || a.type !== "throw") return null;
  if (!num(a.x, -REACH, REACH) || !num(a.y, -REACH, REACH) || !num(a.push, ...PUSH) || !num(a.side, -SIDE, SIDE)) return null;
  const g = clone(g0), at = landing(a), bed = bedAt(at.x, at.y), stats = g.stats[seat];
  if (!g.visit.length) g.stuck = [];
  const stuck = sticks(at.x, at.y);
  g.stuck.push({ ...at, stuck });
  g.visit.push(bed);
  g.n++; stats.darts++;
  const said = variantOf(g).dart(g, seat, bed);
  let end = null;
  if (said === "bust") { g.sheets[seat] = clone(g.before); end = "bust"; }
  else if (said === "won") end = ++g.won[seat] >= g.legs ? "game" : "leg";
  else if (g.visit.length === VISIT) end = "visit";
  const total = said === "bust" ? 0 : g.visit.reduce((s, b) => s + points(b), 0);
  g.last = { n: g.n, seat, aim: { x: a.x, y: a.y }, push: a.push, side: a.side, ...at, stuck, bed, end, visit: g.visit, total, left: g.sheets[seat] };
  if (!end) return g;
  stats.points += total; stats.best = Math.max(stats.best, total);
  if (end === "game") { g.done = true; g.winner = seat; g.turn = -1; return g; }
  if (end === "leg") {
    g.leg++;
    g.starter = next(g, g.starter);
    g.sheets = g.players.map(variantOf(g).start);
    visitBy(g, g.starter);
  } else visitBy(g, next(g, seat));
  return g;
}

export function removePlayer(g0, seat) {
  if (g0.done || g0.players[seat].out) return g0;
  const g = clone(g0);
  g.players[seat].out = true;
  const left = g.players.flatMap((p, i) => p.out ? [] : i);
  if (left.length < 2) { g.done = true; g.winner = left.length ? left[0] : null; g.turn = -1; return g; }
  if (g.turn === seat) visitBy(g, next(g, seat));
  return g;
}

// What seat i scores with three darts, over its finished visits.
export function average(g, i) {
  const { points, darts } = g.stats[i], thrown = darts - (i === g.turn ? g.visit.length : 0);
  return thrown ? Math.round(points / thrown * 30) / 10 : 0;
}

// ---- Checkouts -----------------------------------------------------------------------------------------
// How good each bed is as the last dart (doubles that halve into more doubles first) and on the way there.
const LIKED = [20, 16, 8, 18, 12, 10, 4, 14, 6, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
const lastCost = b => b.m === 1 ? 0 : b.m === 3 ? 6 : b.n === 25 ? 4 : LIKED.indexOf(b.n) / 10;
const wayCost = b => b.m === 1 ? (b.n === 25 ? 4 : 2) : b.m === 3 ? 3 + (20 - b.n) / 10 : 6;
const EACH = BEDS.filter((b, i) => BEDS.findIndex(o => o.n === b.n && o.m === b.m) === i).map(({ n, m }) => ({ n, m }));

// The way out from `left` with this many darts, as beds in the order to throw them; null if there's none.
export function checkout(left, darts, finish) {
  if (left > 60 * darts || left < 1) return null;
  let best = null;
  const lasts = EACH.filter(b => finish !== "double" || b.m === 2);
  const go = (rest, way, cost) => {
    if (best && cost >= best.cost) return;
    for (const b of lasts) if (points(b) === rest) { const c = cost + lastCost(b); if (!best || c < best.cost) best = { cost: c, way: [...way, b] }; }
    if (way.length + 1 >= darts) return;
    for (const b of EACH) {
      const prev = way[way.length - 1];
      // Dearest first, so each set is tried in one order.
      if (points(b) >= rest || (prev && wayCost(b) > wayCost(prev))) continue;
      go(rest - points(b), [...way, b], cost + wayCost(b));
    }
  };
  go(left, [], 0);
  if (!best) return null;
  const last = best.way.pop();
  return [...best.way.sort((a, b) => points(b) - points(a)), last];
}
// The hint for the seat about to throw, if the game shows one.
export function hintFor(g) {
  if (g.done || !g.hint || !variantOf(g).counted) return null;
  return checkout(g.sheets[g.turn].left, VISIT - g.visit.length, g.finish);
}
