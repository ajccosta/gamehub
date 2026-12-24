// Cocó Wars (id "chainpop", its name before): the hub-facing module (see games/index.js for the shape).
import { SETTINGS, MODS, OPENERS, opener, openersFor, dropsFor, newGame, play, canPlay, removePlayer, counts, clockLeft, retime, waveDelays } from "./rules.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope, many } from "../../i18n.js";
const { t, msg } = scope("chainpop");

// Out of the game, and if it was on time, marked so the strip can say so.
function knockOut(g, seat, now, flagged) {
  const next = removePlayer(g, seat);
  if (next === g) return null;
  if (flagged) { next.players[seat].flagged = true; next.clock.left[seat] = 0; }
  return retime(g, next, null, now, now);
}

export default {
  id: "chainpop",
  name: "Cocó Wars",
  category: "board",
  emoji: "🫧",
  // One of its own blobs, three dots from popping.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#e8473f"/>
    <path d="M2.4 19.5a14 14 0 0 0 27.2 0 16 16 0 0 1-27.2 0z" fill="rgb(0 0 0 / .18)"/>
    <circle cx="16" cy="10" r="3" fill="#fff"/><circle cx="10.5" cy="19" r="3" fill="#fff"/><circle cx="21.5" cy="19" r="3" fill="#fff"/></svg>`,
  stillBoard: true,  // a grid of blobs reads the same from every side
  tagline: "Grow blobs, pop chains, take the board.",
  minPlayers: 2,
  maxPlayers: 12,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Your first move drops a blob on <b>any empty square</b>. After that, every move adds a dot to <b>one of your own blobs</b>.",
    "A blob that reaches the pop count <b>bursts</b>, throwing a dot to each neighbouring square and taking it over. Bursts chain.",
    "Lose all your blobs and you're out. The <b>last player standing</b> wins.",
    "Three or more players on an <b>Auto</b> board: when someone goes out, the board <b>shrinks</b> to the size for the players left. It loses the edges with the fewest dots, and never knocks anyone out.",
    "With a clock on, running out of time knocks you out.",
    ...OPENERS.map(r => `<b>${r.type[0].toUpperCase() + r.type.slice(1)}</b>: ${r.hint.k}`),
    ...MODS.map(m => `${m.icon} <b>${m.name}</b> (modifier): ${m.hint}`),
  ],
  settings: SETTINGS,
  newGame(players, settings, now) {
    const g = newGame(players, settings);
    if (g.clock) g.clock.turnAt = now;
    return g;
  },
  // The next player's clock starts once this move's chain reaction has finished animating.
  act(g, seat, a, now) {
    if (!a || seat !== g.turn) return null;
    if (g.clock && clockLeft(g, seat, now) <= 0) return null;
    if (a.type !== "pop") { const s = opener(g, a.type); return s && retime(g, s, seat, now, now); }
    const r = play(g, a.cell);
    if (!r) return null;
    return retime(g, r.state, seat, now, now + waveDelays(r.waves).reduce((x, y) => x + y, 0));
  },
  tick: (g, now) => g.clock && g.winner === -1 && clockLeft(g, g.turn, now) <= 0 ? knockOut(g, g.turn, now, true) : null,
  removePlayer: (g, seat, now) => knockOut(g, seat, now, false) || g,
  turnOf: g => g.winner === -1 ? g.turn : -1,
  score: (g, i) => g.players[i].moved ? String(counts(g)[i]) : "–",
  clock: (g, i, now) => g.clock && (!g.players[i].out || g.players[i].flagged) ? clockLeft(g, i, now) : null,
  note: (g, i) => g.players[i].flagged ? t("out of time") : "",
  status(g, ctx) {
    if (g.winner !== -1) return t("Game over");
    const line = turnLine(g, ctx), left = g.mods && g.mods.shrink && g.size - 2 * (g.ring + 1) >= 2 ? g.shrinkAt - g.moves : 0;
    return left ? t("{line} · ⏳ edge falls in {n} {n|move|moves}", { line, n: left }) : line;
  },
  result: g => g.winner === -1 ? null : { winners: g.winner >= 0 ? [g.winner] : [] },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};

function turnLine(g, ctx) {
  const cur = g.players[g.turn], you = ctx.you(g.turn);
  if (!ctx.mine.includes(g.turn)) {
    const out = ctx.mine.length && ctx.mine.every(i => g.players[i].out);
    return out ? t("You're out. Waiting for {name}…", { name: cur.name }) : t("Waiting for {name}…", { name: cur.name });
  }
  const opens = openersFor(g), owner = dropsFor(g);
  const say = (...options) => {
    const what = many(options, t(" or "));
    return you ? t("Your turn: {what}", { what }) : t("{name}'s turn: {what}", { name: cur.name, what });
  };
  if (opens.length && !g.cells.some((_, i) => canPlay(g, i))) return say(...opens.map(r => r.ask));
  if (owner !== g.turn) return say(msg("drop {name}'s first blob on any empty square", { name: g.players[owner].name }));
  const move = !cur.moved ? msg("drop a blob on any empty square") : you ? msg("tap one of your blobs") : msg("tap one of their blobs");
  return say(move, ...opens.map(r => r.word));
}
