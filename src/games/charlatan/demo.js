// The home screen's automatic player: rolls, keeps the dice its next piece needs (and gold) and
// rerolls the rest, builds the best piece it can afford, trades gold or calls on a knight when that
// unlocks a build, then ends the turn.
import { act, canBuild, canPlace, costOf, pointsOf, MAP, KNIGHTS, RES, MAX_ROLLS } from "./rules.js";

const PIECES = [
  ...MAP.spots.map((_, id) => ({ kind: "spot", id })),
  ...KNIGHTS.map((_, id) => ({ kind: "knight", id })),
  ...MAP.roads.map((_, id) => ({ kind: "road", id })),
];
const best = list => list.sort((a, b) => pointsOf(b.kind, b.id) - pointsOf(a.kind, a.id))[0];
const rng = n => 0; // dice are never rolled by the moves we try out below
const builds = g => PIECES.filter(c => canBuild(g, c.kind, c.id));

export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn, t = g.t, p = g.players[seat];
  const move = action => ({ seat, action });
  if (t.rolls === 0) return move({ type: "roll" });

  const now = builds(g);
  if (now.length) return move({ type: "build", ...best(now) });

  // Still rolling: keep what the most valuable placeable piece needs plus gold, reroll the rest.
  if (!t.building && t.rolls < MAX_ROLLS) {
    const target = best(PIECES.filter(c => canPlace(p, c.kind, c.id)));
    const need = { ...(target ? costOf(target.kind, target.id) : {}) };
    const want = t.dice.map(d => d === "gold" || (need[d] > 0 && need[d]-- > 0));
    const flip = want.findIndex((w, i) => w !== t.kept[i]);
    if (flip >= 0 && rand() < 0.9) return move({ type: "keep", i: flip });
    if (want.some(w => !w)) return move({ type: "roll" });
  }

  // Out of rolls: a gold trade or a knight that makes something affordable.
  const helps = [
    ...RES.filter(r => r !== "gold").map(res => ({ type: "trade", res })),
    ...KNIGHTS.flatMap((k, i) => k.res ? [{ type: "knight", k: i }] : RES.filter(r => r !== "gold").map(res => ({ type: "knight", k: i, res }))),
  ].filter(a => { const n = act(g, seat, a, rng); return n && builds(n).length; });
  if (helps.length) return move(helps[Math.floor(rand() * helps.length)]);
  return move({ type: "end" });
}
