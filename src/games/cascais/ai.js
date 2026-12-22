// Cascanoite: the computer players' hook (see games/index.js). The search plays a fast copy of the
// rules: a landscape is a short list of cells {c, t, rot, w} (c packs q and r), and scoring lays it on
// a scratch grid so the cards and corridors walk small integer neighbour lists.
//
// The computer doesn't read the bag or the pile: it counts the tokens and tiles still unseen, and a
// refill of the market is a chance node over those (every kind of token, each as likely as its count;
// the tile is one unseen tile, as the value doesn't look at it). A turn is two moves, the pick and
// placing the tile, then the token; a position waiting for the token is valued by the mover's best
// home for it. The value is each player's points so far, plus what their next token should bring (the
// best of the market for the player about to pick, else the best of four drawn from the bag), plus an
// average for the turns after, measured against the best rival.
import { TILES, DECK_SIZE, HABITATS, HAB, ANIMALS, ANIMAL, PER_ANIMAL, SETS, newGame } from "./rules.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("cascais");

const NA = ANIMAL.length, NH = HAB.length, BEAR = 0, ELK = 1, SALMON = 2, HAWK = 3, FOX = 4;
const G = 64, O = 32, MAXN = 32;
const cellOf = (q, r) => (q + O) * G + (r + O);
const qr = c => [Math.floor(c / G) - O, c % G - O];
// Steps to the six neighbours, numbered as the rules' DIRS (0 NE, 1 E, 2 SE, 3 SW, 4 W, 5 NW).
const DQ = [1, 1, 0, -1, -1, 0], DR = [-1, 0, 1, 1, 0, -1], NB = DQ.map((q, d) => q * G + DR[d]);
// Per tile: its habitats, the animals it takes (a bit each), whether it's a keystone, and the habitat
// on each edge for each turn.
const THAB = TILES.map(t => t.h.map(h => HAB.indexOf(h)));
const TW = TILES.map(t => t.w.reduce((b, w) => b | 1 << ANIMAL.indexOf(w), 0));
const TKEY = TILES.map(t => t.key ? 1 : 0);
const EH = new Int8Array(TILES.length * 36);
TILES.forEach((t, i) => { for (let rot = 0; rot < 6; rot++) for (let e = 0; e < 6; e++) EH[(i * 6 + rot) * 6 + e] = THAB[i].length === 1 ? THAB[i][0] : THAB[i][(e - rot + 12) % 6 < 3 ? 0 : 1]; });
const TAKE = 0, TOKEN = 1e6, BACK = TOKEN + G * G, CULL = 2e6, WIPE = CULL;

// ---- Scoring on a scratch grid ------------------------------------------------------------------
// mount(board) lays a landscape out: GRID maps a cell to its index + 1, W holds each index's animal
// (trial tokens are written there and taken back), NBR its neighbours' indices (-1 for none).
const GRID = new Uint8Array(G * G), W = new Int8Array(MAXN), NBR = new Int8Array(MAXN * 6), MARK = new Uint8Array(MAXN), BIT = new Int8Array(MAXN);
let N = 0, CELLS = null, SPAN = 0;
function mount(board) {
  N = board.length; CELLS = board; SPAN = 1;
  for (let i = 0; i < N; i++) {
    GRID[board[i].c] = i + 1; W[i] = board[i].w;
    const [q, r] = qr(board[i].c);
    SPAN = Math.max(SPAN, Math.abs(q), Math.abs(r), Math.abs(q + r));
  }
  SPAN = SPAN * 2 + 2;
  for (let i = 0; i < N; i++) for (let d = 0; d < 6; d++) NBR[i * 6 + d] = GRID[board[i].c + NB[d]] - 1;
}
function unmount() { for (let i = 0; i < N; i++) GRID[CELLS[i].c] = 0; }
const pts = (table, n) => table[Math.min(n, table.length - 1)];
const touching = (i, a) => { let n = 0; for (let d = 0; d < 6; d++) { const y = NBR[i * 6 + d]; if (y >= 0 && W[y] === a) n++; } return n; };
function groups(a) {
  const out = [];
  MARK.fill(0, 0, N);
  for (let i = 0; i < N; i++) if (W[i] === a && !MARK[i]) {
    const grp = [i];
    MARK[i] = 1;
    for (let k = 0; k < grp.length; k++) for (let d = 0; d < 6; d++) {
      const y = NBR[grp[k] * 6 + d];
      if (y >= 0 && W[y] === a && !MARK[y]) { MARK[y] = 1; grp.push(y); }
    }
    out.push(grp);
  }
  return out;
}
// Elk shapes through cell c among the free elk (bits of `mask`): straight lines of up to four...
const free = (x, mask) => x >= 0 && W[x] === ELK && (mask >> BIT[x] & 1) === 1;
function lineShapes(c, mask) {
  const out = [[c]];
  for (let d = 0; d < 3; d++) {
    const back = [], fwd = [];
    for (let x = NBR[c * 6 + d + 3]; free(x, mask); x = NBR[x * 6 + d + 3]) back.push(x);
    for (let x = NBR[c * 6 + d]; free(x, mask); x = NBR[x * 6 + d]) fwd.push(x);
    const line = [...back.reverse(), c, ...fwd], a = back.length;
    for (let i = -a; i <= 0; i++) for (let j = Math.max(i + 1, 0); j <= fwd.length && j - i < 4; j++) line.length && out.push(line.slice(i + a, j + a + 1));
  }
  return out;
}
// ...or herds: a pair, a triangle or a diamond.
function herdShapes(c, mask) {
  const out = [[c]], n = [0, 1, 2, 3, 4, 5].map(d => NBR[c * 6 + d]);
  for (const x of n) if (free(x, mask)) out.push([c, x]);
  for (let d = 0; d < 6; d++) {
    const x = n[d], y = n[(d + 1) % 6];
    if (!free(x, mask) || !free(y, mask)) continue;
    out.push([c, x, y]);
    for (const [u, v, w] of [[c, x, y], [x, y, c], [y, c, x]]) for (let e = 0; e < 6; e++) {
      const z = NBR[u * 6 + e];
      if (z < 0 || z === w) continue;
      let common = false;
      for (let f = 0; f < 6; f++) if (NBR[v * 6 + f] === z) common = true;
      if (common) { if (free(z, mask)) out.push([c, x, y, z]); break; }
    }
  }
  return out;
}
const ELK_PTS = [0, 2, 5, 9, 13];
// The most points the elk can make split into shapes: each group, every shape its first elk left is in.
function partition(shapes) {
  let total = 0;
  for (const grp of groups(ELK)) {
    grp.forEach((x, k) => { BIT[x] = k; });
    const memo = new Map();
    const best = mask => {
      if (!mask) return 0;
      let v = memo.get(mask);
      if (v !== undefined) return v;
      v = 0;
      for (const s of shapes(grp[31 - Math.clz32(mask & -mask)], mask)) {
        let sm = 0;
        for (const x of s) sm |= 1 << BIT[x];
        v = Math.max(v, pts(ELK_PTS, s.length) + best(mask & ~sm));
      }
      memo.set(mask, v);
      return v;
    };
    total += best((1 << grp.length) - 1);
  }
  return total;
}
const runs = () => groups(SALMON).filter(grp => grp.every(x => touching(x, SALMON) <= 2));
const lone = () => { const out = []; for (let i = 0; i < N; i++) if (W[i] === HAWK && !touching(i, HAWK)) out.push(i); return out; };
function sees(i) {
  const [q, r] = qr(CELLS[i].c);
  for (let d = 0; d < 6; d++) for (let k = 2; k <= SPAN; k++) {
    const x = q + DQ[d] * k + O, y = r + DR[d] * k + O;
    if (x < 0 || y < 0 || x >= G || y >= G) break;
    const j = GRID[x * G + y] - 1;
    if (j >= 0 && W[j] === HAWK) return true;
  }
  return false;
}
function foxes(dinner) {
  let total = 0;
  for (let i = 0; i < N; i++) if (W[i] === FOX) {
    const n = [0, 0, 0, 0, 0];
    for (let d = 0; d < 6; d++) { const y = NBR[i * 6 + d]; if (y >= 0 && W[y] >= 0) n[W[y]]++; }
    if (dinner) total += pts([0, 3, 5, 7], n.filter((v, a) => a !== FOX && v >= 2).length);
    else total += n.filter(v => v).length;
  }
  return total;
}
// One entry a card, numbered animal * 2 + set, as the rules' CARDS.
const SCORE = [
  () => pts([0, 4, 11, 19, 27], groups(BEAR).filter(g => g.length === 2).length),
  () => 10 * groups(BEAR).filter(g => g.length === 3).length,
  () => partition(lineShapes),
  () => partition(herdShapes),
  () => runs().reduce((a, g) => a + pts([0, 2, 5, 8, 12, 16, 20, 25], g.length), 0),
  () => runs().reduce((a, g) => a + pts([0, 2, 4, 9, 11, 17], g.length), 0),
  () => pts([0, 2, 5, 8, 11, 14, 18, 22, 26], lone().length),
  () => pts([0, 0, 5, 9, 12, 16, 20, 24, 28], lone().filter(sees).length),
  () => foxes(false),
  () => foxes(true),
];
const edge = (i, d) => EH[(CELLS[i].t * 6 + CELLS[i].rot) * 6 + d];
function corridors() {
  const out = [0, 0, 0, 0, 0];
  for (let h = 0; h < NH; h++) {
    MARK.fill(0, 0, N);
    for (let i = 0; i < N; i++) if (!MARK[i] && THAB[CELLS[i].t].includes(h)) {
      const grp = [i];
      MARK[i] = 1;
      for (let k = 0; k < grp.length; k++) for (let d = 0; d < 6; d++) {
        const x = grp[k], y = NBR[x * 6 + d];
        if (y >= 0 && !MARK[y] && edge(x, d) === h && edge(y, (d + 3) % 6) === h) { MARK[y] = 1; grp.push(y); }
      }
      out[h] = Math.max(out[h], grp.length);
    }
  }
  return out;
}
// What a landscape scores (each card, each corridor) and what one more of each animal could add at
// its best home, chestnut included (m), with how many tiles still hold nothing. Kept by board.
const statsMemo = new Map();
function stats(board, cards) {
  const key = `${board.h1},${board.h2},${cards.join("")}`;
  let st = statsMemo.get(key);
  if (st) return st;
  mount(board);
  const card = cards.map(id => SCORE[id]()), m = [0, 0, 0, 0, 0];
  let empty = 0;
  for (let i = 0; i < N; i++) if (W[i] < 0) {
    empty++;
    const t = CELLS[i].t;
    for (let a = 0; a < NA; a++) if (TW[t] >> a & 1) {
      W[i] = a;
      let g = SCORE[cards[a]]() - card[a] + TKEY[t];
      if (a !== FOX) g += SCORE[cards[FOX]]() - card[FOX];
      W[i] = -1;
      if (g > m[a]) m[a] = g;
    }
  }
  st = { card, corr: corridors(), m, empty };
  unmount();
  if (statsMemo.size > 50000) statsMemo.clear();
  statsMemo.set(key, st);
  return st;
}
// Bonus for each habitat's largest corridor among the players, as the rules' bonuses().
function bonuses(sizes) {
  const n = sizes.length, out = sizes.map(() => 0);
  if (n === 1) { out[0] = sizes[0] >= 7 ? 2 : 0; return out; }
  const top = Math.max(...sizes);
  if (!top) return out;
  const first = sizes.map((s, i) => s === top ? i : -1).filter(i => i >= 0);
  if (n === 2) { for (const i of first) out[i] = first.length > 1 ? 1 : 2; return out; }
  for (const i of first) out[i] = [0, 3, 2][first.length] ?? 1;
  if (first.length === 1) {
    const rest = sizes.filter((_, i) => i !== first[0]), second = Math.max(...rest);
    if (second) sizes.forEach((s, i) => { if (s === second) out[i] = 1; });
  }
  return out;
}
const alive = p => { const out = []; for (let s = 0; s < p.n; s++) if (!p.out[s]) out.push(s); return out; };
// Everyone's points now: cards, corridors and their bonuses, chestnuts.
function totals(p, st = p.boards.map((b, s) => p.out[s] ? null : stats(b, p.cards))) {
  const live = alive(p), out = new Array(p.n).fill(0);
  for (const s of live) out[s] = st[s].card.reduce((a, v) => a + v, 0) + st[s].corr.reduce((a, v) => a + v, 0) + p.nature[s];
  for (let h = 0; h < NH; h++) {
    const b = bonuses(live.map(s => st[s].corr[h]));
    live.forEach((s, i) => { out[s] += b[i]; });
  }
  return out;
}

// ---- The position -------------------------------------------------------------------------------
const mix = v => { v = Math.imul(v ^ (v >>> 16), 0x45d9f3b); v = Math.imul(v ^ (v >>> 16), 0x45d9f3b); return v ^ (v >>> 16); };
const cellHash = x => mix(((x.c * 128 + x.t) * 8 + x.rot) * 8 + x.w + 1);
// A landscape with cell i replaced (or one added, i = length), its hash kept up to date.
function withCell(board, i, cell) {
  const b = board.slice();
  let h1 = board.h1, h2 = board.h2;
  if (i < board.length) { const v = cellHash(board[i]); h1 ^= v; h2 = (h2 - mix(v ^ 0x9e3779b9)) | 0; }
  const v = cellHash(cell);
  b[i] = cell; b.h1 = h1 ^ v; b.h2 = (h2 + mix(v ^ 0x9e3779b9)) | 0;
  return b;
}
function boardOf(cells) {
  let b = []; b.h1 = 0; b.h2 = 0;
  for (const cell of cells) b = withCell(b, b.length, cell);
  return b;
}
const copy = p => ({ ...p, boards: p.boards.slice(), nature: p.nature.slice(), turns: p.turns.slice(), mt: p.mt.slice(), mk: p.mk.slice(), bag: p.bag.slice() });

export function encode(g) {
  const n = g.players.length, boards = g.players.map(pl => boardOf(Object.entries(pl.board).map(([k, x]) => {
    const [q, r] = k.split(",").map(Number);
    return { c: cellOf(q, r), t: x.t, rot: x.rot, w: x.w ? ANIMAL.indexOf(x.w) : -1 };
  })));
  const tok = w => w ? ANIMAL.indexOf(w) : -1, mk = g.market.tokens.map(tok), hold = tok(g.hold);
  // The bag is whatever isn't on a landscape, in the market or in hand; the unseen tiles likewise.
  const bag = ANIMAL.map(() => PER_ANIMAL), seen = new Set(g.market.tiles.filter(t => t !== null));
  for (const b of boards) for (const x of b) { if (x.w >= 0) bag[x.w]--; seen.add(x.t); }
  for (const a of [...mk, hold]) if (a >= 0) bag[a]--;
  const p = {
    n, out: g.players.map(pl => !!pl.out), turn: g.turn, phase: g.phase === "token" ? 1 : 0, culled: g.culled ? 1 : 0, hold,
    boards, nature: g.players.map(pl => pl.nature), turns: g.players.map(pl => pl.turns), turnsEach: g.turnsEach,
    cards: ANIMAL.map((w, a) => a * 2 + SETS.indexOf(g.cards[w])), mt: g.market.tiles.map(t => t === null ? -1 : t), mk, bag, back: null,
    unseen: [...Array(DECK_SIZE).keys()].filter(t => !seen.has(t)), deckLeft: g.deck.length, pend: false, done: !!g.done, final: null,
  };
  if (p.done) p.final = totals(p);
  return p;
}
export const turn = p => p.done ? -1 : p.turn;

// The empty cells next to a landscape, and how many edges a tile turned `rot` at cell c matches.
function frontier(board) {
  const out = new Set(), taken = new Set(board.map(x => x.c));
  for (const x of board) for (let d = 0; d < 6; d++) if (!taken.has(x.c + NB[d])) out.add(x.c + NB[d]);
  return [...out];
}
function fit(board, t, c, rot) {
  let n = 0;
  for (const x of board) for (let d = 0; d < 6; d++) if (x.c === c + NB[d] && EH[(t * 6 + rot) * 6 + d] === EH[(x.t * 6 + x.rot) * 6 + (d + 3) % 6]) n++;
  return n;
}
// Where tile t can go: every empty cell next to the landscape, at the turns that match the most edges.
function placements(board, t) {
  const out = [];
  for (const c of frontier(board)) {
    if (THAB[t].length === 1) { out.push([c, 0]); continue; }
    const f = [0, 1, 2, 3, 4, 5].map(rot => fit(board, t, c, rot)), top = Math.max(...f);
    f.forEach((v, rot) => { if (v === top) out.push([c, rot]); });
  }
  return out;
}
const threeOf = p => { for (let a = 0; a < NA; a++) if (p.mk.filter(x => x === a).length === 3) return a; return -1; };
const homes = (board, a) => { const out = []; board.forEach((x, i) => { if (x.w < 0 && TW[x.t] >> a & 1) out.push(i); }); return out; };

export function moves(p) {
  if (p.done || p.pend) return [];
  const board = p.boards[p.turn];
  if (p.phase === 1) return [...homes(board, p.hold).map(i => TOKEN + board[i].c), BACK];
  const out = [];
  for (let i = 0; i < 4; i++) if (p.mt[i] >= 0) {
    const where = placements(board, p.mt[i]);
    for (let j = 0; j < 4; j++) if (p.mk[j] >= 0 && (i === j || p.nature[p.turn] > 0))
      for (const [c, rot] of where) out.push(TAKE + ((i * 4 + j) * 6 + rot) * G * G + c);
  }
  if (!p.culled && threeOf(p) >= 0) out.push(CULL);
  if (p.nature[p.turn] > 0) for (let mask = 1; mask < 16; mask++) if ([0, 1, 2, 3].every(i => !(mask >> i & 1) || p.mk[i] >= 0)) out.push(WIPE + mask);
  return out;
}
// Tokens leave the market for the bag; the swap draws new ones (a chance node). As the rules, the
// old ones go back before the draw only when the bag has too few.
function swapOut(q, slots) {
  const old = [0, 0, 0, 0, 0];
  for (const i of slots) { old[q.mk[i]]++; q.mk[i] = -1; }
  if (q.bag.reduce((a, v) => a + v, 0) < slots.length) old.forEach((v, a) => { q.bag[a] += v; });
  else q.back = old;
  q.pend = true;
}
function endTurn(q) {
  q.turns[q.turn]++;
  q.phase = 0; q.culled = 0;
  const live = alive(q);
  if (live.every(s => q.turns[s] >= q.turnsEach)) { q.done = true; q.final = totals(q); return; }
  q.pend = true;
  q.turn = live.find(s => s > q.turn) ?? live[0];
}
export function play(p, m) {
  const q = copy(p), s = p.turn;
  if (m >= WIPE + 1 && m < WIPE + 16) {
    q.nature[s]--;
    swapOut(q, [0, 1, 2, 3].filter(i => (m - WIPE) >> i & 1));
  } else if (m === CULL) {
    const a = threeOf(p);
    swapOut(q, [0, 1, 2, 3].filter(i => p.mk[i] === a));
    q.culled = 1;
  } else if (m >= TOKEN) {
    if (m === BACK) q.bag[p.hold]++;
    else {
      const board = p.boards[s], i = board.findIndex(x => x.c === m - TOKEN), x = board[i];
      q.boards[s] = withCell(board, i, { ...x, w: p.hold });
      q.nature[s] += TKEY[x.t];
    }
    q.hold = -1;
    endTurn(q);
  } else {
    const c = m % (G * G), k = Math.floor(m / (G * G)), rot = k % 6, j = Math.floor(k / 6) % 4, i = Math.floor(k / 24), t = p.mt[i];
    if (i !== j) q.nature[s]--;
    q.boards[s] = withCell(p.boards[s], p.boards[s].length, { c, t, rot: THAB[t].length === 1 ? 0 : rot, w: -1 });
    q.hold = p.mk[j]; q.mt[i] = -1; q.mk[j] = -1;
    q.phase = 1;
  }
  return q;
}

// A refill: the empty tile slots get one unseen tile each (picked by a generator seeded from the
// position, so the search is repeatable), the empty token slots every way the bag can fill them, one
// slot's draws exactly and several slots' by sampling. Four alike are swapped, as the rules do.
const seeded = seed => { let s = seed | 0 || 1; return n => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) % n; }; };
const SAMPLES = 6;
function draw(q, rnd) {
  const total = q.bag.reduce((a, v) => a + v, 0);
  if (!total) return -1;
  let k = rnd(total), a = 0;
  while (k >= q.bag[a]) k -= q.bag[a++];
  q.bag[a]--;
  return a;
}
function settle(q, rnd) {
  if (q.back) { q.back.forEach((v, a) => { q.bag[a] += v; }); q.back = null; }
  for (let tries = 0; tries < 20; tries++) {
    const a = q.mk[0];
    if (a < 0 || !q.mk.every(x => x === a) || !q.bag.some((v, b) => v && b !== a)) break;
    swapOut(q, [0, 1, 2, 3]);
    for (let i = 0; i < 4; i++) q.mk[i] = draw(q, rnd);
    if (q.back) { q.back.forEach((v, b) => { q.bag[b] += v; }); q.back = null; }
  }
  q.pend = false;
  return q;
}
export function chance(p) {
  if (!p.pend || p.done) return null;
  const rnd = seeded(hash(p)[0]), base = copy(p);
  for (let i = 0; i < 4; i++) if (base.mt[i] < 0 && base.deckLeft > 0 && base.unseen.length) {
    const k = rnd(base.unseen.length);
    base.mt[i] = base.unseen[k];
    base.unseen = base.unseen.filter((_, x) => x !== k);
    base.deckLeft--;
  }
  const slots = [0, 1, 2, 3].filter(i => base.mk[i] < 0), total = base.bag.reduce((a, v) => a + v, 0);
  if (!slots.length || !total) return [[1, settle(base, rnd)]];
  if (slots.length === 1) return base.bag.map((v, a) => [v / total, a]).filter(([pr]) => pr > 0).map(([pr, a]) => {
    const q = copy(base);
    q.mk[slots[0]] = a; q.bag[a]--;
    return [pr, settle(q, rnd)];
  });
  return Array.from({ length: SAMPLES }, () => {
    const q = copy(base);
    for (const i of slots) q.mk[i] = draw(q, rnd);
    return [1 / SAMPLES, settle(q, rnd)];
  });
}
// Most points wins; a tie goes to the most chestnuts. Alone, the result grades the score.
const SOLO_MID = 75, SOLO_SPREAD = 30;
export function result(p, seat) {
  if (!p.done) return null;
  if (p.out[seat]) return -1;
  const live = alive(p), rank = s => p.final[s] * 1000 + p.nature[s];
  if (live.length === 1) return 0.95 * Math.tanh((p.final[seat] - SOLO_MID) / SOLO_SPREAD);
  const top = Math.max(...live.map(rank)), firsts = live.filter(s => rank(s) === top);
  return !firsts.includes(seat) ? -1 : firsts.length > 1 ? 0 : 1;
}
export function hash(p) {
  let a = mix(p.turn * 64 + p.phase * 32 + p.culled * 16 + (p.hold + 1) * 2 + (p.pend ? 1 : 0)), b = mix(a ^ 0x3c6ef372);
  for (let s = 0; s < p.n; s++) {
    a = Math.imul(a ^ p.boards[s].h1, 16777619) ^ mix(p.nature[s] * 64 + p.turns[s]);
    b = Math.imul(b ^ p.boards[s].h2, 0x5bd1e995) ^ (p.nature[s] * 977 + p.turns[s]);
  }
  for (let i = 0; i < 4; i++) { a = Math.imul(a ^ (p.mt[i] * 8 + p.mk[i] + 9), 16777619); b = Math.imul(b ^ (p.mk[i] * 131 + p.mt[i] + 7), 0x5bd1e995); }
  return [a >>> 0, (b ^ (b >>> 15)) >>> 0];
}

// ---- Judging a position -------------------------------------------------------------------------
// The best of four tokens drawn from the bag: kinds sorted by what they'd add, each the best one
// drawn as often as the odds say.
function bestOfFour(m, bag) {
  const total = bag.reduce((a, v) => a + v, 0);
  if (!total) return 0;
  let v = 0, cum = 0;
  for (const a of [0, 1, 2, 3, 4].sort((x, y) => m[y] - m[x])) {
    const before = cum;
    cum += bag[a] / total;
    v += m[a] * ((1 - before) ** 4 - (1 - cum) ** 4);
  }
  return v;
}
// The best token the market offers the player about to pick (a chestnut opens any token, for a point).
function bestPair(p, m, s) {
  let v = 0;
  for (let i = 0; i < 4; i++) if (p.mk[i] >= 0) {
    if (p.mt[i] >= 0) v = Math.max(v, m[p.mk[i]]);
    if (p.nature[s] > 0) v = Math.max(v, m[p.mk[i]] - 1);
  }
  return v;
}
const PER_TURN = 3.5;
// Each player's points now, plus their next token and an average for each turn after.
function estimates(p) {
  const st = p.boards.map((b, s) => p.out[s] ? null : stats(b, p.cards)), est = totals(p, st);
  if (p.done) return est;
  for (const s of alive(p)) {
    const T = p.turnsEach - p.turns[s] - (s === p.turn && p.phase === 1 ? 1 : 0);
    if (T <= 0) continue;
    const next = s === p.turn && p.phase === 0 && !p.pend ? bestPair(p, st[s].m, s) : bestOfFour(st[s].m, p.bag);
    est[s] += next + PER_TURN * (T - 1) + 0.3 * Math.min(st[s].empty, 2);
  }
  return est;
}
const tanh = Math.tanh, MARGIN = 40;
function judge(p, est, me) {
  const live = alive(p);
  if (live.length === 1) return 0.95 * tanh((est[me] - SOLO_MID) / SOLO_SPREAD);
  let rival = -Infinity;
  for (const s of live) if (s !== me) rival = Math.max(rival, est[s]);
  const d = est[me] - rival, T = p.turnsEach - p.turns[me];
  return 0.6 * tanh(d / (1.5 * Math.sqrt(T + 2) + 2)) + 0.35 * tanh(d / MARGIN);
}
// A position waiting for the token is worth the mover's best home for it.
export function evaluate(p, me) {
  if (p.phase === 1 && !p.done) {
    let best = null, bestV = -Infinity;
    for (const m of moves(p)) { const q = play(p, m), v = judge(q, estimates(q), p.turn); if (v > bestV) { bestV = v; best = q; } }
    return evaluate(best, me);
  }
  return judge(p, p.done ? p.final : estimates(p), me);
}

// Promising first: tiles that match more edges and tokens with a home, own pairs before chestnut ones.
export function order(p, list) {
  if (p.phase === 1) return list;
  const board = p.boards[p.turn], hasHome = [0, 1, 2, 3, 4].map(a => homes(board, a).length > 0);
  const guess = m => {
    if (m >= CULL) return -5;
    const c = m % (G * G), k = Math.floor(m / (G * G)), rot = k % 6, j = Math.floor(k / 6) % 4, i = Math.floor(k / 24), t = p.mt[i], a = p.mk[j];
    return fit(board, t, c, rot) + (hasHome[a] || TW[t] >> a & 1 ? 2 : 0) - (i !== j ? 2 : 0);
  };
  return list.map(m => [guess(m), m]).sort((u, v) => v[0] - u[0]).map(e => e[1]);
}

export const FEATURES = "cascais-v1";
export const FEATURE_NAMES = ["me.estimate", "rival.estimate", "me.score", "rival.score", "me.turnsLeft", "me.chestnuts", "rival.chestnuts", "players", "meToMove"];
export function features(p, me) {
  const est = estimates(p), now = p.done ? p.final : totals(p);
  let r = -1;
  for (const s of alive(p)) if (s !== me && (r < 0 || est[s] > est[r])) r = s;
  if (r < 0) r = me;
  return Float32Array.from([est[me] / 100, est[r] / 100, now[me] / 100, now[r] / 100, (p.turnsEach - p.turns[me]) / 20,
    p.nature[me] / 10, p.nature[r] / 10, p.n / 4, p.turn === me ? 1 : 0]);
}

const habName = t => THAB[t].map(h => tr(HABITATS[HAB[h]].name).toLowerCase()).join("-");
const animal = a => ANIMALS[ANIMAL[a]];
export const ai = {
  encode, moves, play, chance, turn, result, hash, evaluate, order, features, FEATURES, FEATURE_NAMES,
  // A point or two moves the value little, so the levels' random pick is narrowed to match.
  temperature: 0.1,
  action(m, p) {
    if (m === CULL) return { type: "cull" };
    if (m > WIPE) return { type: "wipe", slots: [0, 1, 2, 3].filter(i => (m - WIPE) >> i & 1) };
    if (m === BACK) return { type: "token", at: null };
    if (m >= TOKEN) return { type: "token", at: qr(m - TOKEN).join(",") };
    const c = m % (G * G), k = Math.floor(m / (G * G)), [q, r] = qr(c);
    return { type: "take", tile: Math.floor(k / 24), token: Math.floor(k / 6) % 4, q, r, rot: k % 6 };
  },
  moveOf(a, p) {
    if (!a) return null;
    if (a.type === "cull") return CULL;
    if (a.type === "wipe" && Array.isArray(a.slots)) return WIPE + a.slots.reduce((b, i) => b | 1 << i, 0);
    if (a.type === "token") {
      if (a.at === null) return BACK;
      const [q, r] = String(a.at).split(",").map(Number);
      return TOKEN + cellOf(q, r);
    }
    if (a.type === "take" && [a.tile, a.token, a.q, a.r, a.rot].every(Number.isInteger) && p.mt[a.tile] >= 0) {
      const rot = THAB[p.mt[a.tile]].length === 1 ? 0 : a.rot;
      return TAKE + ((a.tile * 4 + a.token) * 6 + rot) * G * G + cellOf(a.q, a.r);
    }
    return null;
  },
  describe(m, p) {
    if (m === CULL) return tx("swap the three {animal}", { animal: animal(threeOf(p)).several });
    if (m > WIPE) { const n = [0, 1, 2, 3].filter(i => (m - WIPE) >> i & 1).length; return tx("a chestnut to swap {n} {n|token|tokens}", { n }); }
    if (m === BACK) return tx("put {animal} back", { animal: animal(p.hold).the });
    if (m >= TOKEN) return tx("{animal} on {at}", { animal: tr(animal(p.hold).name).toLowerCase(), at: qr(m - TOKEN).join(",") });
    const c = m % (G * G), k = Math.floor(m / (G * G)), rot = k % 6, i = Math.floor(k / 24), j = Math.floor(k / 6) % 4, t = p.mt[i];
    const v = { land: habName(t), at: qr(c).join(","), deg: rot * 60, animal: animal(p.mk[j]).the };
    return (rot && THAB[t].length > 1 ? tx("{land} tile at {at}, turned {deg}° with {animal}", v) : tx("{land} tile at {at} with {animal}", v)) + (i !== j ? " " + tx("(a chestnut)") : "");
  },
  nets: [],
  training: {
    newGame(rand, players) {
      const n = players ? players.length : 1 + Math.floor(rand() * 4);
      const ps = players || Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
      return newGame(ps, { cards: Math.floor(rand() * 3), turns: rand() < 0.5 ? 12 : 20 }, k => Math.floor(rand() * k));
    },
  },
  // Scoring a landscape the fast way, for the tests to hold against the rules.
  scoreBoard(g, seat) {
    const p = encode(g);
    return { cards: stats(p.boards[seat], p.cards).card, corridors: stats(p.boards[seat], p.cards).corr, totals: totals(p) };
  },
};
