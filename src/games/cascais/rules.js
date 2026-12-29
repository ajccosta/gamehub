// Cascanoite: each player grows their own landscape of hex habitat tiles and fills it with wildlife.
// Pure functions over plain JSON state.
//
// Hexes are pointy-topped, in axial coordinates (q, r). Edges and directions are numbered clockwise
// from the north-east: 0 NE, 1 E, 2 SE, 3 SW, 4 W, 5 NW. A two-habitat tile shows its first habitat on
// edges 0–2 and its second on 3–5 before it's turned; turned t sixths clockwise, edge e shows what
// edge e − t showed.

import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("cascais");

// ---- Habitats, wildlife and tiles ---------------------------------------------------------------
// The wildlife each habitat's tiles can hold. The tile set below is built from this.
export const HABITATS = {
  mountain: { name: msg("Mountain"), color: "#8d8f99", likes: ["bear", "elk", "hawk"] },
  forest:   { name: msg("Forest"),   color: "#2f7a43", likes: ["bear", "elk", "fox"] },
  prairie:  { name: msg("Prairie"),  color: "#d2bf4c", likes: ["elk", "fox", "hawk"] },
  wetland:  { name: msg("Wetland"),  color: "#5fae96", likes: ["salmon", "fox", "hawk"] },
  river:    { name: msg("River"),    color: "#3f86d4", likes: ["salmon", "hawk", "bear"] },
};
export const HAB = Object.keys(HABITATS);
// The name, and the forms it takes in a sentence.
export const ANIMALS = {
  bear:   { name: msg("Bear"),   icon: "🐻", the: msg("the bear"), one: msg("a bear"), several: msg("bear##several") },
  elk:    { name: msg("Elk"),    icon: "🦌", the: msg("the elk"), one: msg("an elk"), several: msg("elk##several") },
  salmon: { name: msg("Salmon"), icon: "🐟", the: msg("the salmon"), one: msg("a salmon"), several: msg("salmon##several") },
  hawk:   { name: msg("Hawk"),   icon: "🦅", the: msg("the hawk"), one: msg("a hawk"), several: msg("hawk##several") },
  fox:    { name: msg("Fox"),    icon: "🦊", the: msg("the fox"), one: msg("a fox"), several: msg("fox##several") },
};
export const ANIMAL = Object.keys(ANIMALS);
export const PER_ANIMAL = 20; // tokens of each animal in the bag

// Keystone tiles: one habitat, one animal, and a chestnut for whoever puts that animal on one. Five a
// habitat, cycling through what it likes. Two-habitat tiles: six for each pair, holding two or three
// of the animals either habitat likes.
function buildTiles() {
  const tiles = [];
  for (const h of HAB) for (let i = 0; i < 5; i++) tiles.push({ h: [h], w: [HABITATS[h].likes[i % 3]], key: true });
  HAB.forEach((a, i) => HAB.slice(i + 1).forEach((b, j) => {
    const pool = [...new Set([...HABITATS[a].likes, ...HABITATS[b].likes])];
    for (let k = 0; k < 6; k++) {
      const n = k % 2 ? 3 : 2, at = (k * 2 + i + j) % pool.length;
      tiles.push({ h: [a, b], w: Array.from({ length: n }, (_, m) => pool[(at + m * 2) % pool.length]).filter((x, m, l) => l.indexOf(x) === m), key: false });
    }
  }));
  return tiles;
}
// Starter habitats: a keystone on top and two two-habitat tiles under it, one set a player.
// [habitat(s), wildlife, turn] for the top, bottom-left and bottom-right tiles.
const STARTERS = [
  [["mountain", "hawk", 0], ["forest wetland", "fox salmon", 4], ["prairie river", "elk hawk", 5]],
  [["forest", "elk", 0], ["river prairie", "salmon fox", 4], ["mountain wetland", "bear hawk", 5]],
  [["prairie", "fox", 0], ["wetland mountain", "hawk bear", 4], ["forest river", "elk salmon", 5]],
  [["wetland", "salmon", 0], ["mountain forest", "bear elk", 4], ["river prairie", "hawk fox", 5]],
  [["river", "salmon", 0], ["prairie forest", "elk fox", 4], ["wetland mountain", "hawk bear", 5]],
];
export const TILES = buildTiles();
export const DECK_SIZE = TILES.length; // 85
for (const set of STARTERS) for (const [h, w] of set) TILES.push({ h: h.split(" "), w: w.split(" "), key: h.split(" ").length === 1, starter: true });
const STARTER_AT = [[0, 0], [-1, 1], [0, 1]];

// ---- Scoring cards ------------------------------------------------------------------------------
// One entry a card. score(z) gets the board's wildlife (see scoreCard) and returns points.
const pts = (table, n) => table[Math.min(n, table.length - 1)];
export const CARDS = [
  { animal: "bear", set: "A", name: msg("Bear pairs"), text: msg("Pairs of bears (exactly two together): 1 pair 4, 2 pairs 11, 3 pairs 19, 4 pairs 27."),
    score: z => pts([0, 4, 11, 19, 27], z.groups().filter(c => c.length === 2).length) },
  { animal: "bear", set: "B", name: msg("Bear trios"), text: msg("Each group of exactly three bears scores 10."),
    score: z => 10 * z.groups().filter(c => c.length === 3).length },
  { animal: "elk", set: "A", name: msg("Elk lines"), text: msg("Straight lines of elk: 1 elk 2, 2 in a line 5, 3 in a line 9, 4 in a line 13. Each elk counts in one line."),
    score: z => z.partition(lines, s => pts([0, 2, 5, 9, 13], s.length)) },
  { animal: "elk", set: "B", name: msg("Elk herds"), text: msg("Herds of elk in these shapes: 1 elk 2, 2 side by side 5, a triangle of 3 9, a diamond of 4 13. Each elk counts in one herd."),
    score: z => z.partition(herds, s => pts([0, 2, 5, 9, 13], s.length)) },
  { animal: "salmon", set: "A", name: msg("Salmon runs"), text: msg("A run is a chain of salmon where none touches more than two others: 1 scores 2, 2 5, 3 8, 4 12, 5 16, 6 20, 7+ 25."),
    score: z => z.runs().reduce((a, c) => a + pts([0, 2, 5, 8, 12, 16, 20, 25], c.length), 0) },
  { animal: "salmon", set: "B", name: msg("Short runs"), text: msg("Runs of salmon (none touching more than two others): 1 scores 2, 2 4, 3 9, 4 11, 5+ 17."),
    score: z => z.runs().reduce((a, c) => a + pts([0, 2, 4, 9, 11, 17], c.length), 0) },
  { animal: "hawk", set: "A", name: msg("Lone hawks"), text: msg("Hawks touching no other hawk: 1 scores 2, 2 5, 3 8, 4 11, 5 14, 6 18, 7 22, 8+ 26."),
    score: z => pts([0, 2, 5, 8, 11, 14, 18, 22, 26], z.lone().length) },
  { animal: "hawk", set: "B", name: msg("Hawks in sight"), text: msg("Lone hawks that see another hawk along a straight line: 2 score 5, 3 9, 4 12, 5 16, 6 20, 7 24, 8+ 28."),
    score: z => pts([0, 0, 5, 9, 12, 16, 20, 24, 28], z.lone().filter(c => z.sees(c)).length) },
  { animal: "fox", set: "A", name: msg("Curious foxes"), text: msg("Each fox scores 1 for every different animal next to it, foxes included."),
    score: z => z.at.reduce((a, c) => a + new Set(z.around(c)).size, 0) },
  { animal: "fox", set: "B", name: msg("Fox dinners"), text: msg("Each fox scores for the animals (not foxes) it has two or more of next to it: 1 kind 3, 2 kinds 5, 3 kinds 7."),
    score: z => z.at.reduce((a, c) => {
      const n = {}; for (const w of z.around(c)) if (w !== "fox") n[w] = (n[w] || 0) + 1;
      return a + pts([0, 3, 5, 7], Object.values(n).filter(v => v >= 2).length);
    }, 0) },
];
export const SETS = ["A", "B"];
export const cardFor = (animal, set) => CARDS.find(c => c.animal === animal && c.set === set);

export const SETTINGS = [
  { key: "cards", label: "Scoring cards", def: 0, options: () => [[0, tx("A cards")], [1, tx("B cards")], [2, tx("Mixed (random)")]],
    summary: v => v === 1 ? tx("B cards") : v === 2 ? tx("mixed cards") : "" },
  { key: "turns", label: "Length", def: 20, options: () => [[20, tx("20 turns")], [12, tx("Quick (12 turns)")]],
    summary: v => v === 12 ? tx("quick game (12 turns)") : "" },
];

// ---- Small helpers ------------------------------------------------------------------------------
export const clone = o => JSON.parse(JSON.stringify(o));
export const defaultRng = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = rng(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
export const key = (q, r) => `${q},${r}`;
export const unkey = k => k.split(",").map(Number);
export const DIRS = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
const step = (k, d, n = 1) => { const [q, r] = unkey(k); return key(q + DIRS[d][0] * n, r + DIRS[d][1] * n); };
export const near = k => DIRS.map((_, d) => step(k, d));
const alive = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);
const nextSeat = (g, s) => { const live = alive(g); return live.find(i => i > s) ?? live[0]; };
// The habitat a placed cell shows on edge e.
export const edgeHab = (cell, e) => { const h = TILES[cell.t].h; return h.length === 1 ? h[0] : h[(e - cell.rot + 12) % 6 < 3 ? 0 : 1]; };

// ---- A new game ---------------------------------------------------------------------------------
export function newGame(players, settings = {}, rng = defaultRng) {
  const n = players.length, turns = settings.turns === 12 ? 12 : 20, mode = [0, 1, 2].includes(settings.cards) ? settings.cards : 0;
  const deck = shuffle([...Array(DECK_SIZE).keys()], rng).slice(0, Math.min(DECK_SIZE, turns * n + 3));
  const bag = shuffle(ANIMAL.flatMap(w => Array(PER_ANIMAL).fill(w)), rng);
  const starters = shuffle([0, 1, 2, 3, 4], rng);
  const g = {
    players: players.map((p, i) => ({
      name: p.name, color: p.color, nature: 0, turns: 0, out: false,
      board: Object.fromEntries(STARTERS[0].map((_, j) => [key(...STARTER_AT[j]), { t: DECK_SIZE + starters[i % 5] * 3 + j, rot: STARTERS[starters[i % 5]][j][2], w: null }])),
    })),
    cards: Object.fromEntries(ANIMAL.map(w => [w, SETS[mode === 2 ? rng(2) : mode]])),
    turnsEach: turns, deck, bag,
    market: { tiles: [null, null, null, null], tokens: [null, null, null, null] },
    turn: rng(n), phase: "pick", culled: false, hold: null, placed: null,
    log: [], winners: [], done: false,
  };
  refill(g, rng);
  return g;
}

// ---- The market ---------------------------------------------------------------------------------
const drawToken = (g, rng) => g.bag.length ? g.bag.splice(rng(g.bag.length), 1)[0] : null;
// Swap the tokens in these slots for new ones from the bag; the old ones go back after.
function swap(g, slots, rng) {
  const old = slots.map(i => g.market.tokens[i]).filter(Boolean), short = g.bag.length < slots.length;
  if (short) g.bag.push(...old);
  for (const i of slots) g.market.tokens[i] = drawToken(g, rng);
  if (!short) g.bag.push(...old);
}
// The animal three of the four tokens are, if exactly three match.
export function threeOf(g) {
  const t = g.market.tokens;
  return ANIMAL.find(w => t.filter(x => x === w).length === 3) || null;
}
// Four of a kind is wiped for free, as often as it takes (unless the bag can't break it up).
function overpopulated(g, rng) {
  for (let tries = 0; tries < 20; tries++) {
    const t = g.market.tokens;
    if (!t[0] || !t.every(x => x === t[0]) || !g.bag.some(x => x !== t[0])) return;
    g.log.push(msg("Four {animal} in the market: wiped", { animal: ANIMALS[t[0]].several }));
    swap(g, [0, 1, 2, 3], rng);
  }
}
function refill(g, rng) {
  for (let i = 0; i < 4; i++) {
    if (g.market.tiles[i] === null && g.deck.length) g.market.tiles[i] = g.deck.pop();
    if (g.market.tokens[i] === null) g.market.tokens[i] = drawToken(g, rng);
  }
  overpopulated(g, rng);
}

// ---- Placing ------------------------------------------------------------------------------------
// The empty hexes next to a player's tiles.
export function spots(board) {
  const out = new Set();
  for (const k of Object.keys(board)) for (const n of near(k)) if (!board[n]) out.add(n);
  return [...out];
}
// The tiles on a board where this animal can go.
export const homes = (board, w) => Object.keys(board).filter(k => !board[k].w && TILES[board[k].t].w.includes(w));

// ---- Moves --------------------------------------------------------------------------------------
// In the "pick" phase: {type: "cull"} (three tokens alike: swap them, once a turn),
// {type: "wipe", slots: [i]} (spend a chestnut to swap any tokens), or
// {type: "take", tile: i, token: j, q, r, rot}: take a tile and a token and place the tile. Different
// slots cost a chestnut. Then in the "token" phase: {type: "token", at: "q,r" | null} (null: put it back).
// `rng` makes the draws from the bag, as in newGame.
export function act(g, seat, a, now, rng = defaultRng) {
  if (!a || g.done || seat !== g.turn) return null;
  const p = g.players[seat];
  if (g.phase === "pick") {
    if (a.type === "cull") {
      const w = threeOf(g);
      if (!w || g.culled) return null;
      const n = clone(g);
      swap(n, [0, 1, 2, 3].filter(i => n.market.tokens[i] === w), rng);
      n.culled = true;
      n.log.push(msg("{name} swapped three {animal}", { name: p.name, animal: ANIMALS[w].several }));
      overpopulated(n, rng);
      return n;
    }
    if (a.type === "wipe") {
      const s = a.slots;
      if (!p.nature || !Array.isArray(s) || !s.length || new Set(s).size !== s.length || !s.every(i => [0, 1, 2, 3].includes(i) && g.market.tokens[i])) return null;
      const n = clone(g);
      n.players[seat].nature--;
      swap(n, s, rng);
      n.log.push(msg("{name} spent a chestnut to swap {n} {n|token|tokens}", { name: p.name, n: s.length }));
      overpopulated(n, rng);
      return n;
    }
    if (a.type === "take") {
      const { tile, token, q, r, rot } = a;
      if (![tile, token, q, r, rot].every(Number.isInteger) || rot < 0 || rot > 5 || tile < 0 || tile > 3 || token < 0 || token > 3) return null;
      if (g.market.tiles[tile] === null || g.market.tokens[token] === null) return null;
      if (tile !== token && !p.nature) return null;
      const at = key(q, r);
      if (!spots(p.board).includes(at)) return null;
      const n = clone(g), me = n.players[seat];
      if (tile !== token) me.nature--;
      me.board[at] = { t: n.market.tiles[tile], rot: TILES[n.market.tiles[tile]].h.length === 1 ? 0 : rot, w: null };
      n.hold = n.market.tokens[token];
      n.market.tiles[tile] = null;
      n.market.tokens[token] = null;
      n.placed = at;
      n.phase = "token";
      return n;
    }
    return null;
  }
  if (g.phase === "token" && a.type === "token") {
    if (a.at !== null && !homes(p.board, g.hold).includes(a.at)) return null;
    const n = clone(g), me = n.players[seat];
    if (a.at === null) { n.bag.push(n.hold); n.log.push(msg("{name} put back {animal}", { name: me.name, animal: ANIMALS[n.hold].one })); }
    else {
      me.board[a.at].w = n.hold;
      if (TILES[me.board[a.at].t].key) { me.nature++; n.log.push(msg("{name} placed {animal} on a keystone: +1 🌰", { name: me.name, animal: ANIMALS[n.hold].one })); }
    }
    n.hold = null;
    endTurn(n, rng);
    return n;
  }
  return null;
}

function endTurn(g, rng) {
  g.players[g.turn].turns++;
  g.phase = "pick";
  g.culled = false;
  if (alive(g).every(s => g.players[s].turns >= g.turnsEach)) return finish(g);
  refill(g, rng);
  g.turn = nextSeat(g, g.turn);
}

// ---- Scoring ------------------------------------------------------------------------------------
// Connected groups of the given hexes.
function groupsOf(cells) {
  const left = new Set(cells), out = [];
  for (const c of cells) {
    if (!left.has(c)) continue;
    const grp = [], stack = [c];
    left.delete(c);
    while (stack.length) {
      const x = stack.pop();
      grp.push(x);
      for (const y of near(x)) if (left.has(y)) { left.delete(y); stack.push(y); }
    }
    out.push(grp);
  }
  return out;
}
// Shapes an elk can be part of, among the free elk: straight lines of up to 4 through it...
function lines(c, free) {
  const out = [[c]];
  for (let d = 0; d < 3; d++) {
    let a = 0, b = 0;
    while (free.has(step(c, d + 3, a + 1))) a++;
    while (free.has(step(c, d, b + 1))) b++;
    for (let i = -a; i <= 0; i++) for (let j = Math.max(i + 1, 0); j <= b && j - i < 4; j++)
      if (j > i) out.push(Array.from({ length: j - i + 1 }, (_, m) => step(c, d, i + m)));
  }
  return out;
}
// ...or herds: a pair, a triangle or a diamond (two triangles sharing a side).
function herds(c, free) {
  const n = near(c), out = [[c]];
  n.forEach(x => { if (free.has(x)) out.push([c, x]); });
  n.forEach((x, d) => {
    const y = n[(d + 1) % 6];
    if (!free.has(x) || !free.has(y)) return;
    const tri = [c, x, y];
    out.push(tri);
    for (const [u, v, w] of [[c, x, y], [x, y, c], [y, c, x]]) {
      const z = near(u).find(o => o !== w && near(v).includes(o));
      if (free.has(z)) out.push([...tri, z]);
    }
  });
  return out;
}
// Splits the cells into shapes for the most points: each group, tries every shape the first cell left
// could be in. Groups of elk are small, and remembering what's left keeps it quick.
function partition(cells, shapes, value) {
  let total = 0;
  for (const grp of groupsOf(cells)) {
    const memo = new Map();
    const best = left => {
      if (!left.length) return 0;
      const id = left.join("|");
      if (memo.has(id)) return memo.get(id);
      const free = new Set(left);
      let top = 0;
      for (const s of shapes(left[0], free)) top = Math.max(top, value(s) + best(left.filter(x => !s.includes(x))));
      memo.set(id, top);
      return top;
    };
    total += best(grp.sort());
  }
  return total;
}
// What a card scores on a board.
export function scoreCard(board, card) {
  const wild = {};
  for (const [k, c] of Object.entries(board)) if (c.w) wild[k] = c.w;
  const at = Object.keys(wild).filter(k => wild[k] === card.animal), mine = new Set(at);
  const touching = c => near(c).filter(x => mine.has(x)).length;
  const keys = Object.keys(board).map(unkey), span = Math.max(1, ...keys.map(([q, r]) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)))) * 2 + 2;
  const z = {
    at,
    around: c => near(c).map(x => wild[x]).filter(Boolean),
    groups: () => groupsOf(at),
    runs: () => groupsOf(at).filter(grp => grp.every(c => touching(c) <= 2)),
    lone: () => at.filter(c => !touching(c)),
    sees: c => DIRS.some((_, d) => { for (let i = 2; i <= span; i++) if (mine.has(step(c, d, i))) return true; return false; }),
    partition: (shapes, value) => partition(at, shapes, value),
  };
  return card.score(z);
}
// The largest corridor of each habitat: tiles joined where both touching edges show it.
export function corridors(board) {
  const out = {};
  for (const h of HAB) {
    const cells = Object.keys(board).filter(k => TILES[board[k].t].h.includes(h)), left = new Set(cells);
    let top = 0;
    for (const c of cells) {
      if (!left.has(c)) continue;
      let size = 0;
      const stack = [c];
      left.delete(c);
      while (stack.length) {
        const x = stack.pop();
        size++;
        near(x).forEach((y, d) => {
          if (left.has(y) && edgeHab(board[x], d) === h && edgeHab(board[y], (d + 3) % 6) === h) { left.delete(y); stack.push(y); }
        });
      }
      top = Math.max(top, size);
    }
    out[h] = top;
  }
  return out;
}
// Bonus for the largest corridor of each habitat. Alone: 2 for one of 7 or more. Two players: 2 for
// the largest, 1 each on a tie. Three or four: 3 for the largest and 1 for the next; two tied for the
// largest get 2 each, three or more 1 each, and then there's no second.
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
// Everyone's score: points from each card, each habitat's largest corridor and its bonus, chestnuts.
export function scores(g) {
  const live = alive(g);
  const all = g.players.map(p => {
    const animals = Object.fromEntries(ANIMAL.map(w => [w, scoreCard(p.board, cardFor(w, g.cards[w]))]));
    return { animals, habitats: corridors(p.board), bonus: Object.fromEntries(HAB.map(h => [h, 0])), nature: p.nature, total: 0 };
  });
  for (const h of HAB) {
    const b = bonuses(live.map(s => all[s].habitats[h]));
    live.forEach((s, i) => { all[s].bonus[h] = b[i]; });
  }
  for (const s of all) s.total = ANIMAL.reduce((a, w) => a + s.animals[w], 0) + HAB.reduce((a, h) => a + s.habitats[h] + s.bonus[h], 0) + s.nature;
  return all;
}

function finish(g) {
  g.done = true;
  g.phase = "done";
  const sc = scores(g), live = alive(g);
  g.final = sc.map(s => s.total);
  // Most points wins; a tie goes to the most chestnuts left.
  const best = (a, b) => sc[b].total - sc[a].total || g.players[b].nature - g.players[a].nature;
  const top = live.slice().sort(best)[0];
  g.winners = live.filter(s => best(s, top) === 0);
}

export function removePlayer(g, seat) {
  if (!g.players[seat] || g.players[seat].out || g.done) return g;
  const n = clone(g);
  n.players[seat].out = true;
  n.log.push(msg("{name} left", { name: n.players[seat].name }));
  const live = alive(n);
  if (live.length === 1 && g.players.length > 1) { n.done = true; n.phase = "done"; n.winners = live; n.final = scores(n).map(s => s.total); return n; }
  if (!live.length) { n.done = true; n.phase = "done"; n.winners = []; return n; }
  if (n.turn === seat) {
    if (n.hold) { n.bag.push(n.hold); n.hold = null; }
    n.phase = "pick"; n.culled = false;
    refill(n, defaultRng);
    if (live.every(s => n.players[s].turns >= n.turnsEach)) finish(n);
    else n.turn = nextSeat(n, seat);
  } else if (live.every(s => n.players[s].turns >= n.turnsEach)) finish(n);
  return n;
}
