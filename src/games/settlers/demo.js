// The home screen's automatic player: settles on rich corners, rolls, robs the leader's hexes,
// builds the best thing it can afford (city, settlement, road toward open land), trades with the
// bank for what it's missing, plays the odd development card, then ends its turn.
import { RES, BUILD, DEV, HEXES, VERTS, EDGES, canPlace, canBuildAny, has, handSize, playable, rate, victims, turnOf, count } from "./rules.js";

const pips = (g, v) => VERTS[v].hexes.reduce((a, h) => a + (g.hexes[h].num ? 6 - Math.abs(7 - g.hexes[h].num) : 0), 0);
const open = (g, v) => !g.towns[v] && !VERTS[v].adj.some(w => g.towns[w]);
const spots = (g, s, kind) => (kind === "road" ? EDGES : VERTS).map((_, i) => i).filter(i => canPlace(g, s, kind, i));

export function demo(g, rand) {
  if (g.winner !== -1) return null;
  const pick = list => list[Math.floor(rand() * list.length)];
  // Of a list, one of the few best by `score`, so games differ but play looks sensible.
  const best = (list, score) => pick(list.slice().sort((a, b) => score(b) - score(a)).slice(0, 3));
  const s = turnOf(g), p = g.players[s], go = action => ({ seat: s, action });
  // A road leading toward an open corner beats one going nowhere.
  const road = () => best(spots(g, s, "road"), e => [EDGES[e].a, EDGES[e].b].some(v => open(g, v)) * 10 + rand());

  switch (g.phase) {
    case "setup":
      return g.setup.v === -1 ? go({ type: "place", v: best(spots(g, s, "settlement"), v => pips(g, v)) }) : go({ type: "road", e: road() });
    case "roll":
      return playable(g, s, "knight") && rand() < 0.5 ? go({ type: "dev", kind: "knight" }) : go({ type: "roll" });
    case "discard": {
      // Give up cards from the biggest piles.
      const hand = { ...p.hand }, give = Object.fromEntries(RES.map(r => [r, 0]));
      for (let n = g.discard[s]; n > 0; n--) { const r = RES.reduce((a, b) => hand[b] > hand[a] ? b : a); hand[r]--; give[r]++; }
      return go({ type: "discard", cards: give });
    }
    case "robber": {
      // Block a hex that pays others and not us, the richer the better.
      const hexes = HEXES.map((_, i) => i).filter(i => i !== g.robber);
      return go({ type: "robber", hex: best(hexes, i => {
        const owners = HEXES[i].v.map(v => g.towns[v]).filter(Boolean).map(t => t.s);
        return owners.includes(s) ? -1 : owners.length * (g.hexes[i].num ? 6 - Math.abs(7 - g.hexes[i].num) : 0) + rand();
      }) });
    }
    case "steal": return go({ type: "steal", from: best(victims(g, s), v => handSize(g.players[v].hand)) });
    case "roads": return go({ type: "build", kind: "road", at: road() });
  }
  // Main phase.
  if (g.offer) return go({ type: "cancel" });
  for (const kind of ["city", "settlement"])
    if (has(p.hand, BUILD[kind].cost) && canBuildAny(g, s, kind)) return go({ type: "build", kind, at: best(spots(g, s, kind), v => pips(g, v)) });
  const settleable = canBuildAny(g, s, "settlement");
  if (has(p.hand, BUILD.road.cost) && count(g, s, "road") < BUILD.road.max && (!settleable || rand() < 0.3)) {
    const e = road();
    if (e !== undefined) return go({ type: "build", kind: "road", at: e });
  }
  if (has(p.hand, BUILD.dev.cost) && g.deck.length && rand() < 0.5) return go({ type: "buy" });
  const card = ["roads", "plenty", "monopoly", "knight"].find(k => playable(g, s, k) && rand() < 0.5);
  if (card) return go({ type: "dev", kind: card, res: pick(RES), res2: pick(RES) });
  // Trade a surplus with the bank toward the next thing worth building.
  const goal = ["city", "settlement", "road"].map(k => BUILD[k].cost)
    .find((cost, i) => canBuildAny(g, s, ["city", "settlement", "road"][i]) && !has(p.hand, cost));
  if (goal) {
    const want = RES.find(r => p.hand[r] < (goal[r] || 0) && g.bank[r]);
    const give = RES.find(r => r !== want && p.hand[r] - (goal[r] || 0) >= rate(g, s, r));
    if (want && give) return go({ type: "bank", give, get: want });
  }
  return go({ type: "end" });
}
