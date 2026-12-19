// Azulém's rules, as pure functions over plain JSON. Players draft tiles from factory displays and
// the centre into five pattern lines, then at the end of each round every full line moves one tile
// to the wall and scores it by its neighbours; tiles that don't fit drop to the floor and cost
// points. The game ends after the round in which someone fills a row of their wall.
//
// Colours are 0..4 (art.js draws them). Factories and the centre hold counts per colour. The wall
// is the classic coloured one: colour c sits in row r at column (r + c) % 5.

export const N = 5;                                        // colours, rows, columns
export const FLOOR = [-1, -1, -2, -2, -2, -3, -3];         // penalty for each floor space
export const FIRST = 5;                                    // the first-player marker, on the floor
export const TO_FLOOR = N;                                 // a take's `line` to drop it all on the floor
export const BONUS = { row: 2, column: 7, colour: 10 };
const PER_COLOUR = 20, PER_FACTORY = 4;
export const factoriesFor = n => 2 * n + 1;

export const colAt = (row, c) => (row + c) % N;          // where colour c goes on the wall
export const colourAt = (row, col) => (col - row + N) % N;

export const SETTINGS = [];

const clone = g => JSON.parse(JSON.stringify(g));
const zeros = () => Array(N).fill(0);
const sum = a => a.reduce((x, y) => x + y, 0);

// A seeded random 0..1, stepping the seed kept in the state.
function rand(g) {
  g.seed = (Math.imul(g.seed, 1103515245) + 12345) >>> 0 & 0x7fffffff;
  return g.seed / 2147483648;
}

// Fill each factory with four tiles from the bag, tipping the lid back in when the bag runs out.
function refill(g) {
  g.factories = g.factories.map(() => {
    const f = zeros();
    for (let k = 0; k < PER_FACTORY; k++) {
      if (!sum(g.bag)) { g.bag = g.lid; g.lid = zeros(); }
      const left = sum(g.bag);
      if (!left) break;
      let r = Math.floor(rand(g) * left), c = 0;
      while (r >= g.bag[c]) r -= g.bag[c++];
      g.bag[c]--; f[c]++;
    }
    return f;
  });
  g.centre = zeros();
  g.marker = true;     // the first-player marker waits in the centre
}

export function newGame(players, settings = {}, now = 1) {
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color })),
    seed: (Math.abs(Math.floor(now)) % 2147483647) || 1,
    bag: Array(N).fill(PER_COLOUR), lid: zeros(),
    factories: Array(factoriesFor(players.length)).fill(null), centre: zeros(), marker: true,
    boards: players.map(() => ({ lines: Array.from({ length: N }, () => ({ c: -1, n: 0 })), wall: Array.from({ length: N }, () => zeros()), floor: [], score: 0 })),
    turn: 0, starter: 0, round: 1, moves: 0, done: false, winners: [], last: null,
  };
  refill(g);
  return g;
}

// Can colour c go on line `row` of this board?
export function fits(board, row, c) {
  const l = board.lines[row];
  return l.n < row + 1 && (l.c === -1 || l.c === c) && !board.wall[row][colAt(row, c)];
}

const sourceOf = (g, from) => from === -1 ? g.centre : g.factories[from];
const live = g => g.players.map((p, i) => i).filter(i => !g.players[i].out);

// Every take the player on turn can make: [{from, c, line}], lines before the floor.
export function takes(g) {
  if (g.done) return [];
  const b = g.boards[g.turn], out = [];
  [-1, ...g.factories.keys()].forEach(from => {
    const src = sourceOf(g, from);
    for (let c = 0; c < N; c++) if (src[c]) {
      for (let row = 0; row < N; row++) if (fits(b, row, c)) out.push({ t: "take", from, c, line: row });
      out.push({ t: "take", from, c, line: TO_FLOOR });
    }
  });
  return out;
}

// Tiles onto the floor; past its seven spaces they go to the lid (the marker is never lost).
function drop(g, b, c, n) {
  for (let k = 0; k < n; k++) {
    if (b.floor.length < FLOOR.length) b.floor.push(c);
    else if (c !== FIRST) g.lid[c]++;
    else { const old = b.floor[FLOOR.length - 1]; if (old !== FIRST) g.lid[old]++; b.floor[FLOOR.length - 1] = FIRST; }
  }
}

// Points for a tile just placed at (row, col): its run across plus its run down (a lone tile 1).
export function placeScore(wall, row, col) {
  const run = (dr, dc) => { let k = 0, r = row + dr, c = col + dc; while (r >= 0 && r < N && c >= 0 && c < N && wall[r][c]) k++, r += dr, c += dc; return k; };
  const across = run(0, -1) + run(0, 1), down = run(-1, 0) + run(1, 0);
  return (across ? across + 1 : 0) + (down ? down + 1 : 0) || 1;
}
export const floorPenalty = floor => floor.reduce((s, _, i) => s + FLOOR[i], 0);

// End-of-game bonuses for one wall.
export function bonuses(wall) {
  let rows = 0, cols = 0, colours = 0;
  for (let r = 0; r < N; r++) if (wall[r].every(Boolean)) rows++;
  for (let c = 0; c < N; c++) if (wall.every(row => row[c])) cols++;
  for (let c = 0; c < N; c++) if (wall.every((row, r) => row[colAt(r, c)])) colours++;
  return { rows, cols, colours, points: rows * BONUS.row + cols * BONUS.column + colours * BONUS.colour };
}

// The round's end: full lines go to the wall and score, floors cost, and either the game ends or the
// factories fill again and whoever took the marker starts.
function endRound(g) {
  const report = [];
  g.boards.forEach((b, i) => {
    let gained = 0;
    const placed = [];
    b.lines.forEach((l, row) => {
      if (l.n !== row + 1) return;
      const col = colAt(row, l.c);
      b.wall[row][col] = 1;
      gained += placeScore(b.wall, row, col);
      placed.push([row, col]);
      g.lid[l.c] += row;
      b.lines[row] = { c: -1, n: 0 };
    });
    const lost = floorPenalty(b.floor);
    for (const c of b.floor) if (c !== FIRST) g.lid[c]++;
    if (b.floor.includes(FIRST)) g.starter = i;
    b.floor = [];
    b.score = Math.max(0, b.score + gained + lost);
    report.push({ gained, lost, placed });
  });
  if (g.boards.some((b, i) => !g.players[i].out && b.wall.some(row => row.every(Boolean)))) return finish(g, report);
  g.round++;
  refill(g);
  g.turn = g.players[g.starter].out ? next(g, g.starter) : g.starter;
  return report;
}

function finish(g, report) {
  g.boards.forEach((b, i) => { const x = bonuses(b.wall); b.score += x.points; if (report) report[i].bonus = x.points; });
  g.done = true;
  const alive = live(g), rows = i => bonuses(g.boards[i].wall).rows;
  const best = Math.max(...alive.map(i => g.boards[i].score));
  let top = alive.filter(i => g.boards[i].score === best);
  const most = Math.max(...top.map(rows));
  g.winners = top.filter(i => rows(i) === most);
  return report;
}

const next = (g, from) => { for (let k = 1; k <= g.players.length; k++) { const t = (from + k) % g.players.length; if (!g.players[t].out) return t; } return from; };
const marketEmpty = g => !sum(g.centre) && g.factories.every(f => !sum(f));

// One action: {t: "take", from: factory index or -1 for the centre, c: colour, line: 0..4 or TO_FLOOR}.
export function act(g0, seat, a, now) {
  if (!a || g0.done || seat !== g0.turn || a.t !== "take") return null;
  const { from, c, line } = a;
  if (!Number.isInteger(from) || from < -1 || from >= g0.factories.length || !Number.isInteger(c) || c < 0 || c >= N
    || !Number.isInteger(line) || line < 0 || line > TO_FLOOR) return null;
  const b0 = g0.boards[seat], src0 = sourceOf(g0, from);
  if (!src0[c] || (line < N && !fits(b0, line, c))) return null;
  const g = clone(g0), b = g.boards[seat], src = sourceOf(g, from), n = src[c];
  src[c] = 0;
  if (from === -1 && g.marker) { g.marker = false; drop(g, b, FIRST, 1); }
  else if (from >= 0) { for (let k = 0; k < N; k++) g.centre[k] += src[k]; g.factories[from] = zeros(); }
  let onLine = 0;
  if (line < N) {
    const l = b.lines[line];
    onLine = Math.min(n, line + 1 - l.n);
    l.c = c; l.n += onLine;
  }
  drop(g, b, c, n - onLine);
  g.moves++;
  g.last = { seat, from, c, n, line, round: g.round, report: null };
  if (marketEmpty(g)) g.last.report = endRound(g);
  else g.turn = next(g, seat);
  return g;
}

// A player leaving: their board stays but they take no more turns; one player left wins.
export function removePlayer(g0, seat) {
  const g = clone(g0);
  g.players[seat].out = true;
  if (g.done) return g;
  const alive = live(g);
  if (alive.length <= 1) { g.done = true; g.winners = alive; return g; }
  if (g.turn === seat) g.turn = next(g, seat);
  return g;
}
