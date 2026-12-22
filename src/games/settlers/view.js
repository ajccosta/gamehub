// The Settlers of Charlatan's board: the island (SVG) and a side panel with dice, your hand, the build
// tools, whatever the current phase asks of you (discard, steal, trade, cards), players and the log.
import {
  RES, RES_INFO, DESERT, BUILD, DEV, HEXES, VERTS, EDGES, edgeMid,
  turnOf, canPlace, canBuildAny, has, handSize, rate, playable, victims, publicVP, hiddenVP,
} from "./rules.js";
import { el } from "../../utils.js";
import { scope, many, who as nameOf } from "../../i18n.js";

const { t: tx, tr: show } = scope("settlers");

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const S = 40; // SVG units per hex radius
const at = p => [p.x * S, p.y * S];
const hexPoints = (x, y, r) => Array.from({ length: 6 }, (_, k) => {
  const a = Math.PI / 180 * (60 * k - 90);
  return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");
const SHAPES = {
  settlement: "M-7,5 L-7,-2 L0,-9 L7,-2 L7,5 Z",
  city: "M-11,7 L-11,-3 L-4,-9 L3,-3 L3,-6 L11,-6 L11,7 Z",
  robber: "M0,-13 a5,5 0 1 1 0.1,0 M-6,-4 q6,-4 12,0 l3,14 h-18 Z",
};
const icons = cost => Object.entries(cost).map(([r, n]) => RES_INFO[r].icon.repeat(n)).join("");
const DICE = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const pips = n => 6 - Math.abs(7 - n);

let ui = {};
// What this device is in the middle of choosing. Cleared whenever the turn or phase moves on.
let tool = null;     // "road" | "settlement" | "city": highlights where it can go
let panel = null;    // "trade" | {card: "plenty"|"monopoly", res: []}
let trade = null;    // {give: {res: n}, get: {res: n}} being put together
let picks = {};      // discard choice per seat
let key = "";
let current = null;
const redraw = () => view.render(...current);
const blank = () => Object.fromEntries(RES.map(r => [r, 0]));

export const view = {
  mount(stage) {
    tool = panel = trade = null; picks = {}; key = "";
    const root = el("div", "st");
    ui.board = svg("svg", { class: "st-board", role: "img", "aria-label": tx("The island") });
    ui.side = el("div", "st-side ui-scale");
    for (const k of ["bar", "task", "hand", "tools", "players", "log"]) { ui[k] = el("div", "st-" + k); ui.side.append(ui[k]); }
    root.append(ui.side, ui.board);
    stage.append(root);
    frame();
  },

  render(g, ctx) {
    current = [g, ctx];
    const k = `${g.turnNo}:${g.phase}:${g.setup.i}`;
    if (k !== key) { key = k; tool = null; panel = null; picks = {}; if (g.phase !== "main") trade = null; }
    const who = turnOf(g), myMove = g.winner === -1 && ctx.mine.includes(who);
    // Whose cards this device shows: the player on the move if they're here, else this device's own.
    const me = myMove ? who : ctx.mine.includes(g.turn) ? g.turn : ctx.mine[0] ?? -1;
    if (myMove && g.phase === "setup") tool = g.setup.v === -1 ? "settlement" : "road";
    if (myMove && g.phase === "roads") tool = "road";
    if (tool && !(myMove && ["setup", "main", "roads"].includes(g.phase))) tool = null;
    drawBar(g, ctx, myMove);
    drawTask(g, ctx, myMove);
    drawHand(g, ctx, me, myMove);
    drawTools(g, ctx, myMove);
    drawPlayers(g, ctx);
    drawLog(g);
    drawBoard(g, ctx, myMove);
  },
};

// ---- The island ---------------------------------------------------------------------------------
// Fixed parts (sea, frame) once; everything that changes in its own group, redrawn each render.
function frame() {
  const xs = VERTS.map(v => v.x * S), ys = VERTS.map(v => v.y * S), pad = 38;
  const [x0, y0] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  ui.board.setAttribute("viewBox", `${x0} ${y0} ${Math.max(...xs) - x0 + pad} ${Math.max(...ys) - y0 + pad}`);
  ui.layer = svg("g");
  ui.board.append(ui.layer);
}

function drawBoard(g, ctx, myMove) {
  const L = ui.layer, me = g.turn;
  L.replaceChildren();
  const act = a => ctx.act(a);
  const clickable = (node, label, run) => {
    node.classList.add("can");
    node.setAttribute("tabindex", "0");
    node.setAttribute("role", "button");
    node.setAttribute("aria-label", label);
    node.addEventListener("click", run);
    node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); run(); } });
  };

  // Ports first, under the land: a marker out to sea with a line to each corner it serves.
  for (const p of g.ports) {
    const m = edgeMid(p.e), len = Math.hypot(m.x, m.y), [mx, my] = at(m);
    const px = mx + m.x / len * 22, py = my + m.y / len * 22;
    const gp = svg("g", { class: "port" });
    for (const v of [EDGES[p.e].a, EDGES[p.e].b]) gp.append(svg("line", { x1: px, y1: py, x2: VERTS[v].x * S, y2: VERTS[v].y * S }));
    gp.append(svg("circle", { cx: px, cy: py, r: 12, fill: p.res ? RES_INFO[p.res].color : "#f6ecd2" }));
    const t = svg("text", { x: px, y: py + (p.res ? -1 : 3.5) }); t.textContent = p.res ? "2:1" : "3:1";
    gp.append(t);
    if (p.res) { const i = svg("text", { x: px, y: py + 9, class: "port-icon" }); i.textContent = RES_INFO[p.res].icon; gp.append(i); }
    const tip = svg("title"); tip.textContent = p.res ? tx("{res} port: 2 for 1", { res: RES_INFO[p.res].label }) : tx("Port: 3 for 1");
    gp.append(tip);
    L.append(gp);
  }

  const robbing = myMove && g.phase === "robber";
  HEXES.forEach((h, i) => {
    const [x, y] = at(h), t = g.hexes[i], info = t.res ? RES_INFO[t.res] : DESERT;
    const gh = svg("g", { class: "hex" + (i === g.robber ? " robbed" : "") });
    gh.append(svg("polygon", { points: hexPoints(x, y, S - 1.5), fill: info.color, class: "hex-tile" }));
    const ic = svg("text", { x, y: y - 14, class: "hex-icon" }); ic.textContent = info.icon;
    gh.append(ic);
    if (t.num) {
      const red = t.num === 6 || t.num === 8;
      gh.append(svg("circle", { cx: x, cy: y + 8, r: 11.5, class: "token" }));
      const n = svg("text", { x, y: y + 11.5, class: "num" + (red ? " red" : "") }); n.textContent = t.num;
      gh.append(n);
      const k = pips(t.num);
      for (let d = 0; d < k; d++) gh.append(svg("circle", { cx: x + (d - (k - 1) / 2) * 3, cy: y + 15.5, r: 0.9, class: "pip" + (red ? " red" : "") }));
    }
    if (i === g.robber) gh.append(svg("path", { d: SHAPES.robber, transform: `translate(${x - 19},${y + 2}) scale(.9)`, class: "robber" }));
    const land = `${show(info.label)}${t.num ? " " + t.num : ""}`, label = i === g.robber ? tx("{hex}, robber", { hex: land }) : land;
    if (robbing && i !== g.robber) clickable(gh, tx("Move the robber to {hex}", { hex: label }), () => act({ type: "robber", hex: i }));
    else gh.setAttribute("aria-label", label);
    L.append(gh);
  });

  EDGES.forEach((e, i) => {
    const [x1, y1] = at(VERTS[e.a]), [x2, y2] = at(VERTS[e.b]), s = g.roads[i];
    const can = tool === "road" && canPlace(g, me, "road", i);
    if (s === -1 && !can) return;
    const gr = svg("g", { class: "road" + (s !== -1 ? " built" : "") });
    if (s !== -1) gr.style.setProperty("--c", g.players[s].color);
    gr.append(svg("line", { x1, y1, x2, y2, class: "road-hit" }), svg("line", { x1, y1, x2, y2, class: "road-line" }));
    if (can) clickable(gr, tx("Build a road here"), () => act(g.phase === "setup" ? { type: "road", e: i } : { type: "build", kind: "road", at: i }));
    L.append(gr);
  });

  VERTS.forEach((v, i) => {
    const [x, y] = at(v), t = g.towns[i];
    const can = (tool === "settlement" || tool === "city") && canPlace(g, me, tool, i);
    if (!t && !can) return;
    const gv = svg("g", { class: "town" + (t ? " built" : ""), transform: `translate(${x},${y}) scale(1.3)` });
    if (t) {
      gv.style.setProperty("--c", g.players[t.s].color);
      gv.append(svg("path", { d: SHAPES[t.city ? "city" : "settlement"], class: "town-shape" }));
    } else gv.append(svg("circle", { r: 5.5, class: "spot" }));
    if (can) {
      gv.prepend(svg("circle", { r: 11, class: "town-hit" }));
      clickable(gv, tool === "city" ? tx("Upgrade to a city") : tx("Build a settlement here"),
        () => act(g.phase === "setup" ? { type: "place", v: i } : { type: "build", kind: tool, at: i }));
    }
    L.append(gv);
  });
}

// ---- Dice and the main buttons ------------------------------------------------------------------
function drawBar(g, ctx, myMove) {
  const dice = el("div", "st-dice");
  if (g.dice) for (const d of g.dice) dice.append(el("span", "st-die", DICE[d - 1]));
  else dice.append(el("span", "note", g.phase === "setup" ? tx("Setting up") : tx("Not rolled yet")));
  if (g.dice) dice.append(el("b", "st-sum", String(g.dice[0] + g.dice[1])));
  const btns = el("div", "st-btns");
  if (myMove && g.phase === "roll") btns.append(button(tx("Roll"), () => ctx.act({ type: "roll" })));
  if (myMove && g.phase === "main") btns.append(button(tx("End turn"), () => ctx.act({ type: "end" }), "ghost"));
  ui.bar.replaceChildren(dice, btns);
}

function button(text, run, cls = "", disabled = false) {
  const b = el("button", cls, text);
  b.type = "button";
  b.disabled = disabled;
  b.addEventListener("click", run);
  return b;
}

// A row of resource steppers: `counts` is changed in place, `max(r)` caps each, `changed()` redraws.
// `of`: show the cap ("2/3") when it's what you hold.
function steppers(counts, max, changed, of = false) {
  const row = el("div", "st-steps");
  for (const r of RES) {
    const c = el("div", "st-step");
    const minus = button("−", () => { counts[r]--; changed(); }, "ghost small", counts[r] <= 0);
    const plus = button("+", () => { counts[r]++; changed(); }, "ghost small", counts[r] >= max(r));
    minus.setAttribute("aria-label", tx("One less {res}", { res: RES_INFO[r].label }));
    plus.setAttribute("aria-label", tx("One more {res}", { res: RES_INFO[r].label }));
    c.append(minus, el("span", "st-count" + (counts[r] ? " on" : ""), `${RES_INFO[r].icon}${counts[r]}${of ? "/" + max(r) : ""}`), plus);
    row.append(c);
  }
  return row;
}
const cardsText = c => RES.filter(r => c[r]).map(r => `${c[r]}${RES_INFO[r].icon}`).join(" ") || tx("nothing");

// ---- Whatever the phase asks of this device -----------------------------------------------------
function drawTask(g, ctx, myMove) {
  const box = ui.task;
  box.replaceChildren();
  const add = (...n) => box.append(...n);

  // Discarding on a 7: every player here who owes cards picks them, at the same time as everyone else.
  for (const s of ctx.mine) {
    const need = g.phase === "discard" && g.discard[s];
    if (!need) continue;
    const hand = g.players[s].hand, pick = picks[s] = picks[s] || blank(), n = handSize(pick);
    add(el("p", "st-ask", ctx.you(s) ? tx("You have too many cards: discard {n}.", { n: need }) : tx("{name} has too many cards: discard {n}.", { name: g.players[s].name, n: need })),
      steppers(pick, r => hand[r], redraw, true),
      button(n === need ? tx("Discard {n}", { n: need }) : tx("Pick {n} more", { n: need - n }), () => ctx.act({ type: "discard", cards: pick }, s), "", n !== need));
  }
  if (g.phase === "discard" && !ctx.mine.some(s => g.discard[s]))
    add(el("p", "note", tx("Waiting for {names} to discard.", { names: many(Object.keys(g.discard).map(s => g.players[s].name)) })));

  if (myMove && g.phase === "robber") add(el("p", "st-ask", tx("Tap a hex to move the robber there.")));
  if (myMove && g.phase === "steal") {
    add(el("p", "st-ask", tx("Steal a card from:")));
    const row = el("div", "st-row");
    for (const v of victims(g, g.turn)) {
      const b = button(`${nameOf(g.players[v].name)} (${handSize(g.players[v].hand)} 🃏)`, () => ctx.act({ type: "steal", from: v }), "ghost");
      b.style.setProperty("--c", g.players[v].color);
      b.classList.add("who");
      row.append(b);
    }
    add(row);
  }

  // A trade on the table: the offerer sees who's in, everyone else here can answer.
  const o = g.offer;
  if (o && g.phase === "main") {
    const p = g.players[g.turn];
    add(el("p", "st-ask", ctx.you(g.turn)
      ? tx("You offer {give} for {get}", { give: cardsText(o.give), get: cardsText(o.get) })
      : tx("{name} offers {give} for {get}", { name: p.name, give: cardsText(o.give), get: cardsText(o.get) })));
    if (myMove) {
      const row = el("div", "st-row");
      g.players.forEach((q, i) => {
        if (i === g.turn || q.out) return;
        if (o.yes.includes(i)) {
          const b = button(tx("Trade with {name}", { name: q.name }), () => ctx.act({ type: "confirm", with: i }), "who");
          b.style.setProperty("--c", q.color);
          row.append(b);
        } else row.append(el("span", "note", o.no.includes(i) ? tx("{name}: no", { name: q.name }) : `${nameOf(q.name)}: …`));
      });
      row.append(button(tx("Cancel offer"), () => ctx.act({ type: "cancel" }), "ghost small"));
      add(row);
    }
    for (const s of ctx.mine) {
      if (s === g.turn || g.players[s].out) continue;
      const row = el("div", "st-row");
      const name = g.players[s].name, you = ctx.you(s);
      const said = o.yes.includes(s) ? (you ? tx("You (accepted)") : tx("{name} (accepted)", { name }))
        : o.no.includes(s) ? (you ? tx("You (declined)") : tx("{name} (declined)", { name })) : "";
      if (ctx.mine.length > 1 || said) row.append(el("span", "note", said || nameOf(name)));
      row.append(button(tx("Accept"), () => ctx.act({ type: "accept" }, s), "small", o.yes.includes(s) || !has(g.players[s].hand, o.get)),
        button(tx("Decline"), () => ctx.act({ type: "decline" }, s), "ghost small", o.no.includes(s)));
      add(row);
    }
  }

  // Putting a trade together, with the bank or with players.
  if (myMove && g.phase === "main" && panel === "trade" && !o) {
    const hand = g.players[g.turn].hand;
    trade = trade || { give: blank(), get: blank() };
    const give = Object.entries(trade.give).filter(([, n]) => n), get = Object.entries(trade.get).filter(([, n]) => n);
    const bankOk = give.length === 1 && get.length === 1 && give[0][1] === rate(g, g.turn, give[0][0]) && get[0][1] === 1 && g.bank[get[0][0]] > 0;
    add(el("p", "st-ask", tx("You give")), steppers(trade.give, r => hand[r], redraw, true),
      el("p", "st-ask", tx("You get")), steppers(trade.get, () => 19, redraw),
      el("p", "note", tx("Bank rates: {list} for 1", { list: RES.map(r => `${rate(g, g.turn, r)}${RES_INFO[r].icon}`).join(" ") })));
    const row = el("div", "st-row");
    row.append(
      button(tx("Offer to players"), () => { const t = trade; trade = null; panel = null; ctx.act({ type: "offer", give: t.give, get: t.get }); }, "", !give.length || !get.length || RES.some(r => trade.give[r] && trade.get[r])),
      button(tx("Trade with bank"), () => { const [[a]] = give, [[b]] = get; trade = null; ctx.act({ type: "bank", give: a, get: b }); }, "ghost", !bankOk),
      button(tx("Close"), () => { panel = trade = null; redraw(); }, "ghost small"));
    add(row);
  }

  // A card that needs resources picked.
  if (myMove && panel && panel.card) {
    const c = panel, want = c.card === "plenty" ? 2 : 1;
    add(el("p", "st-ask", c.card === "plenty" ? tx("Take two resources: {list}", { list: c.res.map(r => RES_INFO[r].icon).join(" ") }) : tx("Take every card of:")));
    const row = el("div", "st-row");
    for (const r of RES) row.append(button(`${RES_INFO[r].icon} ${show(RES_INFO[r].label)}`, () => {
      c.res.push(r);
      if (c.res.length < want) return redraw();
      panel = null;
      ctx.act({ type: "dev", kind: c.card, res: c.res[0], res2: c.res[1] });
    }, "ghost small", c.card === "plenty" && g.bank[r] <= c.res.filter(x => x === r).length));
    row.append(button(tx("Cancel"), () => { panel = null; redraw(); }, "ghost small"));
    add(row);
  }
  box.hidden = !box.childElementCount;
}

// ---- The hand of whoever this device is showing -------------------------------------------------
function drawHand(g, ctx, me, myMove) {
  ui.hand.replaceChildren();
  ui.hand.hidden = me < 0;
  if (me < 0) return;
  const p = g.players[me];
  ui.hand.append(el("p", "st-label", ctx.you(me) ? tx("Your hand") : tx("{name}'s hand", { name: p.name })));
  const res = el("div", "st-cards");
  for (const r of RES) {
    const c = el("span", "card" + (p.hand[r] ? "" : " none"), `${RES_INFO[r].icon} ${p.hand[r]}`);
    c.style.setProperty("--rc", RES_INFO[r].color);
    c.title = show(RES_INFO[r].label);
    res.append(c);
  }
  ui.hand.append(res);
  if (!p.dev.length) return;
  const devs = el("div", "st-cards");
  const kinds = [...new Set(p.dev.map(d => d.k))];
  for (const k of kinds) {
    const d = DEV[k], n = p.dev.filter(c => c.k === k).length;
    const can = me === g.turn && myMove && playable(g, me, k);
    const b = button(`${d.icon} ${show(d.label)}${n > 1 ? " ×" + n : ""}`, () => {
      if (k === "plenty" || k === "monopoly") { panel = { card: k, res: [] }; redraw(); }
      else ctx.act({ type: "dev", kind: k });
    }, "dev small", !can);
    b.title = show(d.text);
    devs.append(b);
  }
  ui.hand.append(devs);
  const hidden = hiddenVP(g, me);
  if (hidden) ui.hand.append(el("p", "note", tx("{n} hidden {n|point|points} from cards: {total} in all.", { n: hidden, total: publicVP(g, me) + hidden })));
}

// ---- Build tools: pick one and the board shows where it can go ----------------------------------
function drawTools(g, ctx, myMove) {
  ui.tools.replaceChildren();
  ui.tools.hidden = !(myMove && g.phase === "main");
  if (ui.tools.hidden) return;
  const s = g.turn, hand = g.players[s].hand;
  for (const kind of ["road", "settlement", "city"]) {
    const b = BUILD[kind], ok = has(hand, b.cost) && canBuildAny(g, s, kind);
    if (tool === kind && !ok) tool = null;
    const t = button("", () => { tool = tool === kind ? null : kind; redraw(); }, "tool" + (tool === kind ? " on" : ""), !ok);
    t.setAttribute("aria-pressed", tool === kind);
    t.append(el("span", "tool-name", show(b.label)), el("span", "tool-cost", icons(b.cost)));
    ui.tools.append(t);
  }
  const dev = button("", () => ctx.act({ type: "buy" }), "tool", !g.deck.length || !has(hand, BUILD.dev.cost));
  dev.append(el("span", "tool-name", tx("Card ({n})", { n: g.deck.length })), el("span", "tool-cost", icons(BUILD.dev.cost)));
  const tr = button("", () => { panel = panel === "trade" ? null : "trade"; redraw(); }, "tool" + (panel === "trade" ? " on" : ""), !!g.offer || !handSize(hand));
  tr.append(el("span", "tool-name", tx("Trade")), el("span", "tool-cost", "⇄"));
  ui.tools.append(dev, tr);
}

// ---- Everyone at a glance -----------------------------------------------------------------------
function drawPlayers(g, ctx) {
  ui.players.replaceChildren(...g.players.map((p, i) => {
    const row = el("div", "st-player" + (i === g.turn ? " turn" : "") + (p.out ? " out" : ""));
    row.style.setProperty("--c", p.color);
    const badges = [g.longest === i ? "🛤️" : "", g.army === i ? "⚔️" : ""].join("");
    row.append(el("span", "swatch"), el("b", "nm", nameOf(p.name) + (ctx.you(i) ? tx(" (you)") : "")),
      el("span", "vp", `${publicVP(g, i)}${badges ? " " + badges : ""}`));
    const facts = [`${handSize(p.hand)} 🃏`, tx("{n} dev", { n: p.dev.length }), `${p.knights} ⚔️`, tx("road {n}", { n: g.longestLen[i] || 0 })];
    row.append(el("span", "facts note", facts.join(" · ")));
    return row;
  }));
  ui.players.prepend(el("p", "st-label", tx("First to {n} points", { n: g.target })));
}

function drawLog(g) {
  ui.log.replaceChildren(...g.log.slice(-4).map(line => el("div", null, show(line))));
  ui.log.hidden = !g.log.length;
}
