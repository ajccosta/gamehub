// Lissabonne's board: a map of square tiles to drag and pinch, the tile in hand, and what scored.
// Tile art is drawn from the features in rules.js, so every tile kind gets its picture for free.
import { TILES, spots, claimable, key } from "./rules.js";
import { el } from "../../utils.js";
import { camera } from "../camera.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("lissabonne");

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const T = 100; // a tile, in map units

const PUT = {
  city: () => tx("Put a follower on the city"), road: () => tx("Put a follower on the road"),
  cloister: () => tx("Put a follower on the cloister"), field: () => tx("Put a follower on the field"),
};

// ---- Tile art -----------------------------------------------------------------------------------
const CORNER = [[0, 0], [T, 0], [T, T], [0, T]];  // the corner each side (N E S W) starts at, clockwise
const MID = [[T / 2, 0], [T, T / 2], [T / 2, T], [0, T / 2]];
const C = [T / 2, T / 2];
const OUT = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const avg = ps => [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length];
const sidesOf = ft => [0, 1, 2, 3].filter(d => ft.segs.includes(d * 3 + 1));
const segPoint = p => {
  const d = Math.floor(p / 3), q = lerp(CORNER[d], CORNER[(d + 1) % 4], [0.17, 0.5, 0.83][p % 3]);
  return [q[0] - OUT[d][0] * 10, q[1] - OUT[d][1] * 10];
};

// A city: along the tile's edge where it has sides, curving inward across the sides it doesn't.
function cityPath(sides) {
  if (sides.length === 4) return `M0 0H${T}V${T}H0Z`;
  let d = sides.find(s => !sides.includes((s + 3) % 4)), path = `M${CORNER[d]}`;
  for (let i = 0; i < 4;) {
    if (sides.includes(d)) { d = (d + 1) % 4; path += `L${CORNER[d]}`; i++; continue; }
    const run = [];
    while (!sides.includes(d) && i < 4) { run.push(d); d = (d + 1) % 4; i++; }
    let ctl;
    if (run.length === 3) ctl = lerp(MID[(run[0] + 3) % 4], C, 0.9);       // a cap on one side
    else if (run.length === 1) ctl = lerp(MID[run[0]], C, 0.9);            // a field strip on one side
    else { const o = run.reduce((a, e) => [a[0] + OUT[e][0], a[1] + OUT[e][1]], [0, 0]); ctl = [C[0] - o[0] * 15, C[1] - o[1] * 15]; }
    path += `Q${ctl} ${CORNER[d]}`;
  }
  return path + "Z";
}

// Where a feature's follower stands, on the tile as drawn (before turning).
function anchor(tile, f) {
  const ft = tile.features[f];
  if (ft.at) return ft.at;
  if (ft.t === "cloister") return C;
  const sides = sidesOf(ft);
  if (ft.t === "city") return sides.length === 1 ? lerp(MID[sides[0]], C, 0.24) : avg(sides.map(d => MID[d]));
  if (ft.t === "road") {
    if (sides.length === 1) return lerp(MID[sides[0]], C, 0.3);
    const [a, b] = sides.map(d => MID[d]);
    return [0.25 * a[0] + 0.5 * C[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * C[1] + 0.25 * b[1]];
  }
  const ps = ft.segs.map(segPoint), a = avg(ps);
  return lerp(a, C, ps.length >= 4 ? 0.4 : 0.1);
}
const turn = ([x, y], r) => { for (let i = 0; i < r; i++) [x, y] = [T - y, x]; return [x, y]; };

function tileArt(tile) {
  const s = svg("symbol", { id: "lb-" + tile.k, viewBox: `0 0 ${T} ${T}` });
  s.append(svg("rect", { width: T, height: T, class: "lb-field" }));
  const roads = tile.features.filter(f => f.t === "road");
  for (const ft of roads) {
    const [a, b] = sidesOf(ft).map(d => MID[d]);
    const d = b ? `M${a}Q${C} ${b}` : `M${a}L${C}`;
    s.append(svg("path", { d, class: "lb-road-edge" }), svg("path", { d, class: "lb-road" }));
  }
  if (roads.length >= 3) s.append(svg("circle", { cx: C[0], cy: C[1], r: 9, class: "lb-junction" }));
  tile.features.forEach((ft, f) => {
    if (ft.t === "city") {
      s.append(svg("path", { d: cityPath(sidesOf(ft)), class: "lb-city" }));
      if (ft.shield) {
        const [x, y] = anchor(tile, f);
        s.append(svg("path", { d: `M${x + 16},${y - 9}h14v8q0,8 -7,11q-7,-3 -7,-11Z`, class: "lb-shield" }));
      }
    }
    if (ft.t === "cloister") {
      const g = svg("g", { class: "lb-cloister" });
      g.append(svg("rect", { x: 36, y: 46, width: 28, height: 22, class: "lb-wall" }),
        svg("path", { d: "M31,48 L50,31 L69,48 Z", class: "lb-roof" }),
        svg("rect", { x: 46, y: 56, width: 8, height: 12, class: "lb-door" }));
      s.append(g);
    }
  });
  return s;
}
const MEEPLE = "M-3,-11 A5,5 0 1 1 3,-11 L3,-8 L11,-5 L10,0 L5,0 L9,11 L2,11 L0,5 L-2,11 L-9,11 L-5,0 L-10,0 L-11,-5 L-3,-8 Z";
const place = (k, x, y, r) => svg("use", { href: "#lb-" + k, x: x * T, y: y * T, width: T, height: T, transform: `rotate(${90 * r} ${x * T + T / 2} ${y * T + T / 2})` });

// ---- The view -----------------------------------------------------------------------------------
let ui = {}, current = null;
let preview = null, handR = 0, seen = "";      // where this player is trying the tile, and turned how
let cam = null;                                 // pans and zooms the map
const redraw = () => current && view.render(...current);

export const view = {
  mount(stage) {
    preview = null; handR = 0; seen = "";
    const root = el("div", "lb");
    ui.wrap = el("div", "lb-mapwrap");
    ui.map = svg("svg", { class: "lb-map", role: "img", "aria-label": tx("The map") });
    const defs = svg("defs");
    for (const t of Object.values(TILES)) defs.append(tileArt(t));
    ui.layer = svg("g");
    ui.map.append(defs, ui.layer);
    ui.zoom = el("div", "lb-zoom");
    ui.wrap.append(ui.map, ui.zoom);
    const side = el("div", "lb-side ui-scale");
    ui.hand = el("div", "lb-hand");
    ui.log = el("ol", "lb-log");
    side.append(ui.hand, ui.log);
    root.append(side, ui.wrap);
    stage.append(root);
    cam = camera(ui.map, ui.zoom);
  },

  render(g, ctx) {
    current = [g, ctx];
    const mine = !g.done && ctx.mine.includes(g.turn);
    const now = `${Object.keys(g.board).length}:${g.turn}:${g.phase}`;
    if (now !== seen) { seen = now; preview = null; }
    cam.show(bounds(g));
    drawBoard(g, ctx, mine);
    drawHand(g, ctx, mine);
    ui.log.replaceChildren(...g.log.slice(-5).reverse().map(line => el("li", null, tr(line))));
  },
};

function drawBoard(g, ctx, mine) {
  const L = ui.layer;
  L.replaceChildren();
  for (const [at, cell] of Object.entries(g.board)) {
    const [x, y] = at.split(",").map(Number);
    L.append(place(cell.k, x, y, cell.r));
  }
  if (g.placed && g.board[g.placed]) {
    const [x, y] = g.placed.split(",").map(Number);
    L.append(svg("rect", { x: x * T + 2, y: y * T + 2, width: T - 4, height: T - 4, class: "lb-last" }));
  }
  for (const [at, cell] of Object.entries(g.board)) if (cell.m) {
    const [x, y] = at.split(",").map(Number), tile = TILES[cell.k], [ax, ay] = turn(anchor(tile, cell.m.f), cell.r);
    const farmer = tile.features[cell.m.f].t === "field";
    L.append(svg("path", { d: MEEPLE, class: "lb-man", fill: g.players[cell.m.s].color, transform: `translate(${x * T + ax} ${y * T + ay})${farmer ? " rotate(90)" : ""}` }));
  }
  if (mine && g.phase === "place" && g.tile) {
    for (const s of spots(g, g.tile)) {
      const on = preview && preview.x === s.x && preview.y === s.y;
      if (on) L.append(place(g.tile, s.x, s.y, preview.r));
      const r = svg("rect", { x: s.x * T + 3, y: s.y * T + 3, width: T - 6, height: T - 6, class: "lb-spot" + (on ? " on" : ""), tabindex: 0, role: "button",
        "aria-label": on ? tx("Turn the tile") : tx("Try the tile here") });
      const pick = () => {
        if (on) preview.r = s.turns[(s.turns.indexOf(preview.r) + 1) % s.turns.length];
        else preview = { x: s.x, y: s.y, r: s.turns.includes(handR) ? handR : s.turns[0] };
        handR = preview.r;
        redraw();
      };
      r.addEventListener("click", pick);
      r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      L.append(r);
    }
  }
  if (mine && g.phase === "follow") {
    const [x, y] = g.placed.split(",").map(Number), cell = g.board[g.placed], tile = TILES[cell.k];
    for (const f of claimable(g)) {
      const [ax, ay] = turn(anchor(tile, f), cell.r);
      const c = svg("circle", { cx: x * T + ax, cy: y * T + ay, r: 11, class: "lb-target", tabindex: 0, role: "button", "aria-label": PUT[tile.features[f].t]() });
      c.style.setProperty("--c", g.players[g.turn].color);
      const go = () => ctx.act({ type: "follow", f });
      c.addEventListener("click", go);
      c.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      L.append(c);
    }
  }
}

function drawHand(g, ctx, mine) {
  const h = ui.hand;
  h.replaceChildren();
  if (g.done) { h.append(el("p", "note", tx("The tiles have run out."))); return; }
  const p = g.players[g.turn];
  if (g.phase === "follow") {
    h.append(el("p", "lb-hint", mine ? tx("Tap a circle on your tile to put a follower there.") : tx("{name} is deciding on a follower.", { name: p.name })));
    if (mine) { const b = el("button", "ghost", tx("No follower")); b.addEventListener("click", () => ctx.act({ type: "follow", f: -1 })); h.append(b); }
    return;
  }
  const r = preview ? preview.r : handR;
  const pic = svg("svg", { viewBox: `0 0 ${T} ${T}`, class: "lb-tile", role: "img", "aria-label": tx("The tile drawn") });
  pic.append(place(g.tile, 0, 0, r));
  pic.style.setProperty("--c", p.color);
  const row = el("div", "lb-handrow");
  row.append(pic);
  if (mine) {
    const btns = el("div", "lb-btns");
    const rot = el("button", "ghost", tx("Turn ⟳"));
    rot.addEventListener("click", () => {
      if (preview) { const s = spots(g, g.tile).find(s => s.x === preview.x && s.y === preview.y); preview.r = s.turns[(s.turns.indexOf(preview.r) + 1) % s.turns.length]; handR = preview.r; }
      else handR = (handR + 1) % 4;
      redraw();
    });
    const ok = el("button", null, tx("Place"));
    ok.disabled = !preview;
    ok.addEventListener("click", () => { if (preview) ctx.act({ type: "place", ...preview }); });
    btns.append(rot, ok);
    row.append(btns);
  }
  h.append(row, el("p", "lb-hint", mine ? (preview ? tx("Tap the tile on the map to turn it, then Place.") : tx("Tap a glowing square to try the tile there.")) : tx("{name}'s tile", { name: p.name })));
}

// The map's extent with a free square around it, in map units.
function bounds(g) {
  const xs = [], ys = [];
  for (const at of Object.keys(g.board)) { const [x, y] = at.split(",").map(Number); xs.push(x); ys.push(y); }
  return { x0: (Math.min(...xs) - 1) * T, x1: (Math.max(...xs) + 2) * T, y0: (Math.min(...ys) - 1) * T, y1: (Math.max(...ys) + 2) * T };
}
