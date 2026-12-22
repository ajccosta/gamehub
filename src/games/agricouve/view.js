// Agricoula's board: the shared action spaces and major improvements, one player's farm (SVG, picked
// in the player strip) and a panel with what this device is doing now, goods, the kitchen and the log.
import {
  GOODS, ANIMALS, HOUSE, SPACES, CARDS, MAJORS, VERBS, ROWS, COLS, CELLS, EDGES, HARVESTS, ROUNDS,
  MAX_FENCES, MAX_STABLES, regions, homes, arrange, fits, canTake, allowed, doneProblem, canVerb, cookRate, bakeFood,
  roomCost, stableCost, fenceCost, renovateCost, cardCost, goodsText, need, scoreSheet, stageOf, low,
} from "./rules.js";
import { el } from "../../utils.js";
import { scope, many, who } from "../../i18n.js";

const { t: tx, msg, tr } = scope("agricouve");

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}, text) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};
const C = 100, P = 16; // SVG units per farm space, and the margin around the farm
const cellXY = i => [P + (i % COLS) * C, P + Math.floor(i / COLS) * C];
const edgeEnds = e => {
  const h = e < (ROWS + 1) * COLS;
  const r = h ? Math.floor(e / COLS) : Math.floor((e - (ROWS + 1) * COLS) / (COLS + 1));
  const c = h ? e % COLS : (e - (ROWS + 1) * COLS) % (COLS + 1);
  return h ? [P + c * C, P + r * C, P + (c + 1) * C, P + r * C] : [P + c * C, P + r * C, P + c * C, P + (r + 1) * C];
};
const ROOM_FILL = { wood: "#c49a63", clay: "#d98455", stone: "#a7aeb6" };
// Cell tools: what tapping a farm space does, one per kind of work that happens on a space.
const TOOLS = [
  { verb: "room", label: msg("Room"), cost: (g, s) => roomCost(g, s) },
  { verb: "stable", label: msg("Stable"), cost: (g, s) => stableCost(g, s) },
  { verb: "plow", label: msg("Plow") },
  { verb: "sow", crop: "grain", label: msg("Sow {good}", { good: GOODS.grain.icon }) },
  { verb: "sow", crop: "veg", label: msg("Sow {good}", { good: GOODS.veg.icon }) },
  { verb: "fence", label: msg("Fences") },
];
const toolKey = t => t ? t.verb + (t.crop || "") : "";

let ui = {};
let tool = null;     // the TOOLS entry tapping the farm uses
let picking = null;  // a space with a choice of goods, waiting for the choice
let bakeN = 1;
let key = "";
let current = null;
const redraw = () => view.render(...current);

export const view = {
  mount(stage) {
    tool = picking = null; key = ""; bakeN = 1;
    ui.root = el("div", "ag");
    ui.board = el("div", "ag-board");
    ui.farmBox = el("div", "ag-farmbox");
    ui.farmHead = el("div", "ag-farmhead ui-scale");
    ui.farm = svg("svg", { class: "ag-farm", viewBox: `0 0 ${2 * P + COLS * C} ${2 * P + ROWS * C}`, role: "img" });
    ui.farmBox.append(ui.farmHead, ui.farm);
    ui.side = el("div", "ag-side ui-scale");
    for (const k of ["task", "kitchen", "goods", "log"]) { ui[k] = el("div", "ag-" + k); ui.side.append(ui[k]); }
    ui.right = el("div", "ag-right");
    ui.right.append(ui.farmBox, ui.side);
    ui.root.append(ui.board, ui.right);
    stage.append(ui.root);
  },

  render(g, ctx) {
    current = [g, ctx];
    const myMove = g.phase === "work" && !g.done && ctx.mine.includes(g.turn);
    const k = `${g.round}:${g.turn}:${g.doing ? g.doing.space : ""}:${g.phase}`;
    const fresh = k !== key;
    if (fresh) { key = k; tool = null; picking = null; bakeN = 1; }
    // Who this device is acting for: the player on turn, or at a harvest the first one here still to eat.
    const eater = g.phase === "feed" ? ctx.mine.find(s => !g.players[s].fed) ?? -1 : -1;
    const me = myMove ? g.turn : eater;
    const working = myMove && g.doing;
    if (working) pickTool(g);
    else tool = null;
    // While working, the farm shown is your own; otherwise whoever the strip picks.
    const shown = working ? g.turn : ctx.viewing ?? g.turn;
    ui.root.classList.toggle("picking", myMove && !g.doing);
    // A new step of your own: scroll back to the top, where the spaces (picking) or your farm (working) are.
    if (fresh && me >= 0) for (const e of [ui.root, ...ui.root.children]) e.scrollTop = 0;
    drawBoard(g, ctx, myMove);
    drawFarm(g, ctx, shown, working);
    drawTask(g, ctx, myMove, eater);
    drawKitchen(g, ctx, me);
    drawGoods(g, ctx, shown);
    ui.log.replaceChildren(...g.log.slice(-5).reverse().map(line => el("div", null, tr(line))));
  },
};

function button(text, run, cls = "", disabled = false) {
  const b = el("button", cls, text);
  b.type = "button";
  b.disabled = disabled;
  b.addEventListener("click", run);
  return b;
}
const tap = (node, label, run) => {
  node.classList.add("can");
  node.setAttribute("tabindex", "0");
  node.setAttribute("role", "button");
  node.setAttribute("aria-label", label);
  node.addEventListener("click", run);
  node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); run(); } });
};

// The tools that make sense for this visit; keep the one picked, else the first that can do something.
function toolsFor(g) {
  const can = allowed(g);
  return TOOLS.filter(t => can.includes(t.verb));
}
function pickTool(g) {
  const ts = toolsFor(g), s = g.turn;
  const usable = t => t.verb === "fence" ? canVerb(g, s, "fence") || g.doing.fences.length
    : g.players[s].farm.some((_, at) => VERBS[t.verb].ok(g, s, { at, crop: t.crop }));
  if (tool && ts.some(t => toolKey(t) === toolKey(tool))) return;
  tool = ts.find(usable) || ts[0] || null;
}

// ---- The action spaces and the major improvements -----------------------------------------------
function drawBoard(g, ctx, myMove) {
  const cards = [];
  const space = (id, round) => {
    const S = SPACES[id], sp = g.spaces[id];
    const can = myMove && canTake(g, g.turn, id);
    const b = el(can ? "button" : "div", "ag-space" + (can ? " can" : "") + (sp.who >= 0 ? " taken" : "") + (picking === id ? " on" : ""));
    if (round) b.append(el("span", "ag-round", `${round}${HARVESTS.includes(round) ? " 🌾" : ""}`));
    b.append(el("span", "ag-icon", S.icon), el("b", "ag-name", tr(S.name)));
    const what = S.text ? tr(S.text) : S.pick ? S.pick.map(goodsText).join(tx(" or ")) : S.acc ? tx("{goods} each round", { goods: goodsText(S.gain || S.acc) }) : goodsText(S.gain || {});
    b.append(el("span", "ag-text", what));
    const pile = goodsText(sp.acc);
    if (S.acc) b.append(el("span", "ag-pile", pile || "—"));
    if (sp.who >= 0) {
      const w = el("span", "ag-worker", sp.kid ? "👶" : g.players[sp.who].name.slice(0, 1).toUpperCase());
      w.style.setProperty("--c", g.players[sp.who].color);
      w.title = sp.kid ? tx("{name} and a newborn", { name: g.players[sp.who].name }) : who(g.players[sp.who].name);
      b.append(w);
    }
    if (can) {
      b.type = "button";
      b.setAttribute("aria-label", tx("Take {space}", { space: S.name }));
      b.addEventListener("click", () => {
        if (S.pick) { picking = picking === id ? null : id; redraw(); }
        else ctx.act({ type: "take", space: id });
      });
    }
    return b;
  };
  const perm = el("div", "ag-spaces");
  for (const id of g.open) if (!SPACES[id].stage) perm.append(space(id));
  cards.push(perm);
  // The round cards, by stage; the ones still face down show only their round.
  const rounds = el("div", "ag-spaces");
  for (let r = 1; r <= ROUNDS; r++) {
    if (r <= g.round) { rounds.append(space(g.rounds[r - 1], r)); continue; }
    const d = el("div", "ag-space later");
    d.append(el("span", "ag-round", `${r}${HARVESTS.includes(r) ? " 🌾" : ""}`), el("span", "ag-text", tx("Stage {n}", { n: stageOf(r) })));
    rounds.append(d);
  }
  cards.push(el("p", "ag-label", tx("Rounds · 🌾 harvest after")), rounds);

  // Major improvements: who has each, and a button to build it when the visit allows.
  const majors = el("div", "ag-majors");
  const building = myMove && g.doing && allowed(g).includes("major");
  for (const id of MAJORS) {
    const c = CARDS[id], owner = g.players.findIndex(p => p.cards.includes(id));
    const ok = building && VERBS.major.ok(g, g.turn, { id }), swap = building && VERBS.major.ok(g, g.turn, { id, swap: true });
    const box = el("div", "ag-major" + (owner >= 0 ? " owned" : "") + (ok || swap ? " can" : ""));
    if (owner >= 0) box.style.setProperty("--c", g.players[owner].color);
    const head = el("div", "ag-major-head");
    head.append(el("span", "ag-icon", c.icon), el("b", null, tr(c.name)), el("span", "ag-pts", `${c.pts}★`));
    box.append(head, el("span", "ag-text", majorText(c)));
    box.append(el("span", "ag-cost", owner >= 0 ? who(g.players[owner].name) : c.swap ? tx("{cost} or a fireplace", { cost: goodsText(c.cost) }) : goodsText(c.cost)));
    if (ok) box.append(button(tx("Build · {cost}", { cost: goodsText(cardCost(g, g.turn, id)) }), () => ctx.act({ type: "work", verb: "major", id }), "small"));
    if (swap) box.append(button(tx("Trade in fireplace"), () => ctx.act({ type: "work", verb: "major", id, swap: true }), "small ghost"));
    majors.append(box);
  }
  cards.push(el("p", "ag-label", tx("Major improvements")), majors);
  ui.board.replaceChildren(...cards);
}
function majorText(c) {
  const parts = [];
  if (c.cook) parts.push(tx("Cook {goods}", { goods: ["veg", ...ANIMALS].map(a => `${GOODS[a].icon}${c.cook[a]}`).join(" ") }));
  if (c.bake) {
    const bake = c.bake.max ? tx("Bake up to {n} 🌾→{food}🍲", { n: c.bake.max, food: c.bake.per }) : tx("Bake 🌾→{food}🍲", { food: c.bake.per });
    parts.push(c.bakeNow ? tx("{bake}, bake on building", { bake }) : bake);
  }
  if (c.craft) { const [k, n] = Object.entries(c.craft)[0]; parts.push(tx("Harvest: 1{good}→{n}🍲", { good: GOODS[k].icon, n })); }
  if (c.bonus) parts.push(tx("End: {goods} = 1/2/3★", { goods: c.bonus.at.join("/") + GOODS[c.bonus.good].icon }));
  if (c === CARDS.well) parts.push(tx("1🍲 on each of the next 5 rounds"));
  return parts.join(" · ");
}

// ---- One player's farm --------------------------------------------------------------------------
function drawFarm(g, ctx, s, working) {
  const p = g.players[s], d = working ? g.doing : null, svgEl = ui.farm;
  const fences = [...p.fences, ...(d ? d.fences : [])], newF = new Set(d ? d.fences : []);
  const reg = regions(fences), fencing = tool && tool.verb === "fence" && working;
  svgEl.replaceChildren();
  svgEl.setAttribute("aria-label", tx("{name}'s farm", { name: p.name }));
  ui.farmHead.replaceChildren();
  const sw = el("span", "swatch"); sw.style.background = p.color;
  ui.farmHead.append(sw, el("b", null, ctx.you(s) ? tx("Your farm") : tx("{name}'s farm", { name: p.name })),
    el("span", "note", [tr(HOUSE[p.house].label), `${p.people}👤`, tx("{n}/{max} fences", { n: p.fences.length, max: MAX_FENCES }),
      tx("{n}/{max} stables", { n: p.farm.filter(c => c.stable).length, max: MAX_STABLES })].join(" · ")));

  // Where the animals are: fill each home with the kind the arrangement gave it.
  const hs = homes({ ...p, fences }), pick = arrange({ ...p, fences }) || hs.map(() => null), left = { ...p.goods }, herd = {};
  hs.forEach((h, k) => {
    const a = pick[k];
    if (!a) return;
    const n = Math.min(h.cap, left[a]); left[a] -= n;
    herd[h.house ? "house" : h.cells[0]] = { a, n, cap: h.cap };
  });
  const firstRoom = p.farm.findIndex(c => c.t === "room"), petRoom = p.farm.findIndex((c, i) => c.t === "room" && i !== firstRoom);

  for (let i = 0; i < CELLS; i++) {
    const c = p.farm[i], [x, y] = cellXY(i), pasture = reg.list[reg.of[i]].closed;
    const gc = svg("g", { class: "ag-cell" });
    const fill = c.t === "room" ? ROOM_FILL[p.house] : c.t === "field" ? "#8b6038" : pasture ? "#77b85a" : "#a9d28a";
    gc.append(svg("rect", { x: x + 4, y: y + 4, width: C - 8, height: C - 8, rx: 12, fill, class: "ag-ground" }));
    if (c.t === "field") for (let k = 1; k < 4; k++) gc.append(svg("line", { x1: x + 14, x2: x + C - 14, y1: y + k * 25, y2: y + k * 25, class: "ag-furrow" }));
    if (c.t === "room") gc.append(svg("path", { d: `M${x + 22},${y + 52} L${x + 50},${y + 26} L${x + 78},${y + 52} L${x + 78},${y + 80} L${x + 22},${y + 80} Z`, class: "ag-hut" }));
    if (i === firstRoom) gc.append(svg("text", { x: x + 50, y: y + 72, class: "ag-big" }, `${p.people}👤`));
    if (i === (petRoom >= 0 ? petRoom : firstRoom) && herd.house) gc.append(svg("text", { x: x + 80, y: y + 28, class: "ag-mid" }, GOODS[herd.house.a].icon));
    if (c.crop) gc.append(svg("text", { x: x + 50, y: y + 62, class: "ag-big crop" }, `${GOODS[c.crop.k].icon}${c.crop.n}`));
    if (c.stable) gc.append(svg("text", { x: x + 20, y: y + 28, class: "ag-mid" }, "🛖"));
    if (herd[i]) {
      const h = herd[i];
      gc.append(svg("text", { x: x + 50, y: y + 64, class: "ag-big" }, `${GOODS[h.a].icon}${h.n}`));
    }
    // Each pasture's room for animals, on its first space.
    if (pasture && reg.list[reg.of[i]].cells[0] === i) {
      const cap = hs.find(h => h.cells[0] === i && !h.house);
      if (cap) gc.append(svg("text", { x: x + C - 12, y: y + C - 12, class: "ag-cap" }, `≤${cap.cap}`));
    }
    // Tapping a space: whatever the tool does there.
    if (working && tool) {
      const ok = fencing ? true : VERBS[tool.verb].ok(g, s, { at: i, crop: tool.crop });
      if (ok) {
        const hit = svg("rect", { x: x + 4, y: y + 4, width: C - 8, height: C - 8, rx: 12, class: fencing ? "ag-hit soft" : "ag-hit" });
        gc.append(hit);
        tap(gc, fencing ? tx("Fence this space in") : tx("{tool} here", { tool: tool.label }),
          () => ctx.act(fencing ? { type: "enclose", at: i } : { type: "work", verb: tool.verb, at: i, crop: tool.crop }));
      }
    }
    svgEl.append(gc);
  }

  // Fences on top: built ones solid, this visit's dashed; while fencing, every edge is a tap target.
  for (let e = 0; e < EDGES; e++) {
    const [x1, y1, x2, y2] = edgeEnds(e), built = fences.includes(e);
    if (!built && !fencing) continue;
    const ge = svg("g", { class: "ag-edge" + (built ? " built" : "") + (newF.has(e) ? " new" : "") });
    ge.append(svg("line", { x1, y1, x2, y2, class: "ag-edge-hit" }), svg("line", { x1, y1, x2, y2, class: "ag-fence" }));
    if (fencing && !p.fences.includes(e)) tap(ge, newF.has(e) ? tx("Take this fence back") : tx("Put a fence here"), () => ctx.act({ type: "fence", e }));
    svgEl.append(ge);
  }
}

// ---- What this device is doing now --------------------------------------------------------------
function drawTask(g, ctx, myMove, eater) {
  const box = ui.task;
  box.replaceChildren();
  const add = (...n) => box.append(...n);
  if (g.done) { box.hidden = true; return; }

  if (g.phase === "feed") {
    if (eater < 0) { add(el("p", "note", tx("Waiting for {names} to feed their families.", { names: many(g.players.filter(p => !p.fed).map(p => p.name)) }))); box.hidden = false; return; }
    const p = g.players[eater], want = need(p), short = Math.max(0, want - p.goods.food);
    const people = p.babies ? tx("{n} {n|person|persons}, {b} newborn", { n: p.people, b: p.babies }) : tx("{n} {n|person|persons}", { n: p.people });
    add(el("p", "ag-ask", ctx.you(eater) ? tx("Harvest: your family eats {n} 🍲 ({people}). You have {food}.", { n: want, people, food: p.goods.food })
      : tx("Harvest: {name}'s family eats {n} 🍲 ({people}). You have {food}.", { name: p.name, n: want, people, food: p.goods.food })));
    const crafts = p.cards.filter(id => CARDS[id].craft && !p.crafted.includes(id));
    if (crafts.length) {
      const row = el("div", "ag-row");
      for (const id of crafts) {
        const [k, n] = Object.entries(CARDS[id].craft)[0];
        row.append(button(`${CARDS[id].icon} 1${GOODS[k].icon} → ${n}🍲`, () => ctx.act({ type: "craft", id }, eater), "ghost small", !p.goods[k]));
      }
      add(row);
    }
    if (short) add(el("p", "note", tx("Short by {n}: cook something below, or take {n} {n|begging card|begging cards} (−{pts} points).", { n: short, pts: 3 * short })));
    add(button(short ? tx("Feed and beg for {n}", { n: short }) : tx("Feed ({n} 🍲)", { n: want }), () => ctx.act({ type: "feed" }, eater), short ? "danger ghost" : "", !fits(p)));
    box.hidden = false;
    return;
  }
  if (!myMove) { box.hidden = true; return; }
  box.hidden = false;
  const s = g.turn, p = g.players[s];

  if (!g.doing) {
    if (picking) {
      const S = SPACES[picking], row = el("div", "ag-row");
      add(el("p", "ag-ask", tx("{space}: take which?", { space: S.name })));
      S.pick.forEach((o, k) => row.append(button(goodsText(o), () => ctx.act({ type: "take", space: picking, pick: k }), "ghost small",
        Object.entries(o).some(([r, n]) => n < 0 && p.goods[r] < -n))));
      row.append(button(tx("Cancel"), () => { picking = null; redraw(); }, "ghost small"));
      add(row);
    } else add(el("p", "ag-ask", tx("Pick an action space for one of your {n} {n|worker|workers} left.", { n: p.left })));
    return;
  }

  const d = g.doing, S = SPACES[d.space], can = allowed(g);
  add(el("p", "ag-ask", `${S.icon} ${tr(S.name)}${S.text ? ": " + low(S.text) : ""}`));
  const ts = toolsFor(g);
  if (ts.length) {
    const row = el("div", "ag-tools");
    for (const t of ts) {
      const on = toolKey(t) === toolKey(tool), cost = t.cost ? goodsText(t.cost(g, s)) : t.crop ? tx("{n} left", { n: p.goods[t.crop] }) : "";
      const b = button("", () => { tool = t; redraw(); }, "tool" + (on ? " on" : ""));
      b.setAttribute("aria-pressed", on);
      b.append(el("span", "tool-name", tr(t.label)));
      if (cost) b.append(el("span", "tool-cost", cost));
      row.append(b);
    }
    add(row);
  }
  if (tool && tool.verb === "fence") {
    const n = d.fences.length;
    add(el("p", "note", tx("Tap a space to fence it in, tap a fence to add or take it back. {n} {n|new fence|new fences} = {cost} (you have {wood}🪵), {left} left.",
      { n, cost: goodsText(fenceCost(g, s, n)) || "0🪵", wood: p.goods.wood, left: MAX_FENCES - p.fences.length - n })));
  } else if (tool) add(el("p", "note", tx("Tap a lit space on your farm: {tool}.", { tool: low(tool.label) })));
  if (can.includes("renovate")) add(button(tx("Renovate to {house} · {cost}", { house: HOUSE[p.house].next ? low(HOUSE[HOUSE[p.house].next].label) : "—", cost: goodsText(renovateCost(g, s)) }),
    () => ctx.act({ type: "work", verb: "renovate" }), "", !canVerb(g, s, "renovate")));
  if (can.includes("major") && !(SPACES[d.space].first === "major" && d.used.major)) add(el("p", "note", tx("Build a major improvement from the list with the action spaces.")));
  if (can.includes("bake")) {
    const max = p.goods.grain, row = el("div", "ag-row");
    bakeN = Math.max(1, Math.min(bakeN, max));
    if (!max || !bakeFood(p, 1)) row.append(el("span", "note", p.cards.some(id => CARDS[id].bake) ? tx("No grain to bake.") : tx("Baking needs a fireplace, hearth or oven.")));
    else {
      row.append(button("−", () => { bakeN--; redraw(); }, "ghost small", bakeN <= 1), el("b", "ag-count", `${bakeN}🌾`),
        button("+", () => { bakeN++; redraw(); }, "ghost small", bakeN >= max),
        button(tx("Bake → {n}🍲", { n: bakeFood(p, bakeN) }), () => ctx.act({ type: "work", verb: "bake", n: bakeN }), "small"));
    }
    add(row);
  }
  const problem = doneProblem(g), row = el("div", "ag-row");
  row.append(button(tx("Done"), () => ctx.act({ type: "done" }), "", !!problem), button(tx("Undo"), () => ctx.act({ type: "undo" }), "ghost small"));
  add(row);
  if (problem) add(el("p", "ag-problem", tr(problem)));
}

// ---- Cooking: any time on your turn or at a harvest; letting animals go when there's no room ------
function drawKitchen(g, ctx, me) {
  const box = ui.kitchen;
  box.replaceChildren();
  box.hidden = me < 0 || g.done;
  if (box.hidden) return;
  const p = g.players[me], row = el("div", "ag-row");
  for (const k of ["grain", "veg", ...ANIMALS]) {
    const r = cookRate(p, k);
    if (r && p.goods[k]) row.append(button(`${GOODS[k].icon} → ${r}🍲`, () => ctx.act({ type: "cook", good: k }, me), "ghost small"));
  }
  box.append(el("p", "ag-label", tx("Kitchen")));
  if (row.childElementCount) box.append(row);
  else box.append(el("p", "note", tx("Nothing to cook. Grain and vegetables are 1🍲 raw; animals need a fireplace or hearth.")));
  if (!fits(p)) {
    const over = el("div", "ag-row");
    box.append(el("p", "ag-problem", tx("Your animals don't all fit: cook some, or let some go.")));
    for (const a of ANIMALS) if (p.goods[a]) over.append(button(tx("Let a {animal} go", { animal: GOODS[a].icon }), () => ctx.act({ type: "release", animal: a }, me), "ghost small danger"));
    box.append(over);
  }
}

// ---- Goods and score of the farm shown ----------------------------------------------------------
function drawGoods(g, ctx, s) {
  const p = g.players[s], box = ui.goods;
  box.replaceChildren(el("p", "ag-label", ctx.you(s) ? tx("Your goods") : tx("{name}'s goods", { name: p.name })));
  const row = el("div", "ag-chips");
  for (const [k, G] of Object.entries(GOODS)) {
    const c = el("span", "ag-chip" + (p.goods[k] ? "" : " none"), `${G.icon} ${p.goods[k]}`);
    c.title = tr(G.label);
    row.append(c);
  }
  if (p.begging) row.append(el("span", "ag-chip bad", `🥺 ${p.begging}`));
  box.append(row);
  if (p.cards.length) box.append(el("p", "note", p.cards.map(id => `${CARDS[id].icon} ${tr(CARDS[id].name)}`).join(" · ")));
  const future = Object.entries(p.future).map(([r, n]) => tx("round {r}: {n}🍲", { r: Number(r), n }));
  if (future.length) box.append(el("p", "note", tx("Coming: {list}", { list: future.join(", ") })));
  const sheet = scoreSheet(p), det = el("details", "ag-score");
  det.append(el("summary", null, tx("Score now: {n}", { n: sheet.total })));
  const t = el("div", "ag-sheet");
  for (const r of sheet.rows) t.append(el("span", null, `${r.icon} ${tr(r.label)}`), el("span", "n", String(r.n)), el("b", r.pts < 0 ? "bad" : null, (r.pts > 0 ? "+" : "") + r.pts));
  det.append(t);
  box.append(det);
}
