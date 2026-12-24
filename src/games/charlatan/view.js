// Charlatan's board: dice tray, resources on hand, the island sheet (SVG) and the score track.
import { RES, RES_INFO, BUILDINGS, MAP, KNIGHTS, GOLD_TRADE, MAX_ROLLS, pool, canBuild, canPlace, canRoll, total } from "./rules.js";
import { el } from "../../utils.js";
import { FACES, face } from "./art.js";
import { scope } from "../../i18n.js";

const { t: tx, tr } = scope("charlatan");

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const HEX_R = 40;
const hexPoints = (x, y, r = HEX_R) => Array.from({ length: 6 }, (_, k) => {
  const a = Math.PI / 180 * (60 * k - 90);
  return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");
const SHAPES = {
  settlement: "M-9,6 L-9,-3 L0,-11 L9,-3 L9,6 Z",
  city: "M-13,8 L-13,-3 L-5,-10 L3,-3 L3,-8 L13,-8 L13,8 Z",
};
// An element (button, chip) showing resource faces followed by text.
const withFaces = (node, faces, text = "") => { node.innerHTML = faces.map(r => face(r)).join("") + (text ? " " : ""); node.append(text); return node; };

let root, ui = {};
let choosing = null;  // {type: "trade"} | {type: "knight", k} while picking a resource
let last = null;      // {key, rolls, kept} from the previous render, to animate just the rerolled dice
let current = null;   // [g, ctx] last drawn, so choices that only change this device redraw locally
const redraw = () => view.render(...current);

export const view = {
  mount(stage) {
    choosing = last = null;
    root = el("div", "ch");
    ui.tray = el("div", "ch-tray");
    ui.dice = el("div", "ch-dice");
    ui.ctrl = el("div", "ch-ctrl");
    ui.roll = el("button", null, tx("Roll"));
    ui.end = el("button", "ghost", tx("End turn"));
    ui.ctrl.append(ui.roll, ui.end);
    ui.tray.append(ui.dice, ui.ctrl);
    ui.hand = el("div", "ch-hand");
    ui.map = svg("svg", { viewBox: "20 18 292 186", class: "ch-map", role: "img" });
    ui.scores = el("div", "ch-scores");
    ui.costs = el("div", "ch-costs");
    // Two areas so the stage can lay them out side by side when it's wide (see style.css).
    const side = el("div", "ch-side");
    side.append(ui.tray, ui.hand, ui.scores, ui.costs);
    // Each panel on its own: in a tall stage the side column dissolves and they sit around the map.
    for (const p of side.children) p.classList.add("ui-scale");
    root.append(side, ui.map);
    stage.append(root);
    drawCosts();
  },

  render(g, ctx) {
    current = [g, ctx];
    const t = g.t, myTurn = !g.done && ctx.mine.includes(g.turn);
    if (!myTurn || t.rolls === 0) choosing = null;
    const key = `${g.round}:${g.turn}`;
    const fresh = last && last.key === key && t.rolls > last.rolls;
    ui.dice.replaceChildren(...t.dice.map((d, i) => {
      const b = el("button", "die" + (d ? "" : " blank") + (t.kept[i] && t.rolls < MAX_ROLLS && !t.building ? " kept" : "") + (t.used[i] ? " used" : ""));
      if (d) { b.style.setProperty("--rc", RES_INFO[d].color); b.innerHTML = face(d, { tile: false, cls: "die-face" }); b.title = tr(RES_INFO[d].label); }
      if (fresh && (last.rolls === 0 || !last.kept[i])) b.classList.add("rolling");
      const canKeep = myTurn && t.rolls > 0 && t.rolls < MAX_ROLLS && !t.building && !t.used[i];
      b.disabled = !canKeep;
      b.setAttribute("aria-pressed", t.kept[i]);
      b.setAttribute("aria-label", d ? tr(RES_INFO[d].label) + (t.kept[i] ? tx(", kept") : "") + (t.used[i] ? tx(", spent") : "") : tx("not rolled"));
      b.addEventListener("click", () => ctx.act({ type: "keep", i }));
      return b;
    }));
    last = { key, rolls: t.rolls, kept: t.kept.slice() };

    ui.ctrl.hidden = !myTurn;
    ui.roll.disabled = !canRoll(g);
    ui.roll.textContent = t.rolls === 0 ? tx("Roll") : t.rolls < MAX_ROLLS && !t.building ? tx("Reroll · {n} left", { n: MAX_ROLLS - t.rolls }) : tx("No rolls left");
    ui.roll.onclick = () => ctx.act({ type: "roll" });
    ui.end.disabled = t.rolls === 0;
    ui.end.textContent = t.rolls > 0 && !t.built.length && g.penalty ? tx("End turn ({n})", { n: g.penalty }) : tx("End turn");
    ui.end.onclick = () => ctx.act({ type: "end" });

    drawHand(g, ctx, myTurn);
    // The hub's player strip picks whose island is shown (ctx.viewing).
    const shown = ctx.viewing ?? g.turn;
    drawMap(g, ctx, shown, myTurn && shown === g.turn);
    drawScores(g, shown);
  },
};

function drawHand(g, ctx, myTurn) {
  const t = g.t, p = g.players[g.turn], have = pool(t);
  ui.hand.replaceChildren();
  ui.hand.hidden = t.rolls === 0;
  if (t.rolls === 0) return;
  const res = el("div", "ch-res");
  for (const r of RES) if (have[r]) {
    const c = withFaces(el("span", "res-chip"), [r], String(have[r]));
    c.title = tr(RES_INFO[r].label);
    res.append(c);
  }
  if (!res.childElementCount) res.append(el("span", "note", tx("Nothing left to spend.")));
  const built = t.built.length ? el("span", "ch-built", tx("Built this turn: +{n}", { n: t.built.reduce((a, b) => a + b.points, 0) })) : null;
  ui.hand.append(res);
  if (built) ui.hand.append(built);
  if (!myTurn) return;

  const actions = el("div", "ch-actions");
  const trade = el("button", "ghost small", tx("Trade {n}", { n: GOLD_TRADE }) + " ");
  trade.append(...withFaces(el("span"), ["gold"], "→ 1").childNodes);
  trade.disabled = have.gold < GOLD_TRADE;
  trade.onclick = () => { choosing = choosing && choosing.type === "trade" ? null : { type: "trade" }; redraw(); };
  actions.append(trade);
  KNIGHTS.forEach((k, i) => {
    if (!p.knights[i] || p.knightUsed[i]) return;
    const b = el("button", "ghost small", tx("Knight {n}:", { n: k.value }) + " ");
    b.insertAdjacentHTML("beforeend", face(k.res));
    b.title = k.res ? tx("Use knight {n} as one {res}", { n: k.value, res: RES_INFO[k.res].label }) : tx("Use knight {n} as any resource", { n: k.value });
    b.onclick = () => {
      if (k.res) ctx.act({ type: "knight", k: i });
      else { choosing = choosing && choosing.k === i ? null : { type: "knight", k: i }; redraw(); }
    };
    actions.append(b);
  });
  ui.hand.append(actions);
  if (choosing) {
    const pick = el("div", "ch-pick");
    pick.append(el("span", "note", choosing.type === "trade" ? tx("Trade for:") : tx("Knight becomes:")));
    for (const r of RES) if (r !== "gold") {
      const b = withFaces(el("button", "ghost small"), [r], tr(RES_INFO[r].label));
      b.onclick = () => { const c = choosing; choosing = null; ctx.act(c.type === "trade" ? { type: "trade", res: r } : { type: "knight", k: c.k, res: r }); };
      pick.append(b);
    }
    ui.hand.append(pick);
  }
}

function drawMap(g, ctx, seat, interactive) {
  const p = g.players[seat], m = ui.map, color = p.color;
  m.replaceChildren();
  m.style.setProperty("--c", color);
  m.setAttribute("aria-label", tx("{name}'s island", { name: p.name }));
  const can = (kind, id) => interactive && canBuild(g, kind, id);
  const build = (kind, id) => ctx.act({ type: "build", kind, id });
  const clickable = (node, kind, id, label) => {
    node.setAttribute("aria-label", label);
    if (can(kind, id)) {
      node.classList.add("can");
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "button");
      node.addEventListener("click", () => build(kind, id));
      node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); build(kind, id); } });
    } else if (interactive && canPlace(p, kind, id)) node.classList.add("next");
  };

  // Hexes with their knights.
  MAP.hexes.forEach((h, i) => {
    const gk = svg("g", { class: "hex" + (p.knights[i] ? " built" : "") + (p.knightUsed[i] ? " used" : "") });
    gk.append(svg("polygon", { points: hexPoints(h.x, h.y, HEX_R - 1.5), fill: h.res ? RES_INFO[h.res].color : "url(#any)", class: "hex-tile" }));
    const icon = svg("svg", { x: h.x - 10, y: h.y - 32, width: 20, height: 20, viewBox: "0 0 10 10", class: "hex-icon" });
    icon.innerHTML = FACES[h.res || "any"];
    const shield = svg("g", { class: "knight" });
    shield.append(svg("path", { d: `M${h.x - 10},${h.y - 3} h20 v9 q0,10 -10,14 q-10,-4 -10,-14 Z`, class: "shield" }));
    const v = svg("text", { x: h.x, y: h.y + 11, class: "val" }); v.textContent = KNIGHTS[i].value;
    shield.append(v);
    clickable(shield, "knight", i, tx("Knight {n}", { n: KNIGHTS[i].value }) + (p.knights[i] ? tx(", built") : "") + (p.knightUsed[i] ? tx(", used") : ""));
    gk.append(icon, shield);
    m.append(gk);
  });
  const defs = svg("defs");
  const grad = svg("linearGradient", { id: "any", x1: 0, y1: 0, x2: 1, y2: 1 });
  ["#e8c547", "#9bd46a", "#d0683f"].forEach((c, k) => grad.append(svg("stop", { offset: k / 2, "stop-color": c })));
  defs.append(grad);
  m.prepend(defs);

  // Roads, then the start marker and spots on top.
  MAP.roads.forEach(([a, b], i) => {
    const [x1, y1] = MAP.points[a], [x2, y2] = MAP.points[b];
    const gr = svg("g", { class: "road" + (p.roads[i] ? " built" : "") });
    gr.append(svg("line", { x1, y1, x2, y2, class: "road-hit" }), svg("line", { x1, y1, x2, y2, class: "road-line" }));
    clickable(gr, "road", i, tx("Road {n}", { n: i + 1 }) + (p.roads[i] ? tx(", built") : ""));
    m.append(gr);
  });
  const [sx, sy] = MAP.points[MAP.start];
  m.append(svg("circle", { cx: sx, cy: sy, r: 6, class: "start" }));
  MAP.spots.forEach((s, i) => {
    const [x, y] = MAP.points[s.at];
    const gs = svg("g", { class: `spot ${s.kind}` + (p.spots[i] ? " built" : ""), transform: `translate(${x},${y})` });
    gs.append(svg("path", { d: SHAPES[s.kind], class: "spot-shape" }));
    const v = svg("text", { x: 0, y: s.kind === "city" ? 4.5 : 4, class: "val" }); v.textContent = s.value;
    gs.append(v);
    clickable(gs, "spot", i, `${tr(BUILDINGS[s.kind].label)} ${s.value}` + (p.spots[i] ? tx(", built") : ""));
    m.append(gs);
  });
}

function drawScores(g, seat) {
  const p = g.players[seat];
  ui.scores.style.setProperty("--n", g.rounds + 1);
  ui.scores.replaceChildren(...Array.from({ length: g.rounds }, (_, r) => {
    const s = p.scores[r];
    const c = el("div", "ch-score" + (s === undefined ? "" : s < 0 ? " neg" : s === 0 ? " zero" : ""), s === undefined ? "" : String(s));
    c.title = tx("Round {n}", { n: r + 1 });
    return c;
  }), el("div", "ch-score total", String(total(p))));
}

function drawCosts() {
  ui.costs.replaceChildren(...Object.entries(BUILDINGS).map(([kind, b]) => {
    const row = el("div", "cost");
    const pts = kind === "road" ? tx("1 pt") : kind === "knight" ? tx("1–6 pts") : tx("{list} pts", { list: MAP.spots.filter(s => s.kind === kind).map(s => s.value).join("/") });
    row.append(el("b", null, tr(b.label)), withFaces(el("span", "cost-res"), Object.entries(b.cost).flatMap(([r, n]) => Array(n).fill(r))), el("span", "note cost-pts", pts));
    return row;
  }));
}
