// The Settlers of Charlatan: pure rules, no DOM. Imported by the view and by test/settlers.test.mjs.
//
// The classic island of 19 hexes. Settle on corners, build roads on edges, collect what your hexes
// produce on each roll, trade, buy development cards, and be first to the target score.
//
// Everything is one table each: resources, buildings, development cards, ports and actions. A new
// card or action is one entry; the view reads the same tables.

import { scope } from "../../i18n.js";

const { t: tx, msg } = scope("settlers");

export const RES = ["lumber", "brick", "wool", "grain", "ore"];
export const RES_INFO = {
  lumber: { icon: "🌲", label: msg("Lumber"), tile: "Forest", color: "#3f9b57" },
  brick: { icon: "🧱", label: msg("Brick"), tile: "Hills", color: "#d0683f" },
  wool: { icon: "🐑", label: msg("Wool"), tile: "Pasture", color: "#9bd46a" },
  grain: { icon: "🌾", label: msg("Grain"), tile: "Fields", color: "#e8c547" },
  ore: { icon: "⛰️", label: msg("Ore"), tile: "Mountains", color: "#8c94a6" },
};
export const DESERT = { icon: "🌵", label: msg("Desert"), color: "#e3d3a4" };

export const BUILD = {
  road: { label: msg("Road"), cost: { lumber: 1, brick: 1 }, max: 15 },
  settlement: { label: msg("Settlement"), cost: { lumber: 1, brick: 1, wool: 1, grain: 1 }, max: 5, vp: 1 },
  city: { label: msg("City"), cost: { grain: 2, ore: 3 }, max: 4, vp: 2 },
  dev: { label: msg("Development card"), cost: { wool: 1, grain: 1, ore: 1 } },
};
export const BANK_EACH = 19;
export const HAND_LIMIT = 7;   // more than this on a 7 and you discard half
export const ARMY_MIN = 3, ROAD_MIN = 5, AWARD_VP = 2;

// Development cards. `play(g, seat, a)` changes g and returns true, or false if it can't be played.
// `when`: the phases it can be played in. `vp`: a hidden point instead of something to play.
export const DEV = {
  knight: { label: msg("Knight"), icon: "⚔️", count: 14, when: ["roll", "main"],
    text: msg("Move the robber and steal a card. Three or more knights make the largest army."),
    play(g, seat) { g.players[seat].knights++; g.back = g.phase; g.phase = "robber"; return true; } },
  roads: { label: msg("Road Building"), icon: "🛤️", count: 2, when: ["main"],
    text: msg("Build two roads for free."),
    play(g, seat) {
      g.free = Math.min(2, BUILD.road.max - count(g, seat, "road"));
      if (g.free && EDGES.some((_, e) => canRoad(g, seat, e))) g.phase = "roads"; else g.free = 0;
      return true;
    } },
  plenty: { label: msg("Year of Plenty"), icon: "🎁", count: 2, when: ["main"],
    text: msg("Take any two resources from the bank."),
    play(g, seat, a) {
      const want = [a.res, a.res2];
      if (!want.every(r => RES.includes(r))) return false;
      const need = tally(want);
      if (!RES.every(r => g.bank[r] >= (need[r] || 0))) return false;
      for (const r of want) move(g.bank, g.players[seat].hand, r, 1);
      g.log.push(msg("{name} took {cards} from the bank", { name: g.players[seat].name, cards: want.map(r => RES_INFO[r].icon).join("") }));
      return true;
    } },
  monopoly: { label: msg("Monopoly"), icon: "💰", count: 2, when: ["main"],
    text: msg("Name a resource: everyone gives you all of theirs."),
    play(g, seat, a) {
      if (!RES.includes(a.res)) return false;
      let got = 0;
      g.players.forEach((p, i) => { if (i !== seat) { got += p.hand[a.res]; move(p.hand, g.players[seat].hand, a.res, p.hand[a.res]); } });
      g.log.push(msg("{name} took every {res} ({n})", { name: g.players[seat].name, res: RES_INFO[a.res].icon, n: got }));
      return true;
    } },
  vp: { label: msg("Victory Point"), icon: "⭐", count: 5, vp: 1,
    text: msg("One point, kept hidden until it wins you the game.") },
};

export const SETTINGS = [
  { key: "target", label: "Points to win", def: 10,
    options: () => [[8, tx("8 (quick)")], [10, tx("10 (classic)")], [12, "12"]],
    summary: v => tx("{n} {n|point|points}", { n: v }) },
];

// ---- The island's shape: hexes in rings around the middle, their corners and edges ----------------
// Pointy-top hexes of radius 1. Built once; the game state only says what's on each piece.
export const LAYOUT = {
  rings: 2,
  tiles: { lumber: 4, wool: 4, grain: 4, brick: 3, ore: 3, desert: 1 },
  numbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  ports: [null, null, null, null, "lumber", "brick", "wool", "grain", "ore"], // null: 3:1 for anything
  portAt: [0, 3, 7, 10, 13, 17, 20, 23, 27], // which coast edges, counted around the island
};

function geometry(rings) {
  const hexes = [], verts = [], edges = [], vAt = new Map(), eAt = new Map();
  const vert = (x, y) => {
    const k = `${Math.round(x * 100)},${Math.round(y * 100)}`;
    if (!vAt.has(k)) { vAt.set(k, verts.length); verts.push({ x, y, hexes: [], edges: [], adj: [] }); }
    return vAt.get(k);
  };
  for (let r = -rings; r <= rings; r++)
    for (let q = Math.max(-rings, -r - rings); q <= Math.min(rings, -r + rings); q++) {
      const x = Math.sqrt(3) * (q + r / 2), y = 1.5 * r;
      const v = Array.from({ length: 6 }, (_, k) => {
        const a = Math.PI / 180 * (60 * k - 90);
        return vert(x + Math.cos(a), y + Math.sin(a));
      });
      hexes.push({ q, r, x, y, v, near: [] });
    }
  hexes.forEach((h, i) => {
    h.v.forEach((a, k) => {
      verts[a].hexes.push(i);
      const b = h.v[(k + 1) % 6], key = Math.min(a, b) + "-" + Math.max(a, b);
      if (!eAt.has(key)) {
        eAt.set(key, edges.length);
        edges.push({ a, b, hexes: [] });
        verts[a].edges.push(edges.length - 1); verts[b].edges.push(edges.length - 1);
        verts[a].adj.push(b); verts[b].adj.push(a);
      }
      edges[eAt.get(key)].hexes.push(i);
    });
    hexes.forEach((o, j) => { if (j !== i && Math.hypot(o.x - h.x, o.y - h.y) < 1.8) h.near.push(j); });
  });
  // Coast edges in order around the island, starting at the top going clockwise.
  const angle = e => { const m = mid(verts, edges[e]); return (Math.atan2(m.x, -m.y) + 2 * Math.PI) % (2 * Math.PI); };
  const coast = edges.map((_, e) => e).filter(e => edges[e].hexes.length === 1).sort((a, b) => angle(a) - angle(b));
  return { hexes, verts, edges, coast };
}
const mid = (verts, e) => ({ x: (verts[e.a].x + verts[e.b].x) / 2, y: (verts[e.a].y + verts[e.b].y) / 2 });
export const { hexes: HEXES, verts: VERTS, edges: EDGES, coast: COAST } = geometry(LAYOUT.rings);
export const edgeMid = e => mid(VERTS, EDGES[e]);

// ---- Small helpers ------------------------------------------------------------------------------
export const clone = o => JSON.parse(JSON.stringify(o));

// Randomness comes from a seed kept in the state, stirred with the host's clock on each action, so the
// rules stay pure and every device that replays an action (the review does) gets the same dice.
// Where the rules take `rng` it may also be a function n -> 0..n-1, as the tests pass.
function rand32(s) {
  s = (s + 0x6D2B79F5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, (t ^ (t >>> 14)) >>> 0];
}
const stir = (seed, now) => (seed ^ (Math.floor(now || 0) % 4294967296)) | 0;
// n -> 0..n-1 drawn from g.seed, advancing it.
function seeded(g, now) {
  g.seed = stir(g.seed || 0, now);
  return n => { let r; [g.seed, r] = rand32(g.seed); return Math.floor(r / 4294967296 * n); };
}
const rngFor = (g, rng) => typeof rng === "function" ? rng : seeded(g, rng);
function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = rng(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
const tally = list => list.reduce((o, r) => (o[r] = (o[r] || 0) + 1, o), {});
const emptyHand = () => Object.fromEntries(RES.map(r => [r, 0]));
function move(from, to, r, n) { from[r] -= n; to[r] += n; }
export const handSize = hand => RES.reduce((a, r) => a + hand[r], 0);
export const has = (hand, cost) => Object.entries(cost).every(([r, n]) => hand[r] >= n);
function pay(g, seat, cost) { for (const [r, n] of Object.entries(cost)) move(g.players[seat].hand, g.bank, r, n); }
const other = (e, v) => EDGES[e].a === v ? EDGES[e].b : EDGES[e].a;
const alive = g => g.players.map((p, i) => i).filter(i => !g.players[i].out);

// ---- A new game ---------------------------------------------------------------------------------
export function newGame(players, settings, now = 0) {
  const g0 = { seed: 0x5e771e }, rng = rngFor(g0, now);
  const tiles = shuffle(Object.entries(LAYOUT.tiles).flatMap(([t, n]) => Array(n).fill(t)), rng);
  const land = tiles.map((t, i) => t === "desert" ? -1 : i).filter(i => i >= 0);
  // Numbers anywhere, except 6s and 8s never side by side.
  let nums;
  const red = n => n === 6 || n === 8;
  for (let tries = 0; tries < 500; tries++) {
    nums = Array(HEXES.length).fill(0);
    shuffle(LAYOUT.numbers.slice(), rng).forEach((n, k) => { nums[land[k]] = n; });
    if (!HEXES.some((h, i) => red(nums[i]) && h.near.some(j => red(nums[j])))) break;
  }
  const deck = shuffle(Object.entries(DEV).flatMap(([k, d]) => Array(d.count).fill(k)), rng);
  const ports = shuffle(LAYOUT.ports.slice(), rng).map((res, k) => ({ e: COAST[LAYOUT.portAt[k]], res }));
  const first = rng(players.length), n = players.length;
  const order = Array.from({ length: n }, (_, k) => (first + k) % n);
  return {
    target: settings.target || 10,
    hexes: tiles.map((t, i) => ({ res: t === "desert" ? null : t, num: nums[i] })),
    robber: tiles.indexOf("desert"),
    ports,
    towns: VERTS.map(() => null),   // {s: seat, city: bool}
    roads: EDGES.map(() => -1),     // seat
    bank: Object.fromEntries(RES.map(r => [r, BANK_EACH])),
    deck,
    players: players.map(p => ({ name: p.name, color: p.color, out: false, hand: emptyHand(), dev: [], knights: 0 })),
    turn: order[0], first, turnNo: 0,
    phase: "setup",
    setup: { order: order.concat(order.slice().reverse()), i: 0, v: -1 },
    dice: null, discard: {}, offer: null, free: 0, back: null, devPlayed: false,
    army: -1, longest: -1, longestLen: [],
    winner: -1, log: [], seed: g0.seed,
  };
}

// ---- What's where -------------------------------------------------------------------------------
export function count(g, seat, kind) {
  if (kind === "road") return g.roads.filter(s => s === seat).length;
  return g.towns.filter(t => t && t.s === seat && !!t.city === (kind === "city")).length;
}
export const ownsRoadAt = (g, seat, v) => VERTS[v].edges.some(e => g.roads[e] === seat);

// A settlement needs a free corner with no town on any neighbouring corner (the distance rule), and
// after setup one of your roads leading there.
export function canSettle(g, seat, v) {
  if (g.towns[v] || VERTS[v].adj.some(w => g.towns[w])) return false;
  return g.phase === "setup" || ownsRoadAt(g, seat, v);
}
// A road needs a free edge joined to your town, or to your road through a corner nobody else holds.
// In setup it must touch the settlement you just placed.
export function canRoad(g, seat, e) {
  if (g.roads[e] !== -1) return false;
  if (g.phase === "setup") return EDGES[e].a === g.setup.v || EDGES[e].b === g.setup.v;
  return [EDGES[e].a, EDGES[e].b].some(v => {
    const t = g.towns[v];
    if (t) return t.s === seat;
    return VERTS[v].edges.some(f => f !== e && g.roads[f] === seat);
  });
}
export const canCity = (g, seat, v) => !!g.towns[v] && g.towns[v].s === seat && !g.towns[v].city;
const PLACE = { road: canRoad, settlement: canSettle, city: canCity };
export const canPlace = (g, seat, kind, at) => PLACE[kind](g, seat, at);
// Can `seat` build `kind` somewhere right now, cost aside?
export function canBuildAny(g, seat, kind) {
  if (count(g, seat, kind) >= BUILD[kind].max) return false;
  const spots = kind === "road" ? EDGES : VERTS;
  return spots.some((_, i) => PLACE[kind](g, seat, i));
}

// Trade rate with the bank for giving `r`: 2 with its port, 3 with any 3:1 port, else 4.
export function rate(g, seat, r) {
  let best = 4;
  for (const p of g.ports) {
    const e = EDGES[p.e];
    if (![e.a, e.b].some(v => g.towns[v] && g.towns[v].s === seat)) continue;
    if (p.res === r) best = Math.min(best, 2);
    else if (!p.res) best = Math.min(best, 3);
  }
  return best;
}

// Longest single trail through a player's roads; another player's town breaks it.
export function roadLength(g, seat) {
  const blocked = v => g.towns[v] && g.towns[v].s !== seat;
  const used = new Set();
  const walk = v => {
    let m = 0;
    for (const e of VERTS[v].edges) {
      if (g.roads[e] !== seat || used.has(e)) continue;
      const w = other(e, v);
      used.add(e);
      m = Math.max(m, 1 + (blocked(w) ? 0 : walk(w)));
      used.delete(e);
    }
    return m;
  };
  let best = 0;
  VERTS.forEach((_, v) => { if (ownsRoadAt(g, seat, v)) best = Math.max(best, walk(v)); });
  return best;
}

// Points everyone can see, and the hidden ones from victory point cards on top.
export function publicVP(g, seat) {
  let vp = 0;
  for (const t of g.towns) if (t && t.s === seat) vp += t.city ? BUILD.city.vp : BUILD.settlement.vp;
  if (g.army === seat) vp += AWARD_VP;
  if (g.longest === seat) vp += AWARD_VP;
  return vp;
}
export const hiddenVP = (g, seat) => g.players[seat].dev.filter(d => DEV[d.k].vp).length;
export const totalVP = (g, seat) => publicVP(g, seat) + hiddenVP(g, seat);

// Who must give up cards on a 7, and how many.
export function owed(g) {
  const out = {};
  g.players.forEach((p, i) => { const n = handSize(p.hand); if (!p.out && n > HAND_LIMIT) out[i] = Math.floor(n / 2); });
  return out;
}
// Players the robber's hex lets you steal from.
export const victims = (g, seat, hex = g.robber) =>
  [...new Set(HEXES[hex].v.map(v => g.towns[v]).filter(t => t && t.s !== seat).map(t => t.s))]
    .filter(s => handSize(g.players[s].hand) > 0 && !g.players[s].out);

// A dev card you could play now: bought before this turn, one per turn, and not a point card.
export function playable(g, seat, k) {
  const d = DEV[k];
  if (!d.play || g.devPlayed || seat !== g.turn || !d.when.includes(g.phase)) return false;
  return g.players[seat].dev.some(c => c.k === k && c.t < g.turnNo);
}

// ---- Actions ------------------------------------------------------------------------------------
// Each: the phases it's allowed in, who may send it ("turn": the player whose turn it is; "any"),
// and run(g, seat, a, rng) that changes g and returns true, or false to refuse.
export const ACTIONS = {
  place: { phases: ["setup"], who: "turn", run(g, seat, a) {
    if (g.setup.v !== -1 || !Object.hasOwn(VERTS, a.v) || !canSettle(g, seat, a.v)) return false;
    g.towns[a.v] = { s: seat, city: false };
    g.setup.v = a.v;
    // The second settlement pays one of each resource around it.
    if (g.setup.i >= g.setup.order.length / 2)
      for (const h of VERTS[a.v].hexes) { const r = g.hexes[h].res; if (r && g.bank[r]) move(g.bank, g.players[seat].hand, r, 1); }
    return true;
  } },
  road: { phases: ["setup"], who: "turn", run(g, seat, a) {
    if (g.setup.v === -1 || !Object.hasOwn(EDGES, a.e) || !canRoad(g, seat, a.e)) return false;
    g.roads[a.e] = seat;
    nextSetup(g);
    return true;
  } },
  roll: { phases: ["roll"], who: "turn", run(g, seat, a, rng) {
    g.dice = [rng(6) + 1, rng(6) + 1];
    const sum = g.dice[0] + g.dice[1];
    g.log.push(msg("{name} rolled {n}", { name: g.players[seat].name, n: sum }));
    if (sum === 7) {
      g.discard = owed(g);
      g.back = "main";
      g.phase = Object.keys(g.discard).length ? "discard" : "robber";
    } else { produce(g, sum); g.phase = "main"; }
    return true;
  } },
  discard: { phases: ["discard"], who: "any", run(g, seat, a) {
    const need = g.discard[seat], give = cards(a.cards), hand = g.players[seat].hand;
    if (!need || !give || handSize(give) !== need || !has(hand, give)) return false;
    for (const r of RES) move(hand, g.bank, r, give[r]);
    delete g.discard[seat];
    g.log.push(msg("{name} discarded {n}", { name: g.players[seat].name, n: need }));
    if (!Object.keys(g.discard).length) g.phase = "robber";
    return true;
  } },
  robber: { phases: ["robber"], who: "turn", run(g, seat, a, rng) {
    if (!Number.isInteger(a.hex) || !HEXES[a.hex] || a.hex === g.robber) return false;
    g.robber = a.hex;
    const can = victims(g, seat);
    if (can.length === 1) steal(g, seat, can[0], rng);
    if (can.length > 1) g.phase = "steal"; else afterRobber(g);
    return true;
  } },
  steal: { phases: ["steal"], who: "turn", run(g, seat, a, rng) {
    if (!victims(g, seat).includes(a.from)) return false;
    steal(g, seat, a.from, rng);
    afterRobber(g);
    return true;
  } },
  build: { phases: ["main", "roads"], who: "turn", run(g, seat, a) {
    const b = BUILD[a.kind], free = g.phase === "roads";
    if (!Object.hasOwn(PLACE, a.kind) || (free && a.kind !== "road")) return false;
    if (!(a.kind === "road" ? EDGES : VERTS)[a.at] || !canPlace(g, seat, a.kind, a.at)) return false;
    if (count(g, seat, a.kind) >= b.max || (!free && !has(g.players[seat].hand, b.cost))) return false;
    if (!free) pay(g, seat, b.cost);
    if (a.kind === "road") g.roads[a.at] = seat;
    else g.towns[a.at] = { s: seat, city: a.kind === "city" };
    if (free && (--g.free <= 0 || !EDGES.some((_, e) => canRoad(g, seat, e)))) { g.free = 0; g.phase = "main"; }
    return true;
  } },
  buy: { phases: ["main"], who: "turn", run(g, seat) {
    if (!g.deck.length || !has(g.players[seat].hand, BUILD.dev.cost)) return false;
    pay(g, seat, BUILD.dev.cost);
    g.players[seat].dev.push({ k: g.deck.pop(), t: g.turnNo });
    g.log.push(msg("{name} bought a development card", { name: g.players[seat].name }));
    return true;
  } },
  dev: { phases: ["roll", "main"], who: "turn", run(g, seat, a) {
    if (!Object.hasOwn(DEV, a.kind) || !playable(g, seat, a.kind)) return false;
    const p = g.players[seat], k = p.dev.findIndex(c => c.k === a.kind && c.t < g.turnNo);
    const was = clone(g);
    g.log.push(msg("{name} played {card}", { name: p.name, card: DEV[a.kind].label }));
    if (!DEV[a.kind].play(g, seat, a)) { Object.assign(g, was); return false; }
    p.dev.splice(k, 1);
    g.devPlayed = true;
    return true;
  } },
  bank: { phases: ["main"], who: "turn", run(g, seat, a) {
    const hand = g.players[seat].hand, n = rate(g, seat, a.give);
    if (!RES.includes(a.give) || !RES.includes(a.get) || a.give === a.get) return false;
    if (hand[a.give] < n || !g.bank[a.get]) return false;
    move(hand, g.bank, a.give, n);
    move(g.bank, hand, a.get, 1);
    g.log.push(msg("{name} traded {n}{give} for 1{get} with the bank", { name: g.players[seat].name, n, give: RES_INFO[a.give].icon, get: RES_INFO[a.get].icon }));
    return true;
  } },
  offer: { phases: ["main"], who: "turn", run(g, seat, a) {
    const give = cards(a.give), get = cards(a.get);
    if (!give || !get || !handSize(give) || !handSize(get) || RES.some(r => give[r] && get[r])) return false;
    if (!has(g.players[seat].hand, give)) return false;
    g.offer = { give, get, yes: [], no: [] };
    return true;
  } },
  accept: { phases: ["main"], who: "any", run(g, seat) {
    const o = g.offer;
    if (!o || seat === g.turn || o.yes.includes(seat) || !has(g.players[seat].hand, o.get)) return false;
    o.no = o.no.filter(s => s !== seat);
    o.yes.push(seat);
    return true;
  } },
  decline: { phases: ["main"], who: "any", run(g, seat) {
    const o = g.offer;
    if (!o || seat === g.turn || o.no.includes(seat)) return false;
    o.yes = o.yes.filter(s => s !== seat);
    o.no.push(seat);
    return true;
  } },
  confirm: { phases: ["main"], who: "turn", run(g, seat, a) {
    const o = g.offer;
    if (!o || !o.yes.includes(a.with)) return false;
    const me = g.players[seat].hand, them = g.players[a.with].hand;
    if (!has(me, o.give) || !has(them, o.get)) return false;
    for (const r of RES) { move(me, them, r, o.give[r]); move(them, me, r, o.get[r]); }
    g.log.push(msg("{name} traded with {other}", { name: g.players[seat].name, other: g.players[a.with].name }));
    g.offer = null;
    return true;
  } },
  cancel: { phases: ["main"], who: "turn", run(g) {
    if (!g.offer) return false;
    g.offer = null;
    return true;
  } },
  end: { phases: ["main"], who: "turn", run(g) { endTurn(g); return true; } },
};

// A clean {res: n} from what a player sent, or null.
function cards(c) {
  if (!c || typeof c !== "object") return null;
  const out = emptyHand();
  for (const r of RES) { const n = c[r] || 0; if (!Number.isInteger(n) || n < 0 || n > 19) return null; out[r] = n; }
  return out;
}

function nextSetup(g) {
  const s = g.setup;
  s.v = -1;
  do s.i++; while (s.i < s.order.length && g.players[s.order[s.i]].out);
  if (s.i < s.order.length) { g.turn = s.order[s.i]; return; }
  g.phase = "roll";
  g.turn = s.order[0];
  if (g.players[g.turn].out) endTurn(g);
}

function produce(g, sum) {
  const gets = g.players.map(emptyHand);
  HEXES.forEach((h, i) => {
    if (g.hexes[i].num !== sum || i === g.robber) return;
    for (const v of h.v) { const t = g.towns[v]; if (t && !g.players[t.s].out) gets[t.s][g.hexes[i].res] += t.city ? 2 : 1; }
  });
  // When the bank runs short of a resource, nobody gets it, unless only one player was due it.
  for (const r of RES) {
    const due = gets.reduce((a, h) => a + h[r], 0), takers = gets.filter(h => h[r]).length;
    if (due <= g.bank[r]) gets.forEach((h, s) => move(g.bank, g.players[s].hand, r, h[r]));
    else if (takers === 1) gets.forEach((h, s) => { if (h[r]) move(g.bank, g.players[s].hand, r, g.bank[r]); });
  }
}

function steal(g, seat, from, rng) {
  const hand = g.players[from].hand, n = handSize(hand);
  if (!n) return;
  let k = rng(n);
  const r = RES.find(r => (k -= hand[r]) < 0);
  move(hand, g.players[seat].hand, r, 1);
  g.log.push(msg("{name} stole a card from {other}", { name: g.players[seat].name, other: g.players[from].name }));
}
function afterRobber(g) { g.phase = g.back || "main"; g.back = null; }

function endTurn(g) {
  const live = alive(g);
  if (!live.length) return;
  let t = g.turn;
  do t = (t + 1) % g.players.length; while (g.players[t].out);
  Object.assign(g, { turn: t, phase: "roll", dice: null, offer: null, free: 0, back: null, devPlayed: false, discard: {} });
  g.turnNo++;
}

// Largest army and longest road change hands only when someone strictly passes the holder.
function awards(g) {
  const knights = g.players.map(p => p.out ? 0 : p.knights);
  const top = Math.max(...knights);
  if (top >= ARMY_MIN && (g.army === -1 || knights[g.army] < top)) g.army = knights.indexOf(top);
  g.longestLen = g.players.map((p, i) => p.out ? 0 : roadLength(g, i));
  const len = g.longestLen, best = Math.max(...len);
  if (g.longest !== -1 && len[g.longest] === best && best >= ROAD_MIN) return;
  const leaders = len.map((l, i) => l === best ? i : -1).filter(i => i >= 0);
  g.longest = best >= ROAD_MIN && leaders.length === 1 ? leaders[0] : -1;
}

// After every action: the awards, and whether the player on turn has won.
export function settle(g) {
  awards(g);
  if (g.phase !== "setup" && g.winner === -1 && totalVP(g, g.turn) >= g.target) { g.winner = g.turn; g.phase = "done"; }
  if (g.log.length > 30) g.log.splice(0, g.log.length - 30);
}

// Who's on the move: whoever still owes a discard, else whoever's turn it is.
export function turnOf(g) {
  if (g.winner !== -1) return -1;
  if (g.phase === "discard") { const s = Object.keys(g.discard).map(Number); if (s.length) return s[0]; }
  return g.turn;
}

export function act(g, seat, a, now = 0) {
  const def = a && Object.hasOwn(ACTIONS, a.type) && ACTIONS[a.type];
  if (!def || g.winner !== -1 || !def.phases.includes(g.phase) || !g.players[seat] || g.players[seat].out) return null;
  if (def.who === "turn" && seat !== g.turn) return null;
  const next = clone(g);
  if (!def.run(next, seat, a, rngFor(next, now))) return null;
  settle(next);
  return next;
}

export function removePlayer(g, seat) {
  if (!g.players[seat] || g.players[seat].out || g.winner !== -1) return g;
  const n = clone(g), p = n.players[seat];
  p.out = true;
  for (const r of RES) move(p.hand, n.bank, r, p.hand[r]);
  delete n.discard[seat];
  if (n.offer) { n.offer.yes = n.offer.yes.filter(s => s !== seat); n.offer.no = n.offer.no.filter(s => s !== seat); }
  n.log.push(msg("{name} left", { name: p.name }));
  const live = alive(n);
  if (live.length === 1) { n.winner = live[0]; n.phase = "done"; return n; }
  if (n.turn === seat) {
    if (n.phase === "setup") { n.setup.v = -1; n.setup.i--; nextSetup(n); }
    else endTurn(n);
  } else if (n.phase === "discard" && !Object.keys(n.discard).length) n.phase = "robber";
  else if (n.phase === "steal" && !victims(n, n.turn).length) afterRobber(n);
  settle(n);
  return n;
}
