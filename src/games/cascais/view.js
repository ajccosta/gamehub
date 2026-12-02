// Cascanoite's board: the landscape picked in the player strip (drag and pinch it), and a panel with the
// market, what this turn asks for, the scoring cards with that landscape's points, and the log.
// Tiles are drawn from rules.js's tables, so a new habitat, animal or card shows up by itself.
import { HABITATS, HAB, ANIMALS, ANIMAL, TILES, spots, homes, threeOf, scores, cardFor, unkey } from "./rules.js";
import { el } from "../../utils.js";
import { camera } from "../camera.js";

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, text) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};
const S = 50, W = Math.sqrt(3) * S;  // hex radius and width, in map units
const center = k => { const [q, r] = unkey(k); return [W * (q + r / 2), 1.5 * S * r]; };
const corner = (i, r = S) => { const a = Math.PI / 180 * (60 * i - 90); return [r * Math.cos(a), r * Math.sin(a)]; };
const poly = (ids, r) => ids.map(i => corner(i, r).map(v => v.toFixed(1)).join(",")).join(" ");
const icon = w => ANIMALS[w].icon;
const tap = (node, label, fn) => {
  node.setAttribute("tabindex", 0); node.setAttribute("role", "button"); node.setAttribute("aria-label", label);
  node.addEventListener("click", fn);
  node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
  return node;
};

// One tile at (x, y), turned rot sixths, with its token if it has one.
function tileArt(t, rot, x, y, w = null) {
  const tile = TILES[t], g = svg("g", { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, class: "cs-tile" });
  const land = svg("g", { transform: `rotate(${60 * rot})` });
  if (tile.h.length === 1) land.append(svg("polygon", { points: poly([0, 1, 2, 3, 4, 5], S - 1), fill: HABITATS[tile.h[0]].color }));
  else land.append(
    svg("polygon", { points: poly([0, 1, 2, 3], S - 1), fill: HABITATS[tile.h[0]].color }),
    svg("polygon", { points: poly([3, 4, 5, 0], S - 1), fill: HABITATS[tile.h[1]].color }));
  land.append(svg("polygon", { points: poly([0, 1, 2, 3, 4, 5], S - 1), class: "cs-edge" }));
  g.append(land);
  if (w) {
    g.append(svg("circle", { r: 24, class: "cs-token" }), svg("text", { y: 1, class: "cs-big" }, icon(w)));
    return g;
  }
  g.append(svg("circle", { r: tile.w.length > 1 ? 27 : 20, class: "cs-slot" }));
  const n = tile.w.length;
  tile.w.forEach((a, i) => {
    const [dx, dy] = n === 1 ? [0, 0] : [Math.cos(2 * Math.PI * i / n - Math.PI / 2) * 13, Math.sin(2 * Math.PI * i / n - Math.PI / 2) * 13];
    g.append(svg("text", { x: dx.toFixed(1), y: (dy + 1).toFixed(1), class: n === 1 ? "cs-one" : "cs-few" }, icon(a)));
  });
  if (tile.key) g.append(svg("text", { y: S * 0.68, class: "cs-nut" }, "🌰"));
  return g;
}

// ---- The view -----------------------------------------------------------------------------------
let ui = {}, current = null, cam = null;
// What this device is choosing: a market pick {tile, token}, where the tile is being tried
// {k, rot}, which tokens are marked for a chestnut swap (or null). Cleared when the turn moves on.
let pick = null, preview = null, wipe = null, seen = "", shown = -1;
const fold = { wild: true, land: true };  // which score sections are open
const redraw = () => current && view.render(...current);

export const view = {
  mount(stage) {
    pick = preview = wipe = null; seen = ""; shown = -1;
    const root = el("div", "cs");
    ui.wrap = el("div", "cs-mapwrap");
    ui.map = svg("svg", { class: "cs-map", role: "img", "aria-label": "The landscape" });
    ui.layer = svg("g");
    ui.map.append(ui.layer);
    ui.whose = el("div", "cs-whose");
    ui.zoom = el("div", "cs-zoom");
    ui.wrap.append(ui.map, ui.whose, ui.zoom);
    const side = el("div", "cs-side ui-scale");
    ui.market = el("div", "cs-market");
    ui.ask = el("div", "cs-ask");
    ui.cards = el("div", "cs-cards");
    ui.log = el("ol", "cs-log");
    side.append(ui.market, ui.ask, ui.cards, ui.log);
    root.append(side, ui.wrap);
    stage.append(root);
    cam = camera(ui.map, ui.zoom, { min: 0.2, max: 2.5, fitMax: 1.1 });
  },

  render(g, ctx) {
    current = [g, ctx];
    const seat = ctx.viewing ?? (g.done ? 0 : g.turn), mine = !g.done && ctx.mine.includes(g.turn);
    const now = `${g.turn}:${g.phase}:${g.players[g.turn].turns}`;
    if (now !== seen) { seen = now; pick = preview = wipe = null; }
    if (seat !== shown) { shown = seat; cam.reset(); }
    const here = mine && seat === g.turn;  // this device moves, on the board shown
    drawBoard(g, ctx, seat, here);
    drawMarket(g, ctx, mine);
    drawAsk(g, ctx, mine, here);
    drawCards(g, seat);
    ui.log.replaceChildren(...g.log.slice(-5).reverse().map(t => el("li", null, t)));
  },
};

function drawBoard(g, ctx, seat, here) {
  const p = g.players[seat], board = p.board, L = ui.layer;
  L.replaceChildren();
  ui.whose.textContent = ctx.you(seat) ? "Your landscape" : `${p.name}'s landscape`;
  ui.whose.style.setProperty("--c", p.color);
  const cells = Object.keys(board);
  for (const k of cells) {
    const c = board[k], [x, y] = center(k);
    L.append(tileArt(c.t, c.rot, x, y, c.w));
  }
  if (g.placed && board[g.placed] && seat === g.turn && g.phase === "token") {
    const [x, y] = center(g.placed);
    L.append(svg("polygon", { points: poly([0, 1, 2, 3, 4, 5], S - 4), transform: `translate(${x} ${y})`, class: "cs-last" }));
  }
  let extent = cells;
  if (here && g.phase === "pick" && pick) {
    const t = g.market.tiles[pick.tile], single = TILES[t].h.length === 1, free = spots(board);
    extent = cells.concat(free);
    for (const k of free) {
      const [x, y] = center(k), on = preview && preview.k === k;
      if (on) L.append(tileArt(t, preview.rot, x, y));
      const h = svg("polygon", { points: poly([0, 1, 2, 3, 4, 5], S - 4), transform: `translate(${x} ${y})`, class: "cs-spot" + (on ? " on" : "") });
      tap(h, on ? "Turn the tile" : "Try the tile here", () => {
        if (on) { if (!single) preview.rot = (preview.rot + 1) % 6; }
        else preview = { k, rot: preview ? preview.rot : 0 };
        redraw();
      });
      L.append(h);
    }
  }
  if (here && g.phase === "token") {
    for (const k of homes(board, g.hold)) {
      const [x, y] = center(k), c = svg("circle", { cx: x, cy: y, r: 30, class: "cs-home" });
      c.style.setProperty("--c", p.color);
      L.append(tap(c, `Put the ${ANIMALS[g.hold].name.toLowerCase()} here`, () => ctx.act({ type: "token", at: k })));
    }
  }
  const pts = extent.map(center), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  cam.show({ x0: Math.min(...xs) - W, x1: Math.max(...xs) + W, y0: Math.min(...ys) - S * 1.6, y1: Math.max(...ys) + S * 1.6 });
}

// The four pairs. Tap a tile or a token to take that pair; with a chestnut, a token from another
// pair can go with the tile instead. While swapping with a chestnut, taps mark tokens.
function drawMarket(g, ctx, mine) {
  const m = ui.market, p = g.players[g.turn];
  m.replaceChildren();
  const picking = mine && g.phase === "pick";
  for (let i = 0; i < 4; i++) {
    const t = g.market.tiles[i], w = g.market.tokens[i], slot = el("div", "cs-pair");
    const tb = el("button", "cs-mtile" + (pick && pick.tile === i ? " on" : ""));
    tb.type = "button";
    if (t !== null) {
      const pic = svg("svg", { viewBox: `${-W / 2 - 2} ${-S - 2} ${W + 4} ${2 * S + 4}`, "aria-hidden": "true" });
      pic.append(tileArt(t, pick && pick.tile === i && preview ? preview.rot : 0, 0, 0));
      tb.append(pic);
      tb.setAttribute("aria-label", `Tile: ${TILES[t].h.map(h => HABITATS[h].name).join(" and ")}, for ${TILES[t].w.map(a => ANIMALS[a].name).join(", ")}`);
    }
    tb.disabled = !picking || t === null || !!wipe;
    tb.addEventListener("click", () => { pick = { tile: i, token: i }; redraw(); });
    const wb = el("button", "cs-mtoken" + (pick && pick.token === i ? " on" : "") + (wipe && wipe.includes(i) ? " marked" : "") + (w ? "" : " gone"), w ? icon(w) : "");
    wb.type = "button";
    if (w) wb.setAttribute("aria-label", ANIMALS[w].name);
    wb.disabled = !picking || !w;
    wb.addEventListener("click", () => {
      if (wipe) wipe = wipe.includes(i) ? wipe.filter(x => x !== i) : [...wipe, i];
      else if (pick && pick.tile !== i && p.nature) pick = { ...pick, token: pick.token === i ? pick.tile : i };
      else pick = { tile: i, token: i };
      redraw();
    });
    slot.append(tb, wb);
    m.append(slot);
  }
}

function drawAsk(g, ctx, mine, here) {
  const a = ui.ask, p = g.players[g.turn];
  a.replaceChildren();
  const btn = (label, fn, cls = null) => { const b = el("button", cls, label); b.type = "button"; b.addEventListener("click", fn); return b; };
  const hint = text => el("p", "cs-hint", text);
  const row = (...kids) => { const r = el("div", "cs-btns"); r.append(...kids.filter(Boolean)); return r; };
  if (g.done) { a.append(hint("Every landscape is finished.")); return; }
  if (!mine) { a.append(hint(`${p.name} is ${g.phase === "pick" ? "choosing from the market" : `placing a ${ANIMALS[g.hold].name.toLowerCase()}`}.`)); return; }
  if (g.phase === "token") {
    const n = homes(p.board, g.hold).length;
    const held = el("div", "cs-held");
    held.append(el("span", "cs-mtoken on", icon(g.hold)),
      hint(!here ? `Show your landscape to place the ${ANIMALS[g.hold].name.toLowerCase()}.` : n ? `Tap a glowing tile to put the ${ANIMALS[g.hold].name.toLowerCase()} there, or put it back.` : `No tile of yours takes a ${ANIMALS[g.hold].name.toLowerCase()}: put it back.`));
    a.append(held, row(btn("Put it back", () => ctx.act({ type: "token", at: null }), "ghost")));
    return;
  }
  if (wipe) {
    a.append(hint(`Tap the tokens to swap, for one 🌰 (you have ${p.nature}).`),
      row(btn("Cancel", () => { wipe = null; redraw(); }, "ghost"),
        Object.assign(btn(`Swap ${wipe.length || ""}`.trim(), () => { const slots = wipe; wipe = null; ctx.act({ type: "wipe", slots }); redraw(); }), { disabled: !wipe.length })));
    return;
  }
  const three = threeOf(g);
  const extras = row(
    three && !g.culled && btn(`Swap the three ${icon(three)}`, () => { pick = preview = null; ctx.act({ type: "cull" }); }, "ghost"),
    p.nature > 0 && btn("Swap tokens (🌰)", () => { wipe = []; pick = preview = null; redraw(); }, "ghost"));
  if (!pick) {
    a.append(hint(p.nature ? "Tap a pair in the market. With a chestnut you can take any tile with any token." : "Tap a pair in the market to take it."));
    if (extras.children.length) a.append(extras);
    return;
  }
  const split = pick.token !== pick.tile, single = TILES[g.market.tiles[pick.tile]].h.length === 1;
  a.append(hint(!here ? "Show your landscape to place the tile."
    : (split ? "Tile and token from different pairs: costs 🌰. " : "") + (preview ? (single ? "Place it here?" : "Tap the tile to turn it, then Place.") : "Tap a glowing hex next to your landscape.")));
  a.append(row(
    btn("Cancel", () => { pick = preview = null; redraw(); }, "ghost"),
    !single && btn("Turn ⟳", () => { if (preview) preview.rot = (preview.rot + 1) % 6; redraw(); }, "ghost"),
    Object.assign(btn("Place", () => {
      if (!preview) return;
      const [q, r] = unkey(preview.k);
      ctx.act({ type: "take", tile: pick.tile, token: pick.token, q, r, rot: preview.rot });
    }), { disabled: !preview || !here })));
  if (extras.children.length) a.append(extras);
}

// The five scoring cards and the habitats, with what the shown landscape scores on each.
function drawCards(g, seat) {
  const s = scores(g)[seat], c = ui.cards;
  const line = (lead, name, pts, title) => {
    const r = el("div", "cs-line");
    if (title) r.title = title;
    r.append(lead, el("span", "cs-name", name), el("b", null, pts));
    return r;
  };
  const head = el("div", "cs-head");
  head.append(el("span", null, `${g.players[seat].name}: ${s.total} points`));
  const cards = el("details", "cs-group");
  const sum = el("summary");
  sum.append(el("span", null, "Wildlife"), el("b", null, String(ANIMAL.reduce((a, w) => a + s.animals[w], 0))));
  cards.append(sum, ...ANIMAL.map(w => {
    const card = cardFor(w, g.cards[w]), r = line(el("span", "cs-ic", icon(w)), `${card.name} (${card.set})`, String(s.animals[w]));
    r.append(el("small", "cs-text", card.text));
    return r;
  }));
  folding(cards, "wild");
  const land = el("details", "cs-group"), lsum = el("summary");
  lsum.append(el("span", null, "Habitats"), el("b", null, String(HAB.reduce((a, h) => a + s.habitats[h] + s.bonus[h], 0))));
  land.append(lsum, ...HAB.map(h => {
    const sw = el("span", "cs-sw"); sw.style.background = HABITATS[h].color;
    return line(sw, `${HABITATS[h].name}: largest ${s.habitats[h]}`, s.bonus[h] ? `${s.habitats[h]}+${s.bonus[h]}` : String(s.habitats[h]));
  }));
  folding(land, "land");
  const nuts = line(el("span", "cs-ic", "🌰"), "Chestnuts", String(s.nature));
  nuts.classList.add("cs-nuts");
  c.replaceChildren(head, cards, land, nuts);
}
const folding = (d, k) => { d.open = fold[k]; d.addEventListener("toggle", () => { fold[k] = d.open; }); };
