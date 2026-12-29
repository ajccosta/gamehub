// Snakes and Ladders: pure rules, no DOM. Imported by the view, the demo, the computer player
// (ai.js, which plays through the same moveCounter, choices and settleDuel) and test/snakes.test.mjs.
//
// Squares 1..N (N = size²) wind up the board from the bottom left; 0 is the start, off the board.
// Every game deals a new board: snakes and ladders at random, kept only if a game on it takes about
// as long as on a board without any (expectedTurns), so no board is a walkover or a slog.
//
// Plain Snakes and Ladders has no decisions. Here each turn starts with one: roll one die, or two
// for their sum, which is further but risks doubles, and doubles move you back. More than one counter
// adds which to move, and duels make where you land matter against the others.
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t: tx, msg, tr } = scope("snakes");

export const SIZES = [8, 10, 12];
// Snakes and ladders of each kind per 100 squares, by the density setting.
export const DENSITY = { 1: [msg("Few"), 5], 2: [msg("Normal"), 8], 3: [msg("Many"), 11] };

// Twists: rules to switch on and combine. Each is a lobby chip under "Twists" and a line of the rules,
// and the rules read it as B[key] (boardOf).
export const TWISTS = [
  { key: "bump", name: "Duels", on: () => tx("duels"), def: 1, hint: "Land on another player's counter and you both roll a die. The lower roll goes back to the nearest snake behind it and slides down (or to the start, with no snake behind). Ties roll again." },
  { key: "exact", name: "Exact finish", on: () => tx("exact finish"), def: 1, hint: "Reach the last square with the exact number; the rest of the move bounces back down." },
];

export const SETTINGS = [
  { key: "size", label: "Board", def: 10, options: () => SIZES.map(s => [s, `${s}×${s}`]), summary: v => `${v}×${v}` },
  { key: "density", label: "Snakes and ladders", def: 2, options: () => Object.entries(DENSITY).map(([k, [name]]) => [Number(k), tr(name)]),
    summary: v => v === 2 ? "" : v === 1 ? tx("few snakes and ladders") : tx("many snakes and ladders") },
  { key: "dice", label: "Dice", def: 2, options: () => [[1, tx("One die")], [2, tx("One or two, your call")]],
    summary: v => v === 2 ? tx("one or two dice") : tx("one die") },
  { key: "tokens", label: "Counters each", def: 1, options: () => [[1, tx("One")], [2, tx("Two")], [3, tx("Three")]],
    summary: v => v > 1 ? tx("{v} counters each", { v }) : "" },
  ...TWISTS.map(t => ({ key: t.key, label: t.name, hint: t.hint, group: "Twists", def: t.def,
    options: () => [[0, tx("Off")], [1, tx("On")]], summary: v => v ? t.on() : "" })),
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
function stream(seed) {
  let s = seed;
  return () => { let r; [s, r] = rand32(s); return r / 4294967296; };
}
function die(g) { let r; [g.seed, r] = rand32(g.seed); return 1 + Math.floor(r / 4294967296 * 6); }

// Where square s sits: row from the bottom and column from the left (rows alternate direction).
export function cellOf(n, s) {
  const r = Math.floor((s - 1) / n), k = (s - 1) % n;
  return { row: r, col: r % 2 ? n - 1 - k : k };
}

// What the rules need to know about a game's board, built once per state: the jump from every square
// (itself when there's no snake or ladder) and the settings.
export function boardOf(g) {
  const N = g.size * g.size, jump = Array.from({ length: N + 1 }, (_, i) => i);
  for (const [a, b] of g.jumps) jump[a] = b;
  return { n: g.size, N, jump, ...g.opts };
}

// How far a roll moves: one die its number, two dice their sum, but doubles move back that much.
export const deltaOf = dice => dice.length === 2 && dice[0] === dice[1] ? -2 * dice[0] : dice.reduce((a, b) => a + b, 0);
// How many dice a player may roll.
export const counts = B => B.dice === 2 ? [1, 2] : [1];

// Where a counter on `from` ends up moving `delta` (back when negative, never past the start): the
// square it lands on, then where a snake or ladder there takes it.
export function landing(B, from, delta) {
  let land = Math.max(0, from + delta), bounced = false;
  if (land > B.N) { land = B.exact ? 2 * B.N - land : B.N; bounced = !!B.exact; }
  return { land, to: B.jump[land], bounced };
}

// The counters a roll can move: those not home yet (counters sharing a square are alike, so only the
// first of them counts).
export function choices(B, mine) {
  const out = [];
  mine.forEach((x, t) => { if (x !== B.N && mine.indexOf(x) === t) out.push(t); });
  return out;
}

// Moves counter t of `seat` in s ({tokens: [[square]]}). Changes s.tokens; returns what happened,
// with `foes`: the other players' counters where it ended up, to duel (with duels on, not those of
// players in `out`).
export function moveCounter(s, B, seat, t, delta, out) {
  const from = s.tokens[seat][t], { land, to, bounced } = landing(B, from, delta), foes = [];
  s.tokens[seat][t] = to;
  if (B.bump && to > 0 && to < B.N) s.tokens.forEach((ts, q) => {
    if (q !== seat && !out[q]) ts.forEach((x, k) => { if (x === to) foes.push([q, k]); });
  });
  return { from, land, to, bounced, foes, jump: to > land ? "ladder" : to < land ? "snake" : null };
}
// Where a duel's loser on square x goes: down the nearest snake whose head is behind it, else the start.
export function sendBack(B, x) {
  for (let h = x - 1; h > 0; h--) if (B.jump[h] < h) return { head: h, to: B.jump[h] };
  return { head: 0, to: 0 };
}
// Settles a duel between the mover's counter and a foe's ([seat, counter] each): the loser goes back.
// Changes s.tokens; returns the loser and where it went.
export function settleDuel(s, B, mover, foe, moverWon) {
  const [q, k] = moverWon ? foe : mover, from = s.tokens[q][k], { head, to } = sendBack(B, from);
  s.tokens[q][k] = to;
  return { loser: [q, k], from, head, to };
}
export const home = (B, mine) => mine.every(x => x === B.N);

// Every roll of `count` dice as [probability, dice], and every distance they move as [probability, delta].
export function rolls(count) {
  const out = [];
  if (count === 1) for (let a = 1; a <= 6; a++) out.push([1 / 6, [a]]);
  else for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) out.push([a === b ? 1 / 36 : 2 / 36, [a, b]]);
  return out;
}
const deltaCache = {};
export function deltas(count) {
  if (!deltaCache[count]) {
    const m = new Map();
    for (const [p, dice] of rolls(count)) { const d = deltaOf(dice); m.set(d, (m.get(d) || 0) + p); }
    deltaCache[count] = [...m].map(([d, p]) => [p, d]);
  }
  return deltaCache[count];
}

// How many turns one counter needs from each square, on average, choosing one die or two well: the
// board's distance to the end, which balances new boards and is what the computer player weighs.
export function expectedTurns(B) {
  const E = new Float64Array(B.N + 1).fill(B.N / 3.5), options = counts(B).map(deltas);
  E[B.N] = 0;
  for (let it = 0; it < 3000; it++) {
    let change = 0;
    for (let s = B.N - 1; s >= 0; s--) {
      let best = Infinity;
      for (const all of options) {
        let v = 1;
        for (const [p, d] of all) v += p * E[landing(B, s, d).to];
        best = Math.min(best, v);
      }
      change = Math.max(change, Math.abs(best - E[s]));
      E[s] = best;
    }
    if (change < 1e-7) break;
  }
  return E;
}

// The square at a row from the bottom and a column from the left.
export const squareAt = (n, row, col) => row * n + (row % 2 ? n - 1 - col : col) + 1;

// A random board: `per100` snakes and as many ladders for every 100 squares, each one to four rows
// long and leaning at most a few columns, as on a printed board, and no square the end of two of
// them (so a counter never chains).
function deal(n, per100, rand) {
  const N = n * n, count = Math.max(2, Math.round(per100 * N / 100)), used = new Set([1, N]), jumps = [];
  const int = k => Math.floor(rand() * k), lean = Math.ceil(n / 4);
  for (let k = 0; k < 2 * count; k++) for (let tries = 0; tries < 400; tries++) {
    const { row, col } = cellOf(n, 2 + int(N - 2)), up = 1 + int(Math.min(4, Math.ceil(n / 3))), c2 = col + int(2 * lean + 1) - lean;
    if (row + up >= n || c2 < 0 || c2 >= n) continue;
    const lo = squareAt(n, row, col), hi = squareAt(n, row + up, c2);
    if (lo < 2 || hi >= N || used.has(lo) || used.has(hi)) continue;
    used.add(lo); used.add(hi);
    jumps.push(k % 2 ? [hi, lo] : [lo, hi]);   // ladders and snakes in turn
    break;
  }
  return jumps;
}
export function newBoard(n, density, opts, rand) {
  const base = { n, N: n * n, jump: Array.from({ length: n * n + 1 }, (_, i) => i), exact: opts.exact, dice: 1 };
  const plain = expectedTurns(base)[0];
  let jumps;
  for (let tries = 0; tries < 60; tries++) {
    jumps = deal(n, DENSITY[density][1], rand);
    const jump = base.jump.slice();
    for (const [a, b] of jumps) jump[a] = b;
    const e = expectedTurns({ ...base, jump })[0];
    if (e > 0.6 * plain && e < 1.4 * plain) break;
  }
  return jumps;
}

export function newGame(players, settings, now = 0) {
  const st = readSettings(SETTINGS, settings || {});
  const opts = { dice: st.dice, tokens: st.tokens };
  for (const t of TWISTS) opts[t.key] = st[t.key];
  const seed0 = stir(0x5eed5, now), [seed, r] = rand32(seed0);
  return {
    players: players.map(p => ({ name: p.name, color: p.color, out: false })),
    size: st.size, opts,
    jumps: newBoard(st.size, st.density, opts, stream(seed0 ^ 0x51ab)),
    tokens: players.map(() => Array(st.tokens).fill(0)),
    turn: r % players.length,
    dice: null,                 // the roll to move by, or null before rolling
    last: null,                 // what just happened, for the view and the status line
    seed, seq: 0, done: false, winner: -1,
  };
}

const outs = g => g.players.map(p => p.out);
function nextTurn(g) {
  g.dice = null;
  for (let k = 1; k <= g.players.length; k++) {
    const t = (g.turn + k) % g.players.length;
    if (!g.players[t].out) { g.turn = t; return; }
  }
}
// Moves the counter, fights its duels one by one (until the mover loses one), then ends the turn.
function move(g, B, seat, t) {
  const delta = deltaOf(g.dice), r = moveCounter(g, B, seat, t, delta, outs(g)), duels = [];
  for (const foe of r.foes) {
    const rolls = [];
    let a, b;
    do { a = die(g); b = die(g); rolls.push([a, b]); } while (a === b);
    duels.push({ foe, rolls, ...settleDuel(g, B, [seat, t], foe, a > b) });
    if (a < b) break;
  }
  const { foes, ...moved } = r;
  g.last = { type: "move", seat, token: t, dice: g.dice, delta, ...moved, duels };
  if (home(B, g.tokens[seat])) { g.done = true; g.winner = seat; g.dice = null; }
  else nextTurn(g);
}

// Each action changes g and returns true, or false to refuse.
const ACTIONS = {
  roll(g, seat, a, now) {
    const count = Number(a.count ?? 1), B = boardOf(g);
    if (g.dice !== null || !counts(B).includes(count)) return false;
    let r;
    [g.seed, r] = rand32(stir(g.seed, now));
    g.dice = Array.from({ length: count }, () => die(g));
    const offer = choices(B, g.tokens[seat]);
    g.last = { type: "roll", seat, dice: g.dice };
    // Nothing to choose: the move makes itself.
    if (offer.length === 1) move(g, B, seat, offer[0]);
    return true;
  },
  move(g, seat, a) {
    const t = Number(a.token), B = boardOf(g);
    if (g.dice === null || !(Number.isInteger(t) && t >= 0 && t < g.opts.tokens) || g.tokens[seat][t] === B.N) return false;
    move(g, B, seat, t);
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

// A player who leaves is out; the last one left wins.
export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  g = clone(g);
  g.players[seat].out = true;
  const left = g.players.map((p, i) => i).filter(i => !g.players[i].out);
  if (left.length <= 1) { g.done = true; g.winner = left.length ? left[0] : -1; g.dice = null; }
  else if (g.turn === seat) nextTurn(g);
  g.seq++;
  return g;
}
