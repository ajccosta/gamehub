// Cinfães: pure rules, no DOM. Imported by the view, the demo, the computer player (ai.js, which scores
// through the same BOXES and usable) and test/cinfaes.test.mjs.
//
// Five dice, thirteen boxes. On your turn, roll up to three times, keeping any dice you like between
// rolls, then write the dice into one of your open boxes, for a zero if they don't fit it. 63 in the
// upper boxes (three of each face) earns 35 more. With the setting on, a five of a kind rolled after
// the five of a kind box is filled is a joker: 100 more if that box holds its 50, and it stands in for
// a full house or a straight (see usable for where it may go). Most points once every box is full wins.
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("cinfaes");

export const DICE = 5, MAX_ROLLS = 3;
export const UPPER_GOAL = 63, UPPER_BONUS = 35, JOKER_BONUS = 100;

// How many dice show each face: counts([2, 2, 5, 6, 6])[2] is 2.
export const counts = dice => { const n = [0, 0, 0, 0, 0, 0, 0]; for (const v of dice) n[v]++; return n; };
const sum = n => n.reduce((s, k, v) => s + k * v, 0);
const most = n => Math.max(...n);
// Whether the dice hold `len` faces in a row.
const run = (n, len) => { let k = 0; for (let v = 1; v <= 6; v++) { k = n[v] ? k + 1 : 0; if (k >= len) return true; } return false; };

// The score sheet, top to bottom. The rules, the view and the computer all read this table, so a new
// box is one entry:
//   score(n)  what dice with these counts are worth there
//   joker     what a joker scores there (default: score(n))
//   face      the face an upper box counts (upper boxes earn the bonus together)
//   pic       its picture: a shape in art.js and what to draw with it
//   par       what a good player gets from it on average, which is what using it up costs (ai.js)
const upper = (face, name, par) => ({ id: "n" + face, name, face, score: n => n[face] * face, pic: ["die", face], par });
export const BOXES = [
  upper(1, msg("Ones"), 2.1),
  upper(2, msg("Twos"), 5.3),
  upper(3, msg("Threes"), 8.6),
  upper(4, msg("Fours"), 12.2),
  upper(5, msg("Fives"), 15.7),
  upper(6, msg("Sixes"), 19.2),
  { id: "three", name: msg("3 of a kind"), score: n => most(n) >= 3 ? sum(n) : 0, pic: ["tiles", "aaa.."], par: 21.7 },
  { id: "four", name: msg("4 of a kind"), score: n => most(n) >= 4 ? sum(n) : 0, pic: ["tiles", "aaaa."], par: 13.1 },
  { id: "full", name: msg("Full house"), score: n => n.includes(3) && n.includes(2) ? 25 : 0, joker: 25, pic: ["tiles", "aaabb"], par: 22.6 },
  { id: "small", name: msg("Small straight"), score: n => run(n, 4) ? 30 : 0, joker: 30, pic: ["stairs", 4], par: 29.5 },
  { id: "large", name: msg("Large straight"), score: n => run(n, 5) ? 40 : 0, joker: 40, pic: ["stairs", 5], par: 32.7 },
  { id: "five", name: msg("5 of a kind"), score: n => most(n) === 5 ? 50 : 0, pic: ["tiles", "aaaaa"], par: 16.9 },
  { id: "chance", name: msg("Chance"), score: sum, pic: ["any"], par: 22 },
];
export const boxById = id => BOXES.find(b => b.id === id);

export const SETTINGS = [
  { key: "joker", label: "Later fives of a kind", def: 1, options: () => [[1, tx("+100 and a joker")], [0, tx("Nothing extra")]],
    summary: v => v ? "" : tx("no jokers") },
  { key: "boxes", label: "Score sheet", def: 0, options: () => [[0, tx("All thirteen boxes")], [1, tx("Combinations only (quick)")]],
    summary: v => v ? tx("combinations only") : "" },
];
// The boxes a game is played with.
export const boxesOf = g => g.boxes ? BOXES.filter(b => !b.face) : BOXES;

export const clone = o => JSON.parse(JSON.stringify(o));

// Randomness comes from a seed kept in the state, stirred with the host's clock on each roll, so the
// rules stay pure and every device that replays an action gets the same dice.
function rand32(s) {
  s = (s + 0x6D2B79F5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, (t ^ (t >>> 14)) >>> 0];
}
const stir = (seed, now) => (seed ^ (Math.floor(now || 0) % 4294967296)) | 0;
function die(g) { let r; [g.seed, r] = rand32(g.seed); return 1 + Math.floor(r / 4294967296 * 6); }

// Which of the `open` boxes a joker showing `face` may go in: that face's upper box while it's open,
// else any lower box, else (for a zero) whatever is left.
export function usable(open, face) {
  const own = open.filter(b => b.face === face), low = open.filter(b => !b.face);
  return own.length ? own : low.length ? low : open;
}
export const openBoxes = (g, seat) => boxesOf(g).filter(b => g.sheets[seat][b.id] === undefined);

// What the dice on the table can score for the player on turn: [{id, pts, extra}], `extra` being the 100.
export function choices(g) {
  if (g.done || !g.dice) return [];
  const sheet = g.sheets[g.turn], n = counts(g.dice), open = openBoxes(g, g.turn);
  const joker = !!g.joker && most(n) === DICE && sheet.five !== undefined;
  const extra = joker && sheet.five > 0 ? JOKER_BONUS : 0;
  return (joker ? usable(open, g.dice[0]) : open).map(b => ({ id: b.id, pts: joker ? b.joker ?? b.score(n) : b.score(n), extra }));
}

// A player's sums, for the sheet, the strip and the ranking.
export const upperSum = (g, seat) => BOXES.reduce((s, b) => s + (b.face ? g.sheets[seat][b.id] || 0 : 0), 0);
export const upperBonus = (g, seat) => upperSum(g, seat) >= UPPER_GOAL ? UPPER_BONUS : 0;
export const total = (g, seat) => BOXES.reduce((s, b) => s + (g.sheets[seat][b.id] || 0), 0) + upperBonus(g, seat) + g.extra[seat];

export function newGame(players, settings, now = 0) {
  const st = readSettings(SETTINGS, settings || {});
  const [seed, r] = rand32(stir(0xc1f5, now));
  return {
    players: players.map(p => ({ name: p.name, color: p.color, out: false })),
    joker: st.joker, boxes: st.boxes,
    sheets: players.map(() => ({})),      // each player's filled boxes: box id -> points
    extra: players.map(() => 0),          // each player's 100s
    turn: r % players.length,
    dice: null,                           // the dice on the table, or null before the turn's first roll
    kept: [false, false, false, false, false],
    rolls: 0,                             // rolls made this turn
    last: null,                           // what just happened, for the view and the status line
    seed, seq: 0, done: false, winners: [],
  };
}

// On to the next player with a box to fill; with none, the game is over and the highest total wins.
function nextTurn(g) {
  g.dice = null; g.rolls = 0; g.kept = g.kept.map(() => false);
  const n = g.players.length;
  for (let k = 1; k <= n; k++) {
    const t = (g.turn + k) % n;
    if (!g.players[t].out && openBoxes(g, t).length) { g.turn = t; return; }
  }
  const left = g.players.map((p, i) => i).filter(i => !g.players[i].out), top = Math.max(...left.map(i => total(g, i)));
  g.done = true; g.winners = left.filter(i => total(g, i) === top);
}

// Each action changes g and returns true, or false to refuse.
const ACTIONS = {
  // Rolls the dice that aren't kept (all of them, the first time).
  roll(g, seat, a, now) {
    if (g.rolls >= MAX_ROLLS || g.kept.every(k => k)) return false;
    [g.seed] = rand32(stir(g.seed, now));
    g.dice = g.kept.map((k, i) => k ? g.dice[i] : die(g));
    g.rolls++;
    g.last = { type: "roll", seat, dice: g.dice, kept: g.kept };
    return true;
  },
  // Locks or unlocks each of these dice (`dice`: their places, 0 to 4).
  keep(g, seat, a) {
    if (!g.dice || g.rolls >= MAX_ROLLS || !Array.isArray(a.dice) || !a.dice.length || a.dice.length > DICE) return false;
    for (const i of a.dice) {
      if (!Number.isInteger(i) || i < 0 || i >= DICE) return false;
      g.kept[i] = !g.kept[i];
    }
    g.last = { type: "keep", seat };
    return true;
  },
  score(g, seat, a) {
    const c = choices(g).find(c => c.id === a.box);
    if (!c) return false;
    g.sheets[seat][c.id] = c.pts;
    g.extra[seat] += c.extra;
    g.last = { type: "score", seat, dice: g.dice, box: c.id, pts: c.pts, extra: c.extra };
    nextTurn(g);
    return true;
  },
};

export function act(g, seat, a, now = 0) {
  if (!a || g.done || seat !== g.turn || !Object.hasOwn(ACTIONS, a.type)) return null;
  const next = clone(g);
  if (!ACTIONS[a.type](next, seat, a, now)) return null;
  next.seq = g.seq + 1;
  return next;
}

// A player who leaves is out of the running; the rest (even one alone) play their sheets to the end.
export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  g = clone(g);
  g.players[seat].out = true;
  if (g.players.every(p => p.out)) { g.done = true; g.dice = null; }
  else if (g.turn === seat) nextTurn(g);
  g.seq++;
  return g;
}
