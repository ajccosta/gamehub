// Cascanoite's automatic player, for the home screen's preview (see games/index.js).
import { TILES, spots, homes, threeOf, near, edgeHab } from "./rules.js";

const pickOf = (list, rand) => list[Math.floor(rand() * list.length)];
// How many edges of a tile at k, turned rot, show the habitat the neighbour shows back.
function fit(board, t, k, rot) {
  const cell = { t, rot, w: null };
  return near(k).reduce((a, n, d) => a + (board[n] && edgeHab(cell, d) === edgeHab(board[n], (d + 3) % 6) ? 1 : 0), 0);
}

export function demo(g, rand) {
  if (g.done) return null;
  const seat = g.turn, board = g.players[seat].board;
  if (g.phase === "token") {
    const home = homes(board, g.hold);
    return { seat, action: { type: "token", at: home.length ? pickOf(home, rand) : null } };
  }
  if (threeOf(g) && !g.culled && rand() < 0.5) return { seat, action: { type: "cull" } };
  // A matching pair, favouring a token that has somewhere to go (on the board or on the new tile).
  const slots = [0, 1, 2, 3].filter(i => g.market.tiles[i] !== null && g.market.tokens[i]);
  if (!slots.length) return null;
  const good = slots.filter(i => homes(board, g.market.tokens[i]).length || TILES[g.market.tiles[i]].w.includes(g.market.tokens[i]));
  const i = pickOf(good.length ? good : slots, rand), t = g.market.tiles[i];
  // A spot and a turn that join up the most habitats, ties broken at random.
  let best = null;
  for (const k of spots(board)) for (let rot = 0; rot < 6; rot++) {
    const s = fit(board, t, k, rot) + rand();
    if (!best || s > best.s) best = { s, k, rot };
  }
  const [q, r] = best.k.split(",").map(Number);
  return { seat, action: { type: "take", tile: i, token: i, q, r, rot: best.rot } };
}
