// Agricoula's automatic player, for the home screen's preview (see games/index.js).
import {
  SPACES, VERBS, SIDES, CELLS, ANIMALS, CARDS, SOW, act, canTake, allowed, doneProblem, fits, fenceProblem, fenceCost,
  cookRate, regions, need, turnOf,
} from "./rules.js";

const pickOf = (list, rand) => list[Math.floor(rand() * list.length)];
const cells = Array.from({ length: CELLS }, (_, i) => i);
// Spaces that change the farm, so the preview has something to show.
const SHOWY = { build: 4, farmland: 3, fences: 3, cultivate: 3, sowBake: 3, family: 3, urgent: 2, renovate: 2, major: 2, redevelop: 2,
  sheep: 2, pigs: 2, cattle: 2, animals5: 2 };

// An animal to let go, when they don't all fit: one of the kind there's most of.
const extra = p => ANIMALS.filter(a => p.goods[a] > 0).sort((a, b) => p.goods[b] - p.goods[a])[0];

// Fence one free space in, next to the pastures there are (or anywhere for the first), if wood allows.
function enclose(g, s) {
  const p = g.players[s], d = g.doing;
  if (d.fences.length) return [];
  const { of, list } = regions(p.fences), fenced = new Set(p.fences);
  return cells.filter(i => !p.farm[i].t && !list[of[i]].closed).flatMap(at => {
    const open = SIDES[at].filter(x => !fenced.has(x.e)).map(x => x.e);
    const ok = !fenceProblem(p, [...p.fences, ...open]) && p.goods.wood >= fenceCost(g, s, open.length).wood;
    return ok ? [{ type: "enclose", at }] : [];
  });
}

// The farm work the space on hand still allows, as moves.
function work(g, s, rand) {
  const out = [];
  for (const verb of new Set(allowed(g))) {
    const V = VERBS[verb];
    if (verb === "fence") out.push(...enclose(g, s));
    else if (verb === "sow") for (const crop of Object.keys(SOW)) out.push(...cells.filter(at => V.ok(g, s, { at, crop })).map(at => ({ type: "work", verb, at, crop })));
    else if (verb === "bake") out.push(...[2, 1].filter(n => V.ok(g, s, { n })).slice(0, 1).map(n => ({ type: "work", verb, n })));
    else if (verb === "major") out.push(...g.majors.flatMap(id => [{ id }, { id, swap: true }]).filter(a => V.ok(g, s, a)).map(a => ({ type: "work", verb, ...a })));
    else if (V.cell) out.push(...cells.filter(at => V.ok(g, s, { at })).map(at => ({ type: "work", verb, at })));
    else if (V.ok(g, s, {})) out.push({ type: "work", verb });
  }
  // One stable at a time, now and then: rooms and fields show better.
  const stables = out.filter(a => a.verb === "stable"), rest = out.filter(a => a.verb !== "stable");
  return rest.length && rand() < 0.7 ? rest : rest.concat(stables.slice(0, 1));
}

// A take that leads somewhere: its work can be done, or it needs none.
const useful = (g, s, a, rand) => { const n = act(g, s, a); return n && (!n.doing || work(n, s, rand).length || !doneProblem(n)); };

export function demo(g, rand) {
  if (g.done) return null;
  const seat = turnOf(g), p = g.players[seat], move = action => ({ seat, action });
  if (seat < 0) return null;
  if (g.phase === "feed") {
    if (!fits(p)) return move({ type: "release", animal: extra(p) });
    if (p.goods.food < need(p)) {
      const craft = p.cards.find(id => CARDS[id].craft && !p.crafted.includes(id) && p.goods[Object.keys(CARDS[id].craft)[0]] > 0);
      if (craft) return move({ type: "craft", id: craft });
      const good = ["veg", ...ANIMALS, "grain"].find(k => p.goods[k] > 0 && cookRate(p, k) > 0 && (k !== "grain" || p.goods.grain > 1));
      if (good) return move({ type: "cook", good });
    }
    return move({ type: "feed" });
  }
  if (!g.doing) {
    const takes = Object.keys(g.spaces).filter(id => canTake(g, seat, id))
      .map(space => SPACES[space].pick ? { type: "take", space, pick: SPACES[space].pick.findIndex((_, k) => act(g, seat, { type: "take", space, pick: k })) } : { type: "take", space })
      .filter(a => useful(g, seat, a, rand));
    if (!takes.length) return null;
    let r = rand() * takes.reduce((a, t) => a + (SHOWY[t.space] || 1), 0);
    return move(takes.find(t => (r -= SHOWY[t.space] || 1) < 0) || takes[0]);
  }
  if (!fits(p)) return move(cookRate(p, extra(p)) ? { type: "cook", good: extra(p) } : { type: "release", animal: extra(p) });
  const moves = work(g, seat, rand), started = Object.keys(g.doing.used).length || g.doing.fences.length;
  if (moves.length && (!started || rand() < 0.7)) return move(pickOf(moves, rand));
  if (doneProblem(g)) return move(moves.length ? pickOf(moves, rand) : { type: "undo" });
  return move({ type: "done" });
}
