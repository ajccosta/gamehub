// Pandemónio's rules: pure functions over plain JSON. Everyone plays together against four diseases.
// Each turn a player takes 4 actions, draws 2 cards from the player deck (an epidemic among them
// raises the infection rate and brings back the infected cities), then cities on the infection deck
// get a cube each. Too many cubes of a colour in one city makes it break out into its neighbours.
// Shuffles come from a seed kept in the state, so every device agrees.
import { CITIES, NAMES, NB, START } from "./map.js";
import { scope } from "../../i18n.js";

const { msg, tr } = scope("pandemonio");

export const N = CITIES.length, COLORS = 4;
// The diseases, on their own and inside a sentence.
export const DISEASES = [msg("Blue"), msg("Yellow"), msg("Red"), msg("Purple")];
export const COLOURS = [msg("blue"), msg("yellow"), msg("red"), msg("purple")];
export const RATE = [2, 2, 2, 2, 3, 3, 4];
export const EPIDEMIC = 99;
export const HAND = 7, CUBES = 24, MAX_OUTBREAKS = 8, MAX_STATIONS = 6, CURE = 4;
const cityColor = c => CITIES[c][3];

// The specialists. One entry each: `cure` overrides how many cards a cure takes; the rest is read
// where the power applies (by id). Text is what the panel shows.
export const ROLES = [
  { id: "medic", name: msg("Field Medic"), text: msg("Treating removes every cube of that colour. Cured diseases vanish wherever the medic goes.") },
  { id: "virologist", name: msg("Virologist"), text: msg("Discovers a cure with {n} cards instead of {usual}.", { n: CURE - 1, usual: CURE }), cure: CURE - 1 },
  { id: "archivist", name: msg("Archivist"), text: msg("Can give any city card to a player in the same city, who can also take any card from the archivist.") },
  { id: "engineer", name: msg("Engineer"), text: msg("Builds a station without a card. Once a turn, from a station, flies anywhere for any city card.") },
  { id: "warden", name: msg("Warden"), text: msg("No cubes land in the warden's city or the cities next to it.") },
  { id: "coordinator", name: msg("Coordinator"), text: msg("As an action, moves any pawn to a city where another pawn is.") },
];
const roleOf = (g, p) => ROLES[g.roles[p]];
const has = (g, p, id) => ROLES[g.roles[p]].id === id;
export const cureCost = (g, p) => roleOf(g, p).cure || CURE;

export const LEVELS = [
  { id: "intro", name: msg("Introductory (4 epidemics)"), short: msg("Introductory"), epidemics: 4 },
  { id: "normal", name: msg("Standard (5 epidemics)"), short: msg("Standard"), epidemics: 5 },
  { id: "heroic", name: msg("Heroic (6 epidemics)"), short: msg("Heroic"), epidemics: 6 },
];
export const SETTINGS = [
  { key: "level", label: "Difficulty", def: "intro", options: () => LEVELS.map(l => [l.id, tr(l.name)]), summary: v => tr((LEVELS.find(l => l.id === v) || LEVELS[0]).short) },
];

// A seeded random number generator kept in the state (mulberry32).
function rnd(g) {
  let t = (g.seed = (g.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(g, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(g) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function newGame(players, settings = {}, now = 0) {
  const level = LEVELS.find(l => l.id === settings.level) || LEVELS[0], n = Math.max(1, Math.min(4, players.length));
  const g = {
    players: players.slice(0, 4).map(p => ({ name: p.name, color: p.color })), level: level.id,
    seed: (Math.floor(Math.abs(now || 0)) % 2147483647) | 1,
    roles: [], at: [], hands: [], out: [],
    turn: 0, actions: 4, phase: "act", discarder: -1, pending: false, flew: false,
    cubes: Array(N * COLORS).fill(0), supply: Array(COLORS).fill(CUBES), cured: Array(COLORS).fill(0), stations: [START],
    outbreaks: 0, rate: 0, pdeck: [], pdis: [], ideck: [], idis: [], iknown: 0,
    done: false, won: false, why: "", log: [], infected: [], moves: 0,
  };
  g.roles = shuffle(g, ROLES.map((_, i) => i)).slice(0, n);
  for (let p = 0; p < n; p++) { g.at.push(START); g.out.push(false); }
  g.ideck = shuffle(g, CITIES.map((_, i) => i));
  // Six cities start infected: two with 3 cubes, two with 2, two with 1.
  for (const k of [3, 3, 2, 2, 1, 1]) { const c = g.ideck.pop(); g.idis.push(c); place(g, c, cityColor(c), k, []); }
  const cards = shuffle(g, CITIES.map((_, i) => i)), deal = [4, 4, 3, 2][n - 1];
  g.hands = g.roles.map(() => cards.splice(0, deal));
  // The rest in as many piles as epidemics, one shuffled into each, the piles stacked (top = end).
  const piles = level.epidemics, size = cards.length / piles;
  for (let k = piles - 1; k >= 0; k--) {
    const pile = cards.slice(Math.round(k * size), Math.round((k + 1) * size));
    g.pdeck.push(...shuffle(g, [...pile, EPIDEMIC]));
  }
  g.infected = [];
  return g;
}

// A copy deep enough to change: every array the rules write to.
export function clone(g) {
  return { ...g, at: g.at.slice(), hands: g.hands.map(h => h.slice()), out: g.out.slice(), cubes: g.cubes.slice(),
    supply: g.supply.slice(), cured: g.cured.slice(), stations: g.stations.slice(), pdeck: g.pdeck.slice(), pdis: g.pdis.slice(),
    ideck: g.ideck.slice(), idis: g.idis.slice(), log: g.log.slice(), infected: g.infected.slice() };
}

const say = (g, text) => { if (!g.sim) { g.log.push(text); if (g.log.length > 8) g.log.shift(); } };
const lose = (g, why) => { if (!g.done) { g.done = true; g.won = false; g.why = why; say(g, why); } };
export const cubesAt = (g, c, d) => g.cubes[c * COLORS + d];
export const cubesIn = (g, c) => g.cubes[c * 4] + g.cubes[c * 4 + 1] + g.cubes[c * 4 + 2] + g.cubes[c * 4 + 3];
const live = g => g.roles.map((_, p) => p).filter(p => !g.out[p]);

// Whether a cube of disease d may not land on city c: a warden there or next door, or a medic there
// with the cure.
function guarded(g, c, d) {
  for (const p of live(g)) {
    const at = g.at[p];
    if (has(g, p, "warden") && (at === c || NB[c].includes(at))) return true;
    if (has(g, p, "medic") && at === c && g.cured[d]) return true;
  }
  return false;
}
// Puts k cubes of d on c; a fourth breaks out into every neighbour, each city at most once a chain.
function place(g, c, d, k, broke) {
  if (g.done || g.cured[d] === 2 || guarded(g, c, d)) return;
  for (let i = 0; i < k; i++) {
    if (cubesAt(g, c, d) === 3) { outbreak(g, c, d, broke); return; }
    if (g.supply[d] === 0) { lose(g, msg("The {colour} cubes ran out.", { colour: COLOURS[d] })); return; }
    g.cubes[c * COLORS + d]++; g.supply[d]--;
  }
}
function outbreak(g, c, d, broke) {
  if (broke.includes(c)) return;
  broke.push(c);
  g.outbreaks++;
  if (!g.sim) g.infected.push({ c, d, outbreak: true });
  say(g, msg("Outbreak in {city}!", { city: name(c) }));
  if (g.outbreaks >= MAX_OUTBREAKS) { lose(g, msg("{n} outbreaks: the region is lost.", { n: MAX_OUTBREAKS })); return; }
  for (const n of NB[c]) place(g, n, d, 1, broke);
}
function infect(g, c, k) {
  const d = cityColor(c);
  if (!g.sim) g.infected.push({ c, d, k });
  place(g, c, d, k, []);
}

// A medic clears every cured disease in the medic's city.
function medicSweep(g) {
  for (const p of live(g)) if (has(g, p, "medic")) for (let d = 0; d < COLORS; d++) if (g.cured[d]) clearCubes(g, g.at[p], d);
}
function clearCubes(g, c, d) {
  const k = cubesAt(g, c, d);
  g.cubes[c * COLORS + d] = 0; g.supply[d] += k;
  if (g.cured[d] === 1 && g.supply[d] === CUBES) g.cured[d] = 2;
}

// Every action the player whose move it is may take now.
// {t: drive|direct|charter|shuttle|fly, to}, {t: build}, {t: treat, d}, {t: give, card, to},
// {t: take, card, from}, {t: cure, d}, {t: dispatch, who, to}, {t: pass}, {t: discard, card}.
export function legal(g) {
  if (g.done) return [];
  if (g.phase === "discard") return g.hands[g.discarder].map(card => ({ t: "discard", card }));
  if (g.phase !== "act") return [];
  const p = g.turn, here = g.at[p], hand = g.hands[p], out = [], st = g.stations;
  for (const to of NB[here]) out.push({ t: "drive", to });
  for (const to of new Set(hand)) if (to !== here) out.push({ t: "direct", to });
  if (hand.includes(here)) for (let to = 0; to < N; to++) if (to !== here) out.push({ t: "charter", to });
  if (st.includes(here)) for (const to of st) if (to !== here) out.push({ t: "shuttle", to });
  if (has(g, p, "engineer") && st.includes(here) && !g.flew && hand.length) for (let to = 0; to < N; to++) if (to !== here) out.push({ t: "fly", to });
  if (!st.includes(here) && st.length < MAX_STATIONS && (has(g, p, "engineer") || hand.includes(here))) out.push({ t: "build" });
  for (let d = 0; d < COLORS; d++) if (cubesAt(g, here, d)) out.push({ t: "treat", d });
  for (const q of live(g)) if (q !== p && g.at[q] === here) {
    for (const card of has(g, p, "archivist") ? hand : hand.filter(c => c === here)) out.push({ t: "give", card, to: q });
    for (const card of has(g, q, "archivist") ? g.hands[q] : g.hands[q].filter(c => c === here)) out.push({ t: "take", card, from: q });
  }
  if (st.includes(here)) for (let d = 0; d < COLORS; d++)
    if (!g.cured[d] && hand.filter(c => cityColor(c) === d).length >= cureCost(g, p)) out.push({ t: "cure", d });
  if (has(g, p, "coordinator")) {
    const spots = new Set(live(g).map(q => g.at[q]));
    for (const who of live(g)) for (const to of spots) if (to !== g.at[who] && live(g).some(r => r !== who && g.at[r] === to)) out.push({ t: "dispatch", who, to });
  }
  out.push({ t: "pass" });
  return out;
}

const same = (a, b) => a.t === b.t && a.to === b.to && a.d === b.d && a.card === b.card && a.from === b.from && a.who === b.who;
export function act(g, seat, a, now) {
  if (!a || g.done) return null;
  if (a.t === "concede") { const s = clone(g); lose(s, msg("{name} called it off.", { name: g.players[seat] ? g.players[seat].name : msg("A player") })); return s; }
  const who = g.phase === "discard" ? g.discarder : g.turn;
  if (seat !== who || !legal(g).some(b => same(a, b))) return null;
  return apply(clone(g), a);
}

// The least useful card to spend on a flight: one from the colour this player holds fewest of
// (cured colours first).
function spare(g, p) {
  const hand = g.hands[p], count = d => g.cured[d] ? -1 : hand.filter(c => cityColor(c) === d).length;
  return hand.reduce((best, c) => count(cityColor(c)) < count(cityColor(best)) ? c : best);
}
const drop = (g, p, card) => { g.hands[p].splice(g.hands[p].indexOf(card), 1); g.pdis.push(card); };
const name = c => NAMES[c];

// Plays a legal action on g (changing it) and runs whatever follows: the draws, the infections, the
// next turn. Returns g.
export function apply(g, a) {
  const p = g.turn, here = g.at[p], who = g.players[p] ? g.players[p].name : "";
  g.moves++;
  if (a.t === "discard") {
    drop(g, g.discarder, a.card);
    say(g, msg("{name} discarded {city}.", { name: g.players[g.discarder].name, city: name(a.card) }));
    g.phase = "act"; g.discarder = -1;
    return settle(g);
  }
  switch (a.t) {
    case "drive": case "shuttle": g.at[p] = a.to; break;
    case "direct": drop(g, p, a.to); g.at[p] = a.to; break;
    case "charter": drop(g, p, here); g.at[p] = a.to; break;
    case "fly": drop(g, p, spare(g, p)); g.at[p] = a.to; g.flew = true; break;
    case "build": if (!has(g, p, "engineer")) drop(g, p, here); g.stations.push(here); say(g, msg("{name} built a station in {city}.", { name: who, city: name(here) })); break;
    case "treat": {
      const d = a.d;
      if (g.cured[d] || has(g, p, "medic")) clearCubes(g, here, d);
      else { g.cubes[here * COLORS + d]--; g.supply[d]++; if (g.cured[d] === 1 && g.supply[d] === CUBES) g.cured[d] = 2; }
      break;
    }
    case "give": g.hands[p].splice(g.hands[p].indexOf(a.card), 1); g.hands[a.to].push(a.card); say(g, msg("{name} gave {city} to {other}.", { name: who, city: name(a.card), other: g.players[a.to].name })); break;
    case "take": g.hands[a.from].splice(g.hands[a.from].indexOf(a.card), 1); g.hands[p].push(a.card); say(g, msg("{name} took {city} from {other}.", { name: who, city: name(a.card), other: g.players[a.from].name })); break;
    case "cure": {
      const d = a.d, need = cureCost(g, p);
      // The cards of that colour this player can best spare: those of the cities furthest from trouble.
      const mine = g.hands[p].filter(c => cityColor(c) === a.d).sort((x, y) => cubesIn(g, x) - cubesIn(g, y)).slice(0, need);
      for (const c of mine) drop(g, p, c);
      g.cured[d] = g.supply[d] === CUBES ? 2 : 1;
      say(g, msg("{name} found the cure for {colour}!", { name: who, colour: COLOURS[d] }));
      if (g.cured.every(Boolean)) { g.done = true; g.won = true; g.why = msg("All four cures found."); return g; }
      break;
    }
    case "dispatch": g.at[a.who] = a.to; break;
    case "pass": g.actions = 1; break;
  }
  medicSweep(g);
  if (--g.actions > 0) return settle(g);
  // End of the actions: draw two (or the deck runs out), then the infections once hands are in order.
  g.pending = true;
  if (g.sim) { g.phase = "draw"; return g; }
  return draw(g);
}

// The two cards at the end of a turn, epidemics resolved as they come.
export function draw(g) {
  const p = g.turn;
  g.phase = "act"; g.infected = [];
  if (g.pdeck.length < 2) { lose(g, msg("The player deck ran out.")); return g; }
  for (let k = 0; k < 2; k++) {
    const card = g.pdeck.pop();
    if (card !== EPIDEMIC) { g.hands[p].push(card); continue; }
    g.pdis.push(card);
    g.rate = Math.min(RATE.length - 1, g.rate + 1);
    const c = g.ideck.shift();
    if (c !== undefined) { say(g, msg("Epidemic in {city}!", { city: name(c) })); infect(g, c, 3); g.idis.push(c); }
    if (g.done) return g;
    // The infected cities so far go back on top, shuffled: they'll come up again soon.
    g.ideck.push(...shuffle(g, g.idis));
    g.iknown = g.idis.length;
    g.idis = [];
  }
  return settle(g);
}

// What comes next: a player over the hand limit discards first; then a pending infection step ends
// the turn.
function settle(g) {
  if (g.done) return g;
  const over = live(g).find(q => g.hands[q].length > HAND);
  if (over !== undefined) { g.phase = "discard"; g.discarder = over; return g; }
  if (!g.pending) return g;
  g.pending = false;
  for (let k = 0; k < RATE[g.rate] && !g.done; k++) {
    if (!g.ideck.length) { g.ideck = shuffle(g, g.idis); g.idis = []; }
    const c = g.ideck.pop();
    g.iknown = Math.max(0, g.iknown - 1);
    infect(g, c, 1);
    g.idis.push(c);
  }
  if (g.done) return g;
  const n = g.roles.length;
  let q = g.turn;
  do q = (q + 1) % n; while (g.out[q] && q !== g.turn);
  g.turn = q; g.actions = 4; g.flew = false;
  return g;
}

export function removePlayer(g, seat) {
  if (seat < 0 || seat >= g.roles.length || g.out[seat]) return g;
  const s = clone(g);
  s.out[seat] = true;
  s.pdis.push(...s.hands[seat]); s.hands[seat] = [];
  if (s.out.every(Boolean)) { lose(s, msg("Everyone left.")); return s; }
  if (s.phase === "discard" && s.discarder === seat) { s.phase = "act"; s.discarder = -1; return settle(s); }
  if (s.turn === seat) { s.actions = 1; s.pending = true; s.turn = seat; return settle(s); }
  return s;
}

export const turnOf = g => g.done ? -1 : g.phase === "discard" ? g.discarder : g.turn;
export const cityName = name;   // to show with tr
export { cityColor };
