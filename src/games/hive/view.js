// Hive's table: the hive as a map of hex tiles to drag and pinch, and both players' hands beside it.
// Tap a bug in your hand or one of your pieces, then one of the dashed cells. Pieces keep their
// element from turn to turn, so a move slides the tile across and a beetle visibly climbs.
import { BUGS, placeable, placeSpots, moveTargets, parse, top } from "./rules.js";
import { BUG_ART, SIDES, hexPoints, tile } from "./art.js";
import { el } from "../../utils.js";
import { camera } from "../camera.js";
import { scope, who } from "../../i18n.js";

const { t: tx } = scope("hive");

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const R = 50;                 // a tile's circumradius, in map units
const LIFT = 7;               // how far up each level of a stack is drawn
const MOVE_MS = 420;
const xy = k => { const [q, r] = parse(k); return [R * Math.sqrt(3) * (q + r / 2), R * 1.5 * r]; };

let ui = {}, cam = null, ctx = null, cur = null, sel = null, shownSeq = null, pcs = new Map(), animUntil = 0;

export const view = {
  mount(stage) {
    ui = {}; sel = null; shownSeq = null; pcs = new Map(); animUntil = 0;
    const root = el("div", "hv");
    const wrap = el("div", "hv-mapwrap");
    ui.map = svg("svg", { class: "hv-map", role: "img", "aria-label": tx("The hive") });
    ui.marks = svg("g"); ui.pieces = svg("g"); ui.targets = svg("g");
    ui.map.append(ui.marks, ui.pieces, ui.targets);
    ui.zoom = el("div", "hv-zoom");
    wrap.append(ui.map, ui.zoom);
    ui.side = el("div", "hv-side ui-scale");
    root.append(ui.side, wrap);
    stage.append(root);
    cam = camera(ui.map, ui.zoom, { fitMax: 1 });
  },
  render(g, c) {
    ctx = c;
    if (shownSeq !== null && g.seq !== shownSeq) {
      sel = null;
      if (g.last) { animUntil = performance.now() + MOVE_MS; setTimeout(() => ctx.redraw(), MOVE_MS + 20); }
    }
    shownSeq = g.seq; cur = g;
    draw();
  },
  busy: () => performance.now() < animUntil,
};

// This device's player when it has just one: their hand goes at the bottom.
const nearSeat = () => ctx.mine.length === 1 ? ctx.mine[0] : cur.turn;
const live = () => !cur.done && ctx.mine.includes(cur.turn);

function draw() {
  const g = cur;
  drawPieces(g);
  // Where the last piece went, and where it came from.
  ui.marks.replaceChildren();
  if (g.last) for (const [k, cls] of [[g.last.from, "from"], [g.last.to, "to"]]) if (k) {
    const [x, y] = xy(k);
    ui.marks.append(svg("polygon", { points: hexPoints(x, y, R * .97), class: "hv-last " + cls }));
  }
  // Targets for what's selected.
  ui.targets.replaceChildren();
  const spots = !live() || !sel ? [] : sel.bug ? placeSpots(g, g.turn) : moveTargets(g, g.turn, sel.from);
  for (const k of spots) {
    const [x, y] = xy(k), lift = g.board[k] ? g.board[k].length * LIFT : 0;
    const t = svg("polygon", { points: hexPoints(x, y - lift, R * .86), class: "hv-target", tabindex: 0, role: "button",
      "aria-label": sel.bug ? tx("Place here") : tx("Move here") });
    t.style.setProperty("--pc", g.players[g.turn].color);
    const go = () => ctx.act(sel.bug ? { type: "place", bug: sel.bug, to: k } : { type: "move", from: sel.from, to: k });
    t.addEventListener("click", go);
    t.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    ui.targets.append(t);
  }
  cam.show(bounds(g, spots));
  drawSide(g);
}

// One element per piece, kept by id; a piece that just moved or arrived goes last, so it's on top.
function drawPieces(g) {
  const seen = new Set(), moved = g.last && top(g.board, g.last.to);
  const order = Object.entries(g.board).flatMap(([k, st]) => st.map((p, lvl) => [k, p, lvl]))
    .sort((a, b) => a[2] - b[2]);
  for (const [k, p, lvl] of order) {
    const id = p.join("-");
    seen.add(id);
    let e = pcs.get(id);
    const isNew = !e;
    if (isNew) { e = pieceEl(p); pcs.set(id, e); ui.pieces.append(e); }
    else if (moved && moved.join("-") === id && e.dataset.at !== k) ui.pieces.append(e);
    const [x, y] = xy(k);
    e.dataset.at = k;
    e.style.transform = `translate(${x}px, ${y - lvl * LIFT}px)`;
    const st = g.board[k], isTop = lvl === st.length - 1;
    const can = isTop && live() && p[0] === g.turn && moveTargets(g, g.turn, k).length > 0;
    e.classList.toggle("can", can);
    e.classList.toggle("on", !!(sel && sel.from === k && isTop));
    e.classList.toggle("new", isNew && shownSeq !== null && g.last && g.last.to === k);
    e.tabIndex = can ? 0 : -1;
    e.setAttribute("aria-label", lvl ? tx("{name}'s {bug} on top of the hive", { name: g.players[p[0]].name, bug: BUGS[p[1]].name })
      : tx("{name}'s {bug}", { name: g.players[p[0]].name, bug: BUGS[p[1]].name }));
  }
  for (const [id, e] of pcs) if (!seen.has(id)) { e.remove(); pcs.delete(id); }
}

function pieceEl(p) {
  const [seat, bug] = p, s = SIDES[seat];
  const e = svg("g", { class: "hv-pc", role: "button" });
  const inner = svg("g", { class: "hv-in" });
  inner.style.color = s.ink;
  const hex = svg("polygon", { points: hexPoints(0, 0, R * .94), class: "hv-tile", fill: s.fill, stroke: cur.players[seat].color });
  const art = svg("svg", { x: -R * .62, y: -R * .62, width: R * 1.24, height: R * 1.24, viewBox: "0 0 10 10" });
  art.innerHTML = BUG_ART[bug];
  inner.append(hex, art);
  e.append(inner);
  const pick = () => {
    if (!e.classList.contains("can")) return;
    const k = e.dataset.at;
    sel = sel && sel.from === k ? null : { from: k };
    draw();
  };
  e.addEventListener("click", pick);
  e.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pick(); } });
  return e;
}

// Both hands, the other player's on top: what's left of each bug, and the ones you may place now.
function drawSide(g) {
  const near = nearSeat(), seats = [1 - near, near];
  const can = live() ? placeable(g, g.turn) : [];
  ui.side.replaceChildren(...seats.map(seat => {
    const box = el("div", "hv-hand" + (seat === g.turn && !g.done ? " turn" : ""));
    box.style.setProperty("--pc", g.players[seat].color);
    box.append(el("div", "hv-name", who(g.players[seat].name)));
    const row = el("div", "hv-bugs");
    for (const [bug, n] of Object.entries(g.hand[seat])) {
      const b = el("button", "hv-bug ghost");
      b.type = "button";
      b.innerHTML = tile(bug, seat);
      b.append(el("span", "hv-count", n ? "×" + n : ""));
      b.title = tx("{bug}: {n} left", { bug: BUGS[bug].name, n });
      const ok = seat === g.turn && can.includes(bug);
      b.disabled = !ok;
      b.classList.toggle("empty", !n);
      b.classList.toggle("on", !!(sel && sel.bug === bug && ok));
      b.addEventListener("click", () => { sel = sel && sel.bug === bug ? null : { bug }; draw(); });
      row.append(b);
    }
    box.append(row);
    return box;
  }));
  if (live()) {
    const hint = el("p", "hv-hint note", sel ? tx("Tap a dashed cell.") : can.length ? tx("Pick a bug from your hand, or one of your pieces to move it.") : tx("Tap one of your pieces to move it."));
    ui.side.append(hint);
  }
}

function bounds(g, extra) {
  const cells = [...Object.keys(g.board), ...extra];
  if (!cells.length) cells.push("0,0");
  const pts = cells.map(xy), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const pad = R * 2;
  return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
}
