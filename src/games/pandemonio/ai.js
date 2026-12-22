// Pandemónio's computer teammate, for the search in ai/search.js. The game is co-operative, so the
// hook says `coop`: every seat in the search plays for the same side, and a computer plans the team's
// best line through its own actions and its teammates' turns alike. The end-of-turn draws are chance:
// the decks' unknown order is reshuffled a few ways (the true order stays hidden from the search).
// Positions are the game state itself, with `sim` set so the draws wait for chance().
import { legal, apply, clone, turnOf, cubesAt, cubesIn, cityColor, cureCost, cityName, draw, N, COLORS, COLOURS, CUBES,
  MAX_OUTBREAKS, RATE, HAND, EPIDEMIC } from "./rules.js";
import { DIST, NB } from "./map.js";
import { scope } from "../../i18n.js";

const { t } = scope("pandemonio");

// One entry per kind of action: its fields packed into a move number as [type, a, b].
const KINDS = [
  { t: "drive", a: "to" }, { t: "direct", a: "to" }, { t: "charter", a: "to" }, { t: "shuttle", a: "to" }, { t: "fly", a: "to" },
  { t: "build" }, { t: "treat", a: "d" }, { t: "give", a: "card", b: "to" }, { t: "take", a: "card", b: "from" },
  { t: "cure", a: "d" }, { t: "dispatch", a: "to", b: "who" }, { t: "pass" }, { t: "discard", a: "card" },
];
const KIND = Object.fromEntries(KINDS.map((k, i) => [k.t, i]));
const pack = a => { const k = KINDS[KIND[a.t]]; return KIND[a.t] | (k.a ? a[k.a] : 0) << 4 | (k.b ? a[k.b] : 0) << 11; };
const unpack = m => { const k = KINDS[m & 15], a = { t: k.t }; if (k.a) a[k.a] = m >> 4 & 127; if (k.b) a[k.b] = m >> 11 & 7; return a; };

// Seeds for the ways the decks are reshuffled at a chance node.
const WAYS = [0x9e3779b9, 0x7f4a7c15];

// Cities worth flying to: trouble (two cubes or more), stations, teammates.
function worth(g, c) {
  return cubesIn(g, c) >= 2 || g.stations.includes(c) || g.at.some((at, q) => at === c && !g.out[q]);
}

export const ai = {
  coop: true,
  encode: g => ({ ...clone(g), sim: true }),
  turn: turnOf,
  // Long flights only to places that matter, and not to a neighbour (driving there is free).
  moves(g) {
    const here = g.at[g.turn];
    return legal(g).filter(a => a.t !== "direct" && a.t !== "charter" && a.t !== "fly" || worth(g, a.to) && !NB[here].includes(a.to)).map(pack);
  },
  play: (g, m) => apply(clone(g), unpack(m)),
  result(g) { return g.done ? (g.won ? 1 : -1) : null; },
  chance(g) {
    if (g.phase !== "draw") return null;
    return WAYS.map(w => {
      const s = clone(g);
      s.seed = (hash(g)[0] ^ w) | 0;
      // The player deck's order is unknown; so is the infection deck's, except which cities were put
      // back on top at the last epidemic.
      reshuffle(s, s.pdeck, 0, s.pdeck.length);
      reshuffle(s, s.ideck, s.ideck.length - s.iknown, s.ideck.length);
      reshuffle(s, s.ideck, 0, s.ideck.length - s.iknown);
      return [1 / WAYS.length, draw(s)];
    });
  },
  hash,
  evaluate,
  order(g, moves) {
    const rank = m => ({ cure: 0, treat: 1, give: 2, take: 2, build: 3, drive: 4, shuttle: 4, dispatch: 5, direct: 6, fly: 6, charter: 7, discard: 4, pass: 9 })[KINDS[m & 15].t];
    return moves.sort((a, b) => rank(a) - rank(b));
  },
  action: m => unpack(m),
  moveOf(a, g) { const m = a && KIND[a.t] !== undefined ? pack(a) : null; return m !== null && legal(g).some(b => pack(b) === m) ? m : null; },
  describe(m, g) {
    const a = unpack(m), p = g.turn;
    switch (a.t) {
      case "drive": case "shuttle": return a.t === "drive" ? t("Drive to {city}", { city: cityName(a.to) }) : t("Shuttle to {city}", { city: cityName(a.to) });
      case "direct": case "charter": case "fly": return t("Fly to {city}", { city: cityName(a.to) });
      case "build": return t("Station in {city}", { city: cityName(g.at[p]) });
      case "treat": return t("Treat {colour}", { colour: COLOURS[a.d] });
      case "give": return t("Give {city}", { city: cityName(a.card) });
      case "take": return t("Take {city}", { city: cityName(a.card) });
      case "cure": return t("Cure {colour}", { colour: COLOURS[a.d] });
      case "dispatch": return t("Send {name} to {city}", { name: g.players[a.who].name, city: cityName(a.to) });
      case "discard": return t("Discard {city}", { city: cityName(a.card) });
      default: return t("End turn");
    }
  },
};

function reshuffle(g, a, lo, hi) {
  for (let i = hi - 1; i > lo; i--) {
    g.seed = Math.imul(g.seed ^ (g.seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0;
    const j = lo + ((g.seed >>> 0) % (i - lo + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

function hash(g) {
  let h = 0x811c9dc5, c = 0x1234567;
  const mix = v => { h = Math.imul(h ^ v, 0x01000193); c = Math.imul(c + v, 0x9e3779b1) ^ (c >>> 13); };
  for (const v of g.cubes) mix(v);
  for (const v of g.at) mix(v + 64);
  for (const hand of g.hands) { mix(255); for (const v of hand.slice().sort((a, b) => a - b)) mix(v); }
  for (const v of g.cured) mix(v + 7);
  for (const v of g.stations.slice().sort((a, b) => a - b)) mix(v + 300);
  mix(g.turn); mix(g.actions); mix(g.outbreaks); mix(g.rate); mix(g.pdeck.length); mix(g.flew ? 1 : 0);
  mix(g.phase === "discard" ? 1 : g.phase === "draw" ? 2 : 0); mix(g.discarder + 1);
  return [h | 0, c | 0];
}

// How well the team is doing, -1..1, by hand: cures above all; then cards gathered towards the next
// cures and how near a station their holders are; against that, outbreaks, crowded cities (most of
// all those one cube from breaking out, and far from anyone who could treat them), low cube supplies
// and a thin player deck.
function evaluate(g) {
  let s = 0;
  const live = g.at.map((_, q) => q).filter(q => !g.out[q]);
  for (let d = 0; d < COLORS; d++) {
    if (g.cured[d]) { s += g.cured[d] === 2 ? 0.27 : 0.24; continue; }
    // The most cards of this colour one player holds, as a share of the cure.
    let best = 0, holder = -1;
    for (const q of live) {
      const k = g.hands[q].filter(c => cityColor(c) === d).length / cureCost(g, q);
      if (k > best) { best = k; holder = q; }
    }
    s += 0.1 * Math.min(1, best) ** 2;
    if (best >= 1) s += 0.05 - 0.01 * Math.min(5, nearest(g.at[holder], g.stations));
    if (g.supply[d] < 6) s -= (6 - g.supply[d]) * 0.02;
  }
  s -= g.outbreaks * 0.05 * (1 + g.outbreaks / MAX_OUTBREAKS);
  const pawns = live.map(q => g.at[q]);
  for (let c = 0; c < N; c++) for (let d = 0; d < COLORS; d++) {
    const k = cubesAt(g, c, d);
    if (!k) continue;
    s -= k === 3 ? 0.06 + 0.01 * Math.min(4, nearest(c, pawns)) : k === 2 ? 0.02 : 0.005;
  }
  s += 0.015 * Math.min(3, g.stations.length - 1);
  for (const q of live) if (g.hands[q].length > HAND) s -= 0.02;
  const turnsLeft = g.pdeck.length / 2;
  if (turnsLeft < 4) s -= (4 - turnsLeft) * 0.03 * g.cured.filter(x => !x).length;
  s -= RATE[g.rate] * 0.01;
  return Math.max(-0.9, Math.min(0.9, Math.tanh(s)));
}
const nearest = (c, list) => list.reduce((m, x) => Math.min(m, DIST[c][x]), 99);

export { pack, unpack, evaluate, EPIDEMIC, CUBES };
