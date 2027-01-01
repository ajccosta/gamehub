// Quem Sou Eu?'s rules: pure functions over a plain-JSON game. Everyone is dealt a character, the questions are asked
// out loud, and whoever taps first says who won. Nobody is sent their own character (redact) until then.
import { GROUPS } from "./characters.js";
import { shuffle } from "../rabisco/deck.js";
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("quemsoueu");

const picked = st => GROUPS.filter(x => st[x.id]);
// A chip for each group of characters; none picked is all of them.
export const SETTINGS = GROUPS.map((x, i) => ({
  key: x.id, label: x.name.k, group: "Only these characters", def: 0, options: () => [[0, t("Off")], [1, t("On")]],
  summary(v, n, st = {}) {   // one line for them all, on the first
    return i ? "" : picked(st).map(p => tr(p.name)).join(", ") || t("All characters");
  },
}));

// Dealt from a seed of its own that the game doesn't keep: the host's clock is known to all, and would give it away.
const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function newGame(players, settings = {}, now = 0, seed = freshSeed()) {
  const set = readSettings(SETTINGS, settings), groups = picked(set);
  const pool = (groups.length ? groups : GROUPS).flatMap(x => x.list);
  return {
    players: players.map(p => ({ name: p.name, color: p.color })), set,
    chars: shuffle(pool, seed).slice(0, players.length), won: [], done: false,
  };
}

export const active = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);

export function act(g, seat, a) {
  const here = g && !g.done ? active(g) : [];
  if (!here.includes(seat) || !a || a.t !== "won" || !Array.isArray(a.seats)) return null;
  const won = here.filter(i => a.seats.includes(i));
  return won.length && won.length === a.seats.length ? { ...g, won, done: true } : null;
}

export function removePlayer(g, seat) {
  if (g.done || !g.players[seat] || g.players[seat].out) return g;
  const next = { ...g, players: g.players.map((p, i) => i === seat ? { ...p, out: true } : p) };
  return active(next).length < 2 ? { ...next, done: true } : next;
}

// The game as the device playing `seats` may see it, null for a character it may not know: its own players'. A screen
// nobody plays on may be the one everybody is looking at, so it gets none.
export function redact(g, seats) {
  return g.done ? g : { ...g, chars: g.chars.map((c, i) => seats.length && !seats.includes(i) ? c : null) };
}
