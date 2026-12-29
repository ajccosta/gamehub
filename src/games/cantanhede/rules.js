// Cantanhede: pure rules, no DOM. Imported by the view, the demo, the computer player (ai.js, which
// plays through the same options, advance, commit and bust) and test/cantanhede.test.mjs.
//
// Eleven columns, 2 to 12, as tall as each sum is likely (HEIGHTS). On your turn, roll four dice and
// split them into two pairs: each pair's sum moves a runner up that column. You have three runners a
// turn; once they're all out, only their columns can move. Roll again as long as you like, or stop to
// keep where the runners got (your markers move up to them). A roll you can't use is a bust: the
// runners go home and the turn's climb is lost. Reach the top of a column and stop there to claim it:
// it's yours, and nobody else climbs it again. Claim three columns (by the setting) to win. Four players
// going for four can share all eleven out first (3, 3, 3 and 2): then the most columns wins, ties shared.
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("cantanhede");

export const COLS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const HEIGHTS = { 2: 3, 3: 5, 4: 7, 5: 9, 6: 11, 7: 13, 8: 11, 9: 9, 10: 7, 11: 5, 12: 3 };
export const RUNNERS = 3;

export const SETTINGS = [
  { key: "target", label: "Columns to win", def: 3, options: () => [[2, tx("Two (quick)")], [3, tx("Three")], [4, tx("Four (long)")]],
    summary: v => v === 3 ? "" : tx("{v} columns to win", { v }) },
];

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

// The three ways to split four dice into two pairs, as index pairs.
export const PAIRINGS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];

// Where `seat` stands on column c this turn: its runner if there is one, else its marker.
const at = (s, seat, c) => s.runners[c] ?? s.pos[seat][c];

// What a roll offers: lists of one or two sums, each a choice the player can make (sorted, no
// repeats). A pair whose column is claimed, topped, or needs a fourth runner can't be used; when both
// sums work alone but not together (one runner left for two new columns), each is a choice of its own.
// Takes anything shaped like the state ({pos, runners, claimed, turn}).
export function options(s, dice) {
  const seat = s.turn, out = [], seen = new Set();
  const add = sums => { const k = sums.join(); if (!seen.has(k)) { seen.add(k); out.push(sums); } };
  for (const [[a, b], [c, d]] of PAIRINGS) {
    const x = dice[a] + dice[b], y = dice[c] + dice[d];
    const both = fits(s, seat, [x, y]);
    if (both) add(x <= y ? [x, y] : [y, x]);
    else {
      if (fits(s, seat, [x])) add([x]);
      if (fits(s, seat, [y])) add([y]);
    }
  }
  return out.sort((p, q) => q.length - p.length || p[0] - q[0] || (p[1] || 0) - (q[1] || 0));
}
// Whether `seat` can move up each of these columns, one step each, in order.
function fits(s, seat, sums) {
  const runners = { ...s.runners };
  for (const c of sums) {
    if (s.claimed[c] !== -1) return false;
    const here = runners[c] ?? s.pos[seat][c];
    if (here >= HEIGHTS[c]) return false;
    if (runners[c] === undefined && Object.keys(runners).length >= RUNNERS) return false;
    runners[c] = here + 1;
  }
  return true;
}
// Moves the runners up the chosen columns (assumes fits()).
export function advance(s, sums) {
  for (const c of sums) s.runners[c] = at(s, s.turn, c) + 1;
}
// Stopping: markers move up to the runners, a runner at the top claims its column, and everyone
// else's markers leave a claimed column. Returns the columns claimed.
export function commit(s) {
  const seat = s.turn, won = [];
  for (const [c, h] of Object.entries(s.runners)) {
    s.pos[seat][c] = h;
    if (h >= HEIGHTS[c]) {
      s.claimed[c] = seat; won.push(Number(c));
      s.pos.forEach((p, i) => { if (i !== seat) p[c] = 0; });
    }
  }
  s.runners = {};
  return won;
}
export const claimsOf = (s, seat) => COLS.filter(c => s.claimed[c] === seat).length;
// Who has won, [] while the game goes on: whoever claimed the target, or, once no column is left to
// climb, whoever claimed the most (several, if they tie). `out` says which seats have left.
export function winnersOf(s, out = s.players.map(p => p.out)) {
  const claims = out.map((gone, i) => gone ? -1 : claimsOf(s, i)), most = Math.max(...claims);
  if (most < s.target && COLS.some(c => s.claimed[c] === -1)) return [];
  return claims.flatMap((n, i) => n === most && n >= 0 ? [i] : []);
}

export function newGame(players, settings, now = 0) {
  const st = readSettings(SETTINGS, settings || {});
  const [seed, r] = rand32(stir(0xca57, now));
  const empty = () => Object.fromEntries(COLS.map(c => [c, 0]));
  return {
    players: players.map(p => ({ name: p.name, color: p.color, out: false })),
    target: st.target,
    pos: players.map(empty),              // each player's marker on each column (0 = not started)
    claimed: Object.fromEntries(COLS.map(c => [c, -1])),
    runners: {},                          // this turn's runners: column -> height
    turn: r % players.length,
    dice: null,                           // the roll to split, or null when it's roll or stop
    last: null,                           // what just happened, for the view and the status line
    seed, seq: 0, done: false,
    winner: -1,                           // the seat that won alone (-1 in a finished game: a tie, see winnersOf)
  };
}

// The end of a turn: the game's end if someone has won, else the next player's turn.
function endTurn(g) {
  const won = winnersOf(g);
  if (!won.length) return nextTurn(g);
  g.done = true; g.winner = won.length === 1 ? won[0] : -1; g.dice = null; g.runners = {};
}
function nextTurn(g) {
  g.dice = null; g.runners = {};
  for (let k = 1; k <= g.players.length; k++) {
    const t = (g.turn + k) % g.players.length;
    if (!g.players[t].out) { g.turn = t; return; }
  }
}

// Each action changes g and returns true, or false to refuse.
const ACTIONS = {
  roll(g, seat, a, now) {
    if (g.dice) return false;
    [g.seed] = rand32(stir(g.seed, now));
    const dice = [die(g), die(g), die(g), die(g)];
    if (!options(g, dice).length) {
      g.last = { type: "bust", seat, dice, runners: g.runners };
      endTurn(g);
    } else {
      g.dice = dice;
      g.last = { type: "roll", seat, dice };
    }
    return true;
  },
  pick(g, seat, a) {
    if (!g.dice) return false;
    const sums = options(g, g.dice)[a.i];
    if (!Array.isArray(sums)) return false;
    advance(g, sums);
    g.last = { type: "pick", seat, dice: g.dice, sums };
    g.dice = null;
    return true;
  },
  stop(g, seat) {
    if (g.dice || !Object.keys(g.runners).length) return false;
    const runners = g.runners, won = commit(g);
    g.last = { type: "stop", seat, runners, won };
    endTurn(g);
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

// A player who leaves is out, and their markers with them; the last one left wins.
export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  g = clone(g);
  g.players[seat].out = true;
  for (const c of COLS) g.pos[seat][c] = 0;
  const left = g.players.map((p, i) => i).filter(i => !g.players[i].out);
  if (left.length <= 1) { g.done = true; g.winner = left.length ? left[0] : -1; g.dice = null; g.runners = {}; }
  else if (g.turn === seat) nextTurn(g);
  g.seq++;
  return g;
}

// A player's climb, for the strip and the ranking: columns claimed, then how far up the rest.
export const progress = (g, seat) => COLS.reduce((v, c) => v + (g.claimed[c] === seat ? 1 : g.claimed[c] === -1 ? g.pos[seat][c] / HEIGHTS[c] : 0), 0);
