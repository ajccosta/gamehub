// Aldeia's questions about a game that roles.js and rules.js both ask, and its texts. Everything here
// also works on the share of the game one player is sent (redact in rules.js).
import { scope } from "../../i18n.js";

export const { t, msg, tr } = scope("aldeia");
export const nameOf = (g, i) => g.players[i].name;
export const alive = (g, i) => !!g.players[i] && !g.players[i].out;
export const living = g => g.players.map((_, i) => i).filter(i => alive(g, i));
// The living, but not `seat`.
export const others = (g, seat) => living(g).filter(i => i !== seat);
// The next number in [0, 1) from the seed kept in the game, which only the host's device has.
export function roll(g) {
  g.seed = (g.seed + 0x6d2b79f5) >>> 0;
  let x = Math.imul(g.seed ^ (g.seed >>> 15), g.seed | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
export const oneOf = (g, items) => items[Math.floor(roll(g) * items.length)];
// The entries of `counts` ({key: n}) that share the highest count, as numbers.
export function most(counts) {
  const top = Math.max(0, ...Object.values(counts));
  return top ? Object.keys(counts).filter(k => counts[k] === top).map(Number) : [];
}
export const count = items => items.reduce((m, x) => ({ ...m, [x]: (m[x] || 0) + 1 }), {});
