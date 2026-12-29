// Lissabonne: lay square tiles to build cities, roads, cloisters and fields, and claim them with
// followers. Pure functions over plain JSON state.
//
// Each tile edge has three segments, numbered clockwise from the north-west corner: N0 N1 N2 on the
// north edge (west to east), E0 E1 E2 on the east (north to south), S0 S1 S2 on the south (east to
// west), W0 W1 W2 on the west (south to north). Positions 0–11 in that order. A city covers all three
// segments of its edges, a road the middle one, and fields whatever's left.

import { scope, many } from "../../i18n.js";

const { t: tx, msg } = scope("lissabonne");

// ---- The tiles ----------------------------------------------------------------------------------
const SIDES = "NESW";
const pos = name => name.length === 1 ? [0, 1, 2].map(i => SIDES.indexOf(name) * 3 + i) : [SIDES.indexOf(name[0]) * 3 + Number(name[1])];
// A feature: "city N W *" ("*" = a shield), "road E1 W1", "field E0 W2 @50,36", or "cloister". "@x,y" says
// where on the tile (0–100) its follower stands, where the board can't work that out itself.
const feature = spec => {
  const [t, ...parts] = spec.split(" "), at = parts.find(p => p[0] === "@");
  return { t, segs: parts.filter(p => p !== "*" && p !== at).flatMap(pos), shield: parts.includes("*"), at: at ? at.slice(1).split(",").map(Number) : null };
};
// [letter, count, features]. 72 tiles; the start tile is one of the D's.
const SET = [
  ["A", 2, ["cloister", "road S1", "field N E S0 S2 W @22,22"]],
  ["B", 4, ["cloister", "field N E S W @22,22"]],
  ["C", 1, ["city N E S W *"]],
  ["D", 4, ["city N", "road E1 W1", "field E0 W2 @50,36", "field E2 S W0"]],
  ["E", 5, ["city N", "field E S W"]],
  ["F", 2, ["city E W *", "field N", "field S"]],
  ["G", 1, ["city E W", "field N", "field S"]],
  ["H", 3, ["city N", "city S", "field E W"]],
  ["I", 2, ["city N", "city W", "field E S"]],
  ["J", 3, ["city N", "road E1 S1", "field E2 S0", "field E0 S2 W"]],
  ["K", 3, ["city N", "road S1 W1", "field S2 W0", "field E S0 W2"]],
  ["L", 3, ["city N", "road E1", "road S1", "road W1", "field E0 W2 @50,36", "field E2 S0", "field S2 W0"]],
  ["M", 2, ["city N W *", "field E S"]],
  ["N", 3, ["city N W", "field E S"]],
  ["O", 2, ["city N W *", "road E1 S1", "field E2 S0", "field E0 S2"]],
  ["P", 3, ["city N W", "road E1 S1", "field E2 S0", "field E0 S2"]],
  ["Q", 1, ["city N E W *", "field S"]],
  ["R", 3, ["city N E W", "field S"]],
  ["S", 2, ["city N E W *", "road S1", "field S0", "field S2"]],
  ["T", 1, ["city N E W", "road S1", "field S0", "field S2"]],
  ["U", 8, ["road N1 S1", "field N2 E S0", "field S2 W N0"]],
  ["V", 9, ["road S1 W1", "field S2 W0", "field W2 N E S0"]],
  ["W", 4, ["road E1", "road S1", "road W1", "field W2 N E0", "field E2 S0", "field S2 W0"]],
  ["X", 1, ["road N1", "road E1", "road S1", "road W1", "field N2 E0", "field E2 S0", "field S2 W0", "field W2 N0"]],
];
export const START = "D";
export const TILES = Object.fromEntries(SET.map(([k, count, specs]) => {
  const features = specs.map(feature), owner = Array(12).fill(-1);
  features.forEach((f, i) => f.segs.forEach(p => { owner[p] = i; }));
  // A field borders a city on the tile when one of its segments sits next to one of the city's.
  features.forEach(f => {
    if (f.t !== "field") return;
    f.cities = features.map((c, i) => c.t === "city" && f.segs.some(p => [11, 1].some(d => c.segs.includes((p + d) % 12))) ? i : -1).filter(i => i >= 0);
  });
  return [k, { k, count, features, owner }];
}));

export const SETTINGS = [
  { key: "farmers", label: "Farmers", def: 1, options: () => [[1, tx("On")], [0, tx("Off")]],
    summary: v => v ? "" : tx("no farmers") },
  { key: "length", label: "Tiles", def: 72, options: () => [[72, tx("All 72")], [40, tx("Quick (40)")]],
    summary: v => v < 72 ? tx("quick game ({v} tiles)", { v }) : "" },
];
export const FOLLOWERS = 7;

// ---- Small helpers ------------------------------------------------------------------------------
export const clone = o => JSON.parse(JSON.stringify(o));
export const defaultRng = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = rng(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
export const key = (x, y) => `${x},${y}`;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
const AROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const alive = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);
const nextSeat = (g, s) => { const live = alive(g); return live.find(i => i > s) ?? live[0]; };
// Which of a placed tile's features is at position q (0–11) once it's turned r quarter turns clockwise.
export const featureAt = (cell, q) => TILES[cell.k].owner[(q - 3 * cell.r + 12) % 12];
const sideType = (k, r, side) => { const f = TILES[k].owner[(side * 3 + 1 - 3 * r + 12) % 12]; return TILES[k].features[f].t; };

// ---- A new game ---------------------------------------------------------------------------------
export function newGame(players, settings = {}, rng = defaultRng) {
  const pile = SET.flatMap(([k, count]) => Array(k === START ? count - 1 : count).fill(k));
  const deck = shuffle(pile, rng).slice(0, Math.max(1, (settings.length || 72) - 1));
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color, score: 0, left: FOLLOWERS, out: false })),
    farmers: settings.farmers ?? 1,
    board: { [key(0, 0)]: { k: START, r: 0, m: null } }, // m: {f: feature, s: seat}
    deck, tile: null, discarded: 0,
    turn: rng(players.length), phase: "place", placed: null, // placed: key of this turn's tile
    log: [], winner: -1, done: false, final: null,
  };
  draw(g);
  return g;
}

// ---- Placing tiles ------------------------------------------------------------------------------
// Can tile k, turned r times, go at (x, y)? It must touch the map and every edge must match.
export function fits(g, k, x, y, r) {
  if (g.board[key(x, y)]) return false;
  let touches = false;
  for (let d = 0; d < 4; d++) {
    const n = g.board[key(x + DIRS[d][0], y + DIRS[d][1])];
    if (!n) continue;
    touches = true;
    if (sideType(k, r, d) !== sideType(n.k, n.r, (d + 2) % 4)) return false;
  }
  return touches;
}
// Every empty square next to the map, with the turns of tile k that fit there.
export function spots(g, k) {
  const seen = new Set(), out = [];
  for (const at of Object.keys(g.board)) {
    const [x, y] = at.split(",").map(Number);
    for (const [dx, dy] of DIRS) {
      const s = key(x + dx, y + dy);
      if (seen.has(s) || g.board[s]) continue;
      seen.add(s);
      const turns = [0, 1, 2, 3].filter(r => fits(g, k, x + dx, y + dy, r));
      if (turns.length) out.push({ x: x + dx, y: y + dy, turns });
    }
  }
  return out;
}
// Turn over the next tile; one that fits nowhere is put aside. An empty pile ends the game.
function draw(g) {
  g.tile = null;
  while (g.deck.length) {
    const k = g.deck.pop();
    if (spots(g, k).length) { g.tile = k; return; }
    g.discarded++;
    g.log.push(msg("A tile that fit nowhere was put aside"));
  }
  finish(g);
}

// ---- Features across the map --------------------------------------------------------------------
// Joins every feature to the ones it meets across tile edges. Returns the connected areas, each with
// its tiles, shields, followers, whether it's finished, and for fields the cities it borders.
export function areas(g) {
  const id = new Map(), parent = [], nodes = [];
  const find = a => parent[a] === a ? a : (parent[a] = find(parent[a]));
  for (const [at, cell] of Object.entries(g.board))
    TILES[cell.k].features.forEach((_, f) => { id.set(at + "#" + f, nodes.length); parent.push(nodes.length); nodes.push({ at, f }); });
  const open = new Set();
  for (const [at, cell] of Object.entries(g.board)) {
    const [x, y] = at.split(",").map(Number);
    for (let q = 0; q < 12; q++) {
      const f = featureAt(cell, q), d = Math.floor(q / 3), nAt = key(x + DIRS[d][0], y + DIRS[d][1]), n = g.board[nAt];
      const a = id.get(at + "#" + f);
      if (!n) { open.add(a); continue; }
      const b = id.get(nAt + "#" + featureAt(n, ((d + 2) % 4) * 3 + (2 - q % 3)));
      parent[find(a)] = find(b);
    }
  }
  const groups = new Map(), of = new Map();
  nodes.forEach((n, i) => {
    const root = find(i), cell = g.board[n.at], ft = TILES[cell.k].features[n.f];
    if (!groups.has(root)) groups.set(root, { t: ft.t, parts: [], tiles: new Set(), shields: 0, open: false, men: [], cities: new Set() });
    const a = groups.get(root);
    a.parts.push(n); a.tiles.add(n.at);
    if (ft.shield) a.shields++;
    if (open.has(i)) a.open = true;
    if (cell.m && cell.m.f === n.f) a.men.push({ at: n.at, s: cell.m.s });
    of.set(n.at + "#" + n.f, a);
  });
  // Fields remember the cities they border; a cloister is finished once all 8 squares around it are.
  for (const a of groups.values()) {
    if (a.t === "field") for (const { at, f } of a.parts) for (const c of TILES[g.board[at].k].features[f].cities) a.cities.add(of.get(at + "#" + c));
    if (a.t === "cloister") {
      const [x, y] = a.parts[0].at.split(",").map(Number);
      a.near = AROUND.filter(([dx, dy]) => g.board[key(x + dx, y + dy)]).length;
      a.open = a.near < 8;
    }
  }
  return { list: [...groups.values()], of: (at, f) => of.get(at + "#" + f) };
}

// What an area is worth: finished during play, or unfinished when the game ends.
export function worth(a) {
  if (a.t === "road") return a.tiles.size;
  if (a.t === "city") return (a.tiles.size + a.shields) * (a.open ? 1 : 2);
  if (a.t === "cloister") return 1 + a.near;
  return 3 * [...a.cities].filter(c => !c.open).length;
}
// The players with the most followers on an area.
export function owners(a) {
  const n = {};
  for (const m of a.men) n[m.s] = (n[m.s] || 0) + 1;
  const most = Math.max(0, ...Object.values(n));
  return most ? Object.keys(n).filter(s => n[s] === most).map(Number) : [];
}
// What the log says of an area scored: finished, and still open at the end.
const SCORED = {
  road: [v => msg("{names} +{n} for a road", v), v => msg("{names} +{n} for an unfinished road", v)],
  city: [v => msg("{names} +{n} for a city", v), v => msg("{names} +{n} for an unfinished city", v)],
  cloister: [v => msg("{names} +{n} for a cloister", v), v => msg("{names} +{n} for an unfinished cloister", v)],
  field: [v => msg("{names} +{n} for a field", v), v => msg("{names} +{n} for an unfinished field", v)],
};
function award(g, a, ended) {
  const pts = worth(a), who = owners(a);
  for (const s of who) g.players[s].score += pts;
  if (who.length && pts) g.log.push(SCORED[a.t][ended && a.open ? 1 : 0]({ names: many(who.map(s => g.players[s].name), " & "), n: pts }));
  return who.length ? { pts, who, t: a.t } : null;
}
// Followers go back to their players.
function lift(g, a) {
  for (const m of a.men) { g.board[m.at].m = null; g.players[m.s].left++; }
}

// Which features of the tile just placed can take a follower (not farmers when they're off).
export function claimable(g) {
  if (g.phase !== "follow") return [];
  const cell = g.board[g.placed], all = areas(g);
  return TILES[cell.k].features.map((ft, f) => ({ ft, f, a: all.of(g.placed, f) }))
    .filter(({ ft, a }) => !a.men.length && (ft.t !== "field" || g.farmers))
    .map(({ f }) => f);
}

// ---- Moves --------------------------------------------------------------------------------------
// {type: "place", x, y, r}, then {type: "follow", f} (a feature of that tile, or -1 for none).
export function act(g, seat, a) {
  if (!a || g.winner !== -1 || seat !== g.turn) return null;
  if (a.type === "place" && g.phase === "place") {
    const { x, y, r } = a;
    if (![x, y, r].every(Number.isInteger) || !(r >= 0 && r < 4) || !fits(g, g.tile, x, y, r)) return null;
    const n = clone(g);
    n.board[key(x, y)] = { k: n.tile, r, m: null };
    n.placed = key(x, y);
    n.tile = null;
    n.phase = "follow";
    if (!n.players[seat].left || !claimable(n).length) endTurn(n);
    return n;
  }
  if (a.type === "follow" && g.phase === "follow") {
    const n = clone(g);
    if (a.f !== -1) {
      if (!n.players[seat].left || !claimable(n).includes(a.f)) return null;
      n.board[n.placed].m = { f: a.f, s: seat };
      n.players[seat].left--;
    }
    endTurn(n);
    return n;
  }
  return null;
}

// Score whatever the new tile finished, then the next player draws.
function endTurn(g) {
  const all = areas(g), [x, y] = g.placed.split(",").map(Number);
  const touched = new Set(TILES[g.board[g.placed].k].features.map((_, f) => all.of(g.placed, f)));
  for (const [dx, dy] of AROUND) {
    const c = g.board[key(x + dx, y + dy)];
    if (c) TILES[c.k].features.forEach((ft, f) => { if (ft.t === "cloister") touched.add(all.of(key(x + dx, y + dy), f)); });
  }
  for (const a of touched) if (a.t !== "field" && !a.open && a.men.length) { award(g, a, false); lift(g, a); }
  g.phase = "place";
  g.turn = nextSeat(g, g.turn);
  draw(g);
}

// The pile ran out: unfinished roads, cities and cloisters score, then fields.
function finish(g) {
  const all = areas(g).list.filter(a => a.men.length);
  for (const a of all) if (a.t !== "field") award(g, a, true);
  for (const a of all) if (a.t === "field") award(g, a, true);
  for (const a of all) lift(g, a);
  g.done = true;
  g.phase = "done";
  const live = alive(g), top = Math.max(...live.map(s => g.players[s].score));
  g.winners = live.filter(s => g.players[s].score === top);
  g.winner = g.winners[0];
}

export function removePlayer(g, seat) {
  if (!g.players[seat] || g.players[seat].out || g.winner !== -1) return g;
  const n = clone(g);
  n.players[seat].out = true;
  n.log.push(msg("{name} left", { name: n.players[seat].name }));
  const live = alive(n);
  if (live.length === 1) { n.done = true; n.phase = "done"; n.winners = live; n.winner = live[0]; return n; }
  if (n.turn === seat) {
    if (n.phase === "follow") endTurn(n);
    else n.turn = nextSeat(n, seat);
  }
  return n;
}
