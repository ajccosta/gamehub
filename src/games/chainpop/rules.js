// Cocó Wars rules (first made as Chainpop), from github.com/ajccosta/chainpop (engine.js). Pure: no DOM, no shared state.
import { scope } from "../../i18n.js";
const { t: tx, msg, tr } = scope("chainpop");

export const PALETTE = ["#e8473f", "#2f7de1", "#24a865", "#f2b417", "#8e5bd8", "#f07c2a", "#17a6a6", "#e0559a", "#7a8a1f", "#5b6bd8"];
export const colorFor = i => i < PALETTE.length ? PALETTE[i] : `hsl(${Math.round((i * 137.508) % 360)} 68% 52%)`;
// Board side by player count, informed by bot simulation (docs/bot-simulation.md).
// 5 and 7 players are interpolated; more than 8 players is unvalidated.
const AUTO_SIZE = { 2: 6, 3: 6, 4: 7, 5: 7, 6: 8, 7: 8, 8: 8 };
export const autoSize = n => AUTO_SIZE[n] ?? Math.min(15, Math.max(5, Math.ceil(Math.sqrt(n * 8))));
export const clone = o => JSON.parse(JSON.stringify(o));

// Every game option lives here: the lobby draws a control per entry, the summary line reads `summary`,
// and newGame() reads the values. A new option is one more entry (plus whatever rule uses it).
export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const SETTINGS = [
  { key: "size", label: "Board", def: 0,
    options: n => [[0, tx("Auto ({n}×{n})", { n: autoSize(n) })], ...range(4, 15).map(k => [k, `${k}×${k}`])],
    summary: (v, n, st, g) => { const k = g ? g.size : v || autoSize(n); return `${k}×${k}`; } },
  { key: "popAt", label: "Pops at", def: 4,
    options: () => range(2, 8).map(k => [k, tx("{n} dots", { n: k })]),
    summary: v => tx("pops at {v}", { v }) },
  { key: "clock", label: "Clock", def: 0,
    options: () => [[0, tx("Off")], [30, "30 s"], [60, "1 min"], [120, "2 min"], [180, "3 min"], [300, "5 min"], [600, "10 min"]],
    summary: v => !v ? "" : v < 60 ? tx("{n} s each", { n: v }) : tx("{n} min each", { n: v / 60 }) },
  { key: "inc", label: "Per move", def: 0, hidden: st => !st.clock,
    options: () => [[0, "+0 s"], [1, "+1 s"], [2, "+2 s"], [3, "+3 s"], [5, "+5 s"], [10, "+10 s"]],
    summary: (v, n, st) => st.clock && v ? tx("+{v} s per move", { v }) : "" },
  { key: "randomStart", label: "Random starts", def: 0,
    options: () => [[0, tx("Off")], [1, tx("On")]],
    summary: v => v ? tx("random starts") : "" },
];

// Modifiers: optional twists that combine freely. Each entry is also a lobby setting (an on/off chip
// in the "Modifiers" group; `levels` adds choices beyond plain on), and plugs into the rules through
// the hooks it needs:
//   setup(g, level, rng)   at newGame, after the board exists (place terrain)
//   land(s, k, seat, per)  a burst throws `per` dots onto cell k; return true if this mod handled it
//   afterMove(s, wave)     once the chain reaction is over; wave(cells) adds an animation step
//   turnStart(s)           when a player's turn begins
// Terrain lives on the cell as `t`: "rock" (nothing goes there), "bomb", "gold".
export const SHRINK_ROUNDS = 4;
export const MODS = [
  { key: "walls", icon: "🪨", name: "Walls", hint: "Rocks on the board. Nothing grows there and bursts stop at them.",
    setup: (g, level, rng) => scatter(rng, g, "rock", Math.max(2, Math.round(g.size * g.size / 10))) },
  { key: "bombs", icon: "💣", name: "Bombs", hint: "A burst that hits a bomb sets it off, taking all 8 squares around it.",
    levels: [[1, msg("Shown")], [2, msg("Hidden")]],
    setup: (g, level, rng) => scatter(rng, g, "bomb", Math.max(2, Math.round(g.size * g.size / 18))) },
  { key: "gold", icon: "👑", name: "Golden square", hint: "Own it when your turn starts and it gains a dot, up to the brink of bursting.",
    setup: (g, level, rng) => scatter(rng, g, "gold", 1, i => ring(g.size, i) > 0 || g.size < 5),
    turnStart(s) {
      const x = s.cells.find(c => c.t === "gold");
      if (x && x.o === s.turn && x.n < s.popAt - 1) x.n++;
    } },
  { key: "fort", icon: "🏰", name: "Fortresses", hint: "A blob one dot from bursting can't be taken: a burst only knocks a dot off it.",
    land(s, k, seat, per) {
      const x = s.cells[k];
      if (x.o < 0 || x.o === seat || x.n < Math.max(2, s.popAt - 1)) return false;
      x.n = Math.max(1, x.n - per);
      return true;
    } },
  { key: "wrap", icon: "🌀", name: "Wraparound", hint: "The edges join up: a burst off one side lands on the other." },
  { key: "shrink", icon: "⏳", name: "Shrinking board", hint: `Every ${SHRINK_ROUNDS} rounds the outer ring turns to rock, and whatever was on it is lost.`,
    setup: g => { g.moves = 0; g.ring = 0; g.shrinkAt = SHRINK_ROUNDS * g.players.length; },
    afterMove(s, wave) {
      s.moves++;
      if (s.moves < s.shrinkAt || s.size - 2 * (s.ring + 1) < 2) return;
      const doomed = s.cells.map((_, i) => i).filter(i => ring(s.size, i) === s.ring);
      for (const i of doomed) s.cells[i] = { o: -1, n: 0, t: "rock" };
      s.ring++;
      s.shrinkAt = s.moves + SHRINK_ROUNDS * s.players.filter(p => !p.out).length;
      wave(doomed);
    } },
];
for (const m of MODS) SETTINGS.push({
  key: m.key, label: m.name, icon: m.icon, hint: m.hint, group: "Modifiers", def: 0,
  options: () => [[0, tx("Off")], ...(m.levels || [[1, "On"]]).map(([k, label]) => [k, tr(label)])],
  summary: v => v ? `${m.icon} ${tr(m.name)}${m.levels ? ` (${tr(m.levels.find(([k]) => k === v)[1]).toLowerCase()})` : ""}` : "",
});
const modsOn = s => MODS.filter(m => s.mods && s.mods[m.key]);

// How far a cell is from the edge: 0 is the outer ring.
export const ring = (size, i) => { const r = Math.floor(i / size), c = i % size; return Math.min(r, c, size - 1 - r, size - 1 - c); };
// Put `count` pieces of terrain on random plain cells (that pass `ok`).
function scatter(rng, g, t, count, ok = () => true) {
  const free = shuffle(g.cells.map((_, i) => i).filter(i => !g.cells[i].t && ok(i)), rng);
  for (const i of free.slice(0, count)) g.cells[i].t = t;
}
export function readSettings(st = {}) {
  const out = {};
  for (const d of SETTINGS) {
    const v = Number(st[d.key]);
    out[d.key] = d.options(2).some(([k]) => k === v) || (d.key === "size" && v >= 4 && v <= 15) ? v : d.def;
  }
  return out;
}
export function describeSettings(st, n) {
  return SETTINGS.filter(d => !d.hidden || !d.hidden(st)).map(d => d.summary(st[d.key], n, st)).filter(Boolean).join(" · ");
}

// Where a new game's randomness comes from, unless newGame is given another source: a whole number below `max`.
export function randomInt(max) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max;
}
export function shuffle(list, rng = randomInt) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
export function randomStarts(size, players, ok = () => true, rng = randomInt) {
  const cells = Array.from({ length: size * size }, (_, i) => i).filter(ok);
  for (let tries = 0; tries < 300; tries++) {
    const chosen = [];
    const blocked = new Set();
    for (const i of shuffle(cells.slice(), rng)) {
      if (blocked.has(i)) continue;
      chosen.push(i);
      blocked.add(i);
      const r = Math.floor(i / size), c = i % size;
      if (r > 0) blocked.add(i - size);
      if (r < size - 1) blocked.add(i + size);
      if (c > 0) blocked.add(i - 1);
      if (c < size - 1) blocked.add(i + 1);
      if (chosen.length === players) return chosen;
    }
  }
  return null;
}

export function newGame(players, settings, rng = randomInt) {
  const st = readSettings(settings), size = st.size || autoSize(players.length);
  const game = {
    size, popAt: st.popAt, seq: 0, turn: rng(players.length), winner: -1, last: -1,
    cells: Array.from({ length: size * size }, () => ({ o: -1, n: 0 })),
    players: players.map(p => ({ name: p.name, color: p.color, moved: false, out: false, first: -1, firstAt: 0, turns: 0 })),
    drops: 0,
    pie: players.length === 2 && !st.randomStart ? 1 : 0,   // the pie rule (OPENERS): 1 until the second player has chosen
    clock: st.clock ? { left: players.map(() => st.clock * 1000), inc: st.inc * 1000, turnAt: 0 } : null,
    // On an Auto board with three or more players, the board follows the number still in (refit). A size
    // picked by hand stays, and the Shrinking board modifier shrinks it its own way.
    fit: !st.size && !st.shrink && players.length > 2,
    mods: Object.fromEntries(MODS.filter(m => st[m.key]).map(m => [m.key, st[m.key]])),
  };
  for (const m of modsOn(game)) if (m.setup) m.setup(game, st[m.key], rng);
  if (st.randomStart) {
    const starts = randomStarts(size, players.length, i => !game.cells[i].t, rng);
    if (starts) starts.forEach((cell, seat) => {
      game.cells[cell] = { o: seat, n: game.popAt - 1 };
      Object.assign(game.players[seat], { moved: true, first: cell, firstAt: ++game.drops });
    });
  }
  return game;
}

// Chess clock: `left` is each player's bank at the start of the current turn; the player on turn
// has been spending since `turnAt` (a time in the future means their turn hasn't started yet).
export function clockLeft(g, i, now) {
  if (!g.clock) return null;
  let t = g.clock.left[i];
  if (i === g.turn && g.winner === -1 && !g.players[i].out && now > g.clock.turnAt) t -= now - g.clock.turnAt;
  return Math.max(0, t);
}
// After a state change: charge the mover (if any) and start the next turn's clock at `startAt`.
export function retime(prev, next, mover, now, startAt) {
  if (!next.clock) return next;
  if (mover != null) next.clock.left[mover] = clockLeft(prev, mover, now) + next.clock.inc;
  if (mover != null || prev.turn !== next.turn) next.clock.turnAt = startAt;
  return next;
}

export function counts(s) {
  const c = s.players.map(() => 0);
  for (const x of s.cells) if (x.o >= 0) c[x.o]++;
  return c;
}

export function neighbors(size, i) {
  const r = Math.floor(i / size), c = i % size, out = [];
  if (r > 0) out.push(i - size);
  if (r < size - 1) out.push(i + size);
  if (c > 0) out.push(i - 1);
  if (c < size - 1) out.push(i + 1);
  return out;
}

// Where a burst from cell i throws its dots: up, down, left, right (across the edges with
// Wraparound), never onto rock.
export function links(s, i) {
  const n = s.size, r = Math.floor(i / n), c = i % n;
  const out = s.mods && s.mods.wrap
    ? [((r + n - 1) % n) * n + c, ((r + 1) % n) * n + c, r * n + (c + n - 1) % n, r * n + (c + 1) % n]
    : neighbors(n, i);
  return [...new Set(out)].filter(k => k !== i && s.cells[k].t !== "rock");
}
// The 8 cells around a bomb, and the bomb itself (wrapping too with Wraparound).
function blast(s, i) {
  const n = s.size, r = Math.floor(i / n), c = i % n, wrap = s.mods && s.mods.wrap, out = new Set();
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    let rr = r + dr, cc = c + dc;
    if (wrap) { rr = (rr + n) % n; cc = (cc + n) % n; } else if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
    if (s.cells[rr * n + cc].t !== "rock") out.add(rr * n + cc);
  }
  return [...out];
}
// Dots landing on a cell take it over, unless a modifier says otherwise.
function land(s, k, seat, per) {
  if (modsOn(s).some(m => m.land && m.land(s, k, seat, per))) return;
  s.cells[k].n += per;
  s.cells[k].o = seat;
}

// The pie rule (OPENERS): with two players, the first player's second drop is the other's first blob;
// the other then picks a colour.
const cutting = s => s.pie === 1 && s.drops === 1, choosing = s => s.pie === 1 && s.drops === 2;
// Whose blob a move by the player on turn adds to.
export const dropsFor = s => cutting(s) ? 1 - s.turn : s.turn;

export function canPlay(s, i) {
  if (s.winner !== -1 || choosing(s)) return false;
  const c = s.cells[i], p = s.players[dropsFor(s)];
  if (!c || !p || s.players[s.turn].out || c.t === "rock") return false;
  return p.moved ? c.o === s.turn : c.o === -1;
}

// Knock out players who have played and own nothing; returns true once the game is decided.
export function settle(s) {
  const c = counts(s);
  s.players.forEach((p, k) => { if (!p.out && p.moved && c[k] === 0) p.out = true; });
  const alive = s.players.map((p, k) => k).filter(k => !s.players[k].out);
  if (alive.length <= 1) { s.winner = alive.length ? alive[0] : -2; return true; }
  return false;
}

// When players go out, an Auto board comes down to the size it would have for those left: a row and a
// column at a time, off whichever corner costs least (the golden square first, then dots). It never
// knocks anyone out: if every corner would, it waits and tries again after the next move.
// Cell numbers change with the size; `s.last` stays the move as it was played, and `s.mark` is where
// that square is now (-1 if it fell).
function refit(s, wave = () => {}) {
  if (!s.fit || s.winner !== -1) return;
  const target = autoSize(s.players.filter(p => !p.out).length);
  while (s.size > target) {
    const n = s.size, fallen = ([top, left]) => s.cells.map((_, i) => i).filter(i =>
      Math.floor(i / n) === (top ? 0 : n - 1) || i % n === (left ? 0 : n - 1));
    const options = [[0, 0], [0, 1], [1, 0], [1, 1]].map(corner => {
      const fall = fallen(corner), lost = new Set(fall), kept = s.cells.filter((_, i) => !lost.has(i));
      const room = kept.filter(c => c.o === -1 && c.t !== "rock").length, waiting = s.players.filter(p => !p.out && !p.moved).length;
      return { corner, fall, safe: room >= waiting && s.players.every((p, k) => p.out || !p.moved || kept.some(c => c.o === k)),
        cost: fall.reduce((sum, i) => sum + s.cells[i].n + (s.cells[i].t === "gold" ? 1e6 : 0), 0) };
    }).filter(o => o.safe).sort((a, b) => a.cost - b.cost);
    if (!options.length) return;
    const { corner: [top, left], fall } = options[0], lost = new Set(fall);
    const moved = i => i < 0 || lost.has(i) ? -1 : (Math.floor(i / n) - top) * (n - 1) + i % n - left;
    wave({ fall });
    s.cells = s.cells.filter((_, i) => !lost.has(i));
    s.size = n - 1;
    for (const p of s.players) p.first = moved(p.first);
    s.mark = moved(s.mark ?? s.last);
    wave({});
  }
}

// Pass the turn to the next player still in. An unmoved player with no empty square left is out.
export function advance(s) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const t = (s.turn + k) % n, p = s.players[t];
    if (p.out) continue;
    if (!p.moved && !s.cells.some(x => x.o === -1)) { p.out = true; if (settle(s)) return; continue; }
    s.turn = t;
    for (const m of modsOn(s)) if (m.turnStart) m.turnStart(s);
    return;
  }
}

// Returns {state, waves} where each wave is the board after one round of bursts, or null if illegal.
export function play(s0, i) {
  if (!canPlay(s0, i)) return null;
  const s = clone(s0), seat = s.turn, owner = dropsFor(s), p = s.players[owner], c = s.cells[i];
  if (!p.moved) { c.o = owner; c.n = s.popAt - 1; p.moved = true; p.first = i; p.firstAt = ++s.drops; } else c.n++;
  p.turns = (p.turns || 0) + 1;
  const waves = [{ cells: clone(s.cells), burst: [] }];
  for (let guard = 0; guard < 2000; guard++) {
    const full = [];
    s.cells.forEach((x, j) => { if (x.n >= s.popAt) full.push(j); });
    if (!full.length) break;
    // A burst throws `per` dots in each of 4 directions (dots aimed off the
    // board are lost) and keeps whatever is left over, so pop counts above 4
    // don't destroy dots.
    const per = Math.max(1, Math.floor(s.popAt / 4)), spent = Math.min(s.popAt, 4 * per);
    const hit = new Set();
    for (const j of full) {
      const x = s.cells[j];
      x.n -= spent;
      if (x.n === 0) x.o = -1;
      for (const k of links(s, j)) { land(s, k, seat, per); hit.add(k); }
    }
    // Bombs that were hit go off: one dot onto each cell around them, taking them over.
    const boom = [...hit].filter(k => s.cells[k].t === "bomb");
    for (const b of boom) {
      delete s.cells[b].t;
      for (const k of blast(s, b)) land(s, k, seat, 1);
    }
    waves.push({ cells: clone(s.cells), burst: full, boom });
    if (settle(s)) break;
  }
  if (s.winner === -1) for (const m of modsOn(s)) if (m.afterMove) m.afterMove(s, gone => waves.push({ cells: clone(s.cells), burst: [], gone }));
  settle(s);
  s.last = i;
  delete s.mark;
  refit(s, w => waves.push({ cells: clone(s.cells), size: s.size, mark: s.mark, burst: [], ...w }));
  s.seq++;
  if (s.winner === -1 && !cutting(s)) advance(s);   // after their first blob, the first player drops the other's
  return { state: s, waves };
}

// Diagonal neighbours (across the edges with Wraparound): a burst never reaches them directly.
export function diagonal(size, wrap, a, b) {
  if (a < 0 || b < 0) return false;
  let dr = Math.abs(Math.floor(a / size) - Math.floor(b / size)), dc = Math.abs(a % size - b % size);
  if (wrap) { dr = Math.min(dr, size - dr); dc = Math.min(dc, size - dc); }
  return dr === 1 && dc === 1;
}

// Opening rules against the second dropper's edge (a blob dropped diagonally to yours can't be hit,
// and bursts into you first). Each is an action besides tapping a square: `can(g)` says whether the
// player on turn may take it, `apply(s)` changes the (cloned) state; the board shows a button for it
// (`label`); `word` and `ask` name it in the status line and in review.
// The turn then passes on, unless the rule `stays`. ai.js and tools/cpp/chainpop.cpp keep their own
// copies of these as extra moves.
export const OPENERS = [
  // Two players, the pie rule: the first player drops both first blobs, one of each colour, so they
  // can't afford to make either much better. The other then picks a colour: swap to take the
  // first-dropped blob and move next, or keep theirs and let the first player move.
  { type: "swap", label: msg("Swap colours"), word: msg("swap"), ask: msg("swap colours"), stays: true,
    hint: msg("Two players: the first player drops both first blobs, one of each colour. The other player then picks: swap colours to take the first blob and move next, or keep their own and let the first player move."),
    can: choosing,
    apply(s) {
      for (const c of s.cells) if (c.o >= 0) c.o = 1 - c.o;
      const [a, b] = s.players;
      [a.first, b.first] = [b.first, a.first];
      [a.firstAt, b.firstAt] = [b.firstAt, a.firstAt];
      s.swapped = true;
      s.pie = 2;
    } },
  { type: "keep", label: msg("Keep colours"), word: msg("keep"), ask: msg("keep colours"),
    hint: msg("Two players: keep the blob the first player dropped for you; they move next."),
    can: choosing, apply(s) { s.pie = 2; } },
  // Three or more: someone dropped diagonally to your first blob after you; let them burst first.
  { type: "skip", label: msg("Skip: let them burst first"), word: msg("skip"), ask: msg("skip: let them burst first"),
    hint: msg("Three or more players: if someone drops their first blob diagonally to yours, you may skip your second turn."),
    can(g) {
      const me = g.players[g.turn];
      return g.players.length > 2 && me.moved && me.turns === 1 && !me.skipped
        && g.players.some((q, k) => k !== g.turn && !q.out && q.firstAt > me.firstAt && diagonal(g.size, g.mods && g.mods.wrap, q.first, me.first));
    },
    apply(s) { s.players[s.turn].skipped = true; } },
];
export const openersFor = g => g.winner === -1 ? OPENERS.filter(r => r.can(g)) : [];
export function opener(s0, type) {
  const r = OPENERS.find(x => x.type === type);
  if (!r || s0.winner !== -1 || !r.can(s0)) return null;
  const s = clone(s0);
  r.apply(s);
  s.last = -1;
  delete s.mark;
  s.seq++;
  if (!r.stays) advance(s);
  return s;
}

// Take a player out of a running game (left or was removed); their blobs are cleared.
export function removePlayer(s0, seat) {
  const s = clone(s0), p = s.players[seat];
  if (!p || p.out || s.winner !== -1) return s0;
  p.out = true;
  for (const x of s.cells) if (x.o === seat) { x.o = -1; x.n = 0; }
  s.seq++;
  s.last = -1;
  delete s.mark;
  if (!settle(s)) { refit(s); if (s.turn === seat) advance(s); }
  return s;
}

// How long each burst wave stays on screen. Long chains (low pop counts) speed up so a turn never
// animates for more than ~6 s. The host also uses the total to start the next player's clock after it.
export function waveDelays(waves, reduced = false) {
  const d = waves.map((w, k) => w.fall ? 450 : reduced ? 60 : !w.burst.length ? 140 : k < 10 ? 260 : k < 30 ? 120 : 50);
  const total = d.reduce((a, b) => a + b, 0), cap = 6000;
  return total > cap ? d.map(x => x * cap / total) : d;
}
