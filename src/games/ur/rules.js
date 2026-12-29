// The Royal Game of Ur (Finkel's rules): pure rules, no DOM. Imported by the view, the demo and
// test/ur.test.mjs.
//
// Each player races 7 pieces along their own 14-square path: 4 private squares, the 8 shared
// squares of the middle row, then 2 private squares, and off the board with an exact roll. The roll
// is four binary dice (0–4). Landing on a rosette rolls again; landing on an opponent in the middle
// row sends it home, except on the middle rosette, which is safe.

export const PIECES = 7;
export const DICE = 4;
export const HOME = 0;               // not yet on the board
export const OFF = 15;               // borne off; squares 1..14 are the path
export const SHARED = [5, 12];       // first and last square of the middle row
export const ROSETTES = [4, 8, 14];
export const SAFE = 8;               // the middle rosette: no captures there

// Where path square p of a player sits on the classic 3×8 board: row 0 is that player's own outer
// row, 1 the middle. Home and off wait in the two gap squares (columns 4 and 5) of the outer row.
export function cellOf(p) {
  if (p === HOME) return { row: 0, col: 4 };
  if (p === OFF) return { row: 0, col: 5 };
  if (p <= 4) return { row: 0, col: 4 - p };
  if (p <= 12) return { row: 1, col: p - 5 };
  return { row: 0, col: 20 - p };
}
export const isShared = p => p >= SHARED[0] && p <= SHARED[1];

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

export function newGame(players, settings, now = 0) {
  const [seed, r] = rand32(stir(0x5eed, now));
  return {
    players: players.map(p => ({ name: p.name, color: p.color, out: false })),
    pieces: players.map(() => Array(PIECES).fill(HOME)),
    turn: r % players.length,
    roll: null,                 // the roll to move, or null before rolling
    dice: null,                 // the four dice behind the last roll (0/1 each)
    last: null,                 // what just happened, for the view and the status line
    seed, seq: 0, done: false, winner: -1,
  };
}

// Where a piece would land with this roll, or -1 when it can't move.
export function target(g, seat, i, roll = g.roll) {
  const from = g.pieces[seat][i];
  if (!roll || from === OFF) return -1;
  const to = from + roll;
  if (to > OFF) return -1;
  if (to !== OFF && g.pieces[seat].includes(to)) return -1;
  if (to === SAFE && opponentAt(g, seat, to) !== -1) return -1;
  return to;
}
// The opponent's piece on a shared square, as [seat, index], or -1.
export function opponentAt(g, seat, p) {
  if (!isShared(p)) return -1;
  for (let s = 0; s < g.pieces.length; s++) if (s !== seat) {
    const i = g.pieces[s].indexOf(p);
    if (i >= 0) return [s, i];
  }
  return -1;
}
// The pieces that can move now; of the pieces waiting at home only the first counts.
export function movable(g, seat = g.turn) {
  const out = [];
  g.pieces[seat].forEach((p, i) => {
    if (p === HOME && g.pieces[seat].indexOf(HOME) !== i) return;
    if (target(g, seat, i) >= 0) out.push(i);
  });
  return out;
}

export const offCount = (g, seat) => g.pieces[seat].filter(p => p === OFF).length;

function nextTurn(g) {
  g.roll = null;
  g.turn = (g.turn + 1) % g.players.length;
}

// Each action changes g and returns true, or false to refuse.
const ACTIONS = {
  roll(g, seat, a, now) {
    if (g.roll !== null) return false;
    let r;
    [g.seed, r] = rand32(stir(g.seed, now));
    g.dice = Array.from({ length: DICE }, (_, k) => (r >>> k) & 1);
    g.roll = g.dice.reduce((x, y) => x + y, 0);
    const pass = !movable(g, seat).length;
    g.last = { type: "roll", seat, roll: g.roll, pass };
    if (pass) nextTurn(g);
    return true;
  },
  move(g, seat, a) {
    const i = Number(a.piece), from = g.pieces[seat][i];
    if (g.roll === null || !(Number.isInteger(i) && i >= 0 && i < PIECES)) return false;
    // Pieces at home are all alike: any of them stands for the first.
    const piece = from === HOME ? g.pieces[seat].indexOf(HOME) : i;
    const to = target(g, seat, piece);
    if (to < 0) return false;
    const hit = opponentAt(g, seat, to);
    if (hit !== -1) g.pieces[hit[0]][hit[1]] = HOME;
    g.pieces[seat][piece] = to;
    const again = ROSETTES.includes(to);
    g.last = { type: "move", seat, piece, from, to, hit: hit === -1 ? null : hit, again };
    if (offCount(g, seat) === PIECES) { g.done = true; g.winner = seat; g.roll = null; return true; }
    if (again) g.roll = null;
    else nextTurn(g);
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

// With two players, whoever stays wins.
export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  g = clone(g);
  g.players[seat].out = true;
  g.done = true;
  g.winner = g.players.findIndex(p => !p.out);
  g.roll = null;
  g.seq++;
  return g;
}
