// Ticket to Ribatejo's table: the map (tap a route to claim it) and a panel with the face-up cards,
// your hand and tickets, everyone's carriages and the scores. Hands and tickets show only on the
// device whose seat they are; with several seats on one device (pass and play) they stay hidden until
// that player taps to see them. Wide stage: panel left, map right. Tall stage: map on top.
import { CITIES, ROUTES, TICKETS, CARDS, turnOf, payOptions, network, joined, handSize, stuck } from "./rules.js";
import { CARD, GREY, W, H, land, slot, cardSvg, ticketPic } from "./art.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t: say, tr } = scope("ribatejo");

const SLOT_H = 6.5, GAP = 1.6, CITY_R = 5.5, TWIN = 4;

let root, map, routesEl, citiesEl, side, ctx, G;
let picked = -1, keep = new Set(), keepFor = null, shownTo = -1, focus = -1;

const svgOf = html => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.innerHTML = html; return s; };
const button = (text, on, cls = "", disabled = false) => { const b = el("button", cls, text); b.disabled = disabled; b.onclick = on; return b; };

// The seat whose cards this device shows: the one choosing or on the move if it's ours, else our first.
function whose(g) {
  const t = turnOf(g);
  if (ctx.mine.includes(t)) return t;
  const choosing = ctx.mine.find(s => g.players[s].offer);
  return choosing !== undefined ? choosing : ctx.mine.length ? ctx.mine[0] : -1;
}
const myMove = g => !g.done && ctx.mine.includes(turnOf(g)) && g.phase === "play";
// With several players on one device, cards stay face down until that player asks to see them.
const hidden = s => ctx.mine.length > 1 && shownTo !== s;

// ---- The map ------------------------------------------------------------------------------------
// Where route r's spaces lie: from city a to city b, shifted sideways for the halves of a double.
function geometry(r) {
  const R = ROUTES[r], A = CITIES[R.a], B = CITIES[R.b];
  const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
  const side = R.twin < 0 ? 0 : R.twin > r ? -TWIN : TWIN;
  return { x: A.x - uy * side, y: A.y + ux * side, ux, uy, d, deg: Math.atan2(dy, dx) * 180 / Math.PI };
}
function drawRoutes(g, me) {
  const mine = myMove(g) && !g.drew && !g.players[me].offer;
  routesEl.innerHTML = ROUTES.map((R, r) => {
    const o = g.routes[r], G2 = geometry(r), span = G2.d - 2 * CITY_R - 2, w = (span - GAP * (R.len - 1)) / R.len;
    const fill = o >= 0 ? g.players[o].color : R.color === "grey" ? GREY : CARD[R.color].fill;
    const can = mine && o < 0 && payOptions(g, me, r).length > 0;
    const cls = ["rj-route", o >= 0 ? "owned" : "", can ? "can" : "", r === picked ? "picked" : "", g.last && g.last.r === r ? "last" : ""].join(" ");
    let spaces = "";
    for (let k = 0; k < R.len; k++) {
      const t = CITY_R + 1 + w / 2 + k * (w + GAP);
      spaces += `<g transform="translate(${(G2.x + G2.ux * t).toFixed(1)} ${(G2.y + G2.uy * t).toFixed(1)}) rotate(${G2.deg.toFixed(1)})">${slot(w, SLOT_H, fill, o >= 0)}</g>`;
    }
    const B = CITIES[R.b];
    return `<g class="${cls}" data-r="${r}"><line class="rj-hit" x1="${G2.x}" y1="${G2.y}" x2="${B.x + G2.x - CITIES[R.a].x}" y2="${B.y + G2.y - CITIES[R.a].y}"/>${spaces}</g>`;
  }).join("");
}
function drawCities(g, me) {
  // The cities of the tickets this device can see: unfinished ones ringed, the focused one bright.
  const ring = new Map();
  if (me >= 0 && !hidden(me)) {
    const net = network(g, me);
    for (const t of [...g.players[me].tickets, ...(g.players[me].offer || [])]) {
      const T = TICKETS[t], k = t === focus ? "focus" : joined(g, me, t, net) ? "done" : "todo";
      for (const c of [T.a, T.b]) if (ring.get(c) !== "focus") ring.set(c, k);
    }
  }
  citiesEl.innerHTML = CITIES.map((c, i) => {
    const anchor = c.x < 60 ? "start" : c.x > 290 ? "end" : "middle", tx = anchor === "start" ? c.x - 5 : anchor === "end" ? c.x + 5 : c.x;
    return `<g class="rj-city ${ring.get(i) || ""}"><circle cx="${c.x}" cy="${c.y}" r="${CITY_R}"/><text x="${tx}" y="${c.y + 14}" text-anchor="${anchor}">${tr(c.name)}</text></g>`;
  }).join("");
}

// ---- The panel ----------------------------------------------------------------------------------
function section(title, ...kids) {
  const s = el("section", "rj-box");
  if (title) s.append(el("h3", "", title));
  s.append(...kids);
  return s;
}
const cardChip = (c, n) => {
  const b = el("span", "rj-card");
  b.innerHTML = cardSvg(c);
  if (n !== undefined) b.append(el("b", "", String(n)));
  b.title = tr(CARD[c].name);
  return b;
};
const ticketRow = (t, state) => {
  const T = TICKETS[t], row = el("div", "rj-ticket " + (state || ""));
  row.append(svgOf(ticketPic), el("span", "", `${tr(CITIES[T.a].name)} – ${tr(CITIES[T.b].name)}`), el("b", "", String(T.value)));
  row.querySelector("svg").setAttribute("viewBox", "-1 -1 42 28");
  row.onpointerenter = () => { focus = t; drawCities(G, whose(G)); };
  row.onpointerleave = () => { focus = -1; drawCities(G, whose(G)); };
  return row;
};

function market(g, me) {
  const can = myMove(g) && turnOf(g) === me && !g.players[me].offer;
  const row = el("div", "rj-market");
  g.faceup.forEach((c, i) => {
    const b = el("button", "rj-take");
    if (c) b.innerHTML = cardSvg(c); else b.append(el("span", "rj-empty"));
    b.title = c ? say("Take {card}", { card: tr(CARD[c].name).toLowerCase() }) : "";
    b.disabled = !can || !c || (c === "loco" && g.drew > 0);
    b.onclick = () => ctx.act({ t: "draw", i });
    row.append(b);
  });
  const deck = el("button", "rj-take rj-deck");
  deck.innerHTML = `<svg viewBox="-1 -1 42 28" aria-hidden="true"><rect width="40" height="26" rx="4" fill="#4b5363" stroke="#000" stroke-opacity=".2"/>
    <rect x="4" y="4" width="32" height="18" rx="2.5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-dasharray="3 2"/></svg>`;
  deck.append(el("b", "", String(g.deck.length + g.discard.length)));
  deck.title = say("Draw from the deck");
  deck.disabled = !can || !(g.deck.length + g.discard.length);
  deck.onclick = () => ctx.act({ t: "draw", i: -1 });
  row.append(deck);
  const box = section(g.drew ? say("Take one more card") : say("Cards"), row);
  if (can && !g.drew) {
    const tk = button(say("Draw tickets ({n})", { n: g.tdeck.length }), () => ctx.act({ t: "tickets" }), "ghost small", !g.tdeck.length);
    const btns = el("div", "rj-btns");
    btns.append(tk);
    if (stuck(g, me)) btns.append(button(say("Pass"), () => ctx.act({ t: "pass" }), "ghost small"));
    box.append(btns);
  }
  return box;
}

// The route picked on the map: its cities, length, and a button per way to pay for it.
function claimBox(g, me) {
  if (picked < 0 || !myMove(g) || g.drew || g.routes[picked] >= 0) { picked = -1; return null; }
  const R = ROUTES[picked], opts = payOptions(g, me, picked);
  const box = section(say("{a} – {b}: {n} {n|carriage|carriages}", { a: CITIES[R.a].name, b: CITIES[R.b].name, n: R.len }));
  const btns = el("div", "rj-btns");
  for (const c of opts) {
    const b = button("", () => { const r = picked; picked = -1; ctx.act({ t: "claim", r, color: c }); }, "small rj-pay");
    b.append(cardChip(c), c === "loco" ? say("Pay locomotives") : say("Pay {card}", { card: tr(CARD[c].name).toLowerCase() }));
    btns.append(b);
  }
  btns.append(button(say("Cancel"), () => { picked = -1; render(); }, "ghost small"));
  box.append(btns);
  return box;
}

function offerBox(g, s) {
  const p = g.players[s];
  if (!p.offer || hidden(s)) return null;
  if (keepFor !== s + ":" + p.offer.join()) { keepFor = s + ":" + p.offer.join(); keep = new Set(p.offer); }
  const min = Math.min(p.offer.length, g.phase === "setup" ? 2 : 1);
  const list = el("div", "rj-tickets");
  for (const t of p.offer) {
    const row = ticketRow(t, keep.has(t) ? "keep" : "drop");
    row.classList.add("pick");
    row.onclick = () => { keep.has(t) ? keep.delete(t) : keep.add(t); render(); };
    list.append(row);
  }
  return section(ctx.mine.length > 1 ? say("{name}: keep at least {n} {n|ticket|tickets}", { name: p.name, n: min })
    : say("Keep at least {n} {n|ticket|tickets}", { n: min }), list,
    button(say("Keep {n}", { n: keep.size }), () => ctx.act({ t: "keep", ids: [...keep] }, s), "", keep.size < min));
}

function handBox(g, s) {
  const p = g.players[s];
  if (hidden(s)) return section(say("{name}'s cards", { name: p.name }), button(say("Show {name}'s cards and tickets", { name: p.name }), () => { shownTo = s; render(); }, "ghost"));
  const cards = el("div", "rj-hand");
  for (const c of CARDS) if (p.hand[c]) cards.append(cardChip(c, p.hand[c]));
  if (!cards.childElementCount) cards.append(el("span", "rj-note", say("No cards")));
  const net = network(g, s), tickets = el("div", "rj-tickets");
  for (const t of p.tickets) tickets.append(ticketRow(t, joined(g, s, t, net) ? "done" : ""));
  const title = ctx.mine.length > 1 || !ctx.you(s) ? say("{name}'s hand", { name: p.name }) : say("Your hand");
  const box = section(title, cards);
  if (p.tickets.length) box.append(tickets);
  if (ctx.mine.length > 1) box.append(button(say("Hide"), () => { shownTo = -1; render(); }, "ghost small"));
  return box;
}

function playersBox(g) {
  const list = el("div", "rj-players");
  g.players.forEach((p, s) => {
    const row = el("div", "rj-player" + (turnOf(g) === s ? " on" : "") + (p.out ? " out" : ""));
    const dot = el("i");
    dot.style.background = p.color;
    const e = g.end && g.end[s];
    row.append(dot, el("span", "rj-name", who(p.name)),
      el("span", "rj-stat", e ? `${e.total}` : `${p.points}`),
      el("span", "rj-stat small", say("{a} {a|carriage|carriages} · {b} {b|card|cards} · {c} {c|ticket|tickets}", { a: p.trains, b: handSize(p), c: p.tickets.length })));
    if (e) row.append(el("div", "rj-sum", say("routes {routes}, tickets {made} ({ok}/{of}), line {line}", { routes: e.routes, made: `${e.made >= 0 ? "+" : ""}${e.made}`,
      ok: e.tickets.filter(x => x.ok).length, of: e.tickets.length, line: `${e.line}${e.bonus ? ` +${e.bonus}` : ""}` })));
    list.append(row);
  });
  const box = section(g.done ? say("Final scores") : g.final >= 0 ? say("Last round") : say("Players"), list);
  if (g.done) {
    // Every player's tickets, now that they can be shown.
    for (const [s, e] of g.end.entries()) {
      if (!e.tickets.length) continue;
      const t = el("div", "rj-tickets");
      for (const x of e.tickets) t.append(ticketRow(x.t, x.ok ? "done" : "missed"));
      box.append(el("h4", "", who(g.players[s].name)), t);
    }
  }
  return box;
}

function logBox(g) {
  const list = el("ol", "rj-log");
  for (const e of g.log.slice(-6).reverse()) list.append(el("li", "", typeof e.text === "string" ? `${who(g.players[e.s].name)} ${e.text}` : tr(e.text)));
  return section("", list);
}

function render() {
  const g = G, me = whose(g);
  drawRoutes(g, me);
  drawCities(g, me);
  side.replaceChildren();
  const parts = [];
  if (!g.done) {
    for (const s of ctx.mine) if (g.players[s].offer && !g.players[s].out) parts.push(offerBox(g, s) || handBox(g, s));
    if (g.phase === "play") { parts.push(claimBox(g, me)); parts.push(market(g, me)); }
    if (me >= 0 && !g.players[me].out && !(g.players[me].offer && hidden(me))) parts.push(handBox(g, me));
  }
  parts.push(playersBox(g), logBox(g));
  side.append(...parts.filter(Boolean));
}

export const view = {
  mount(stage, c) {
    ctx = c; G = null; picked = -1; keepFor = null; shownTo = -1; focus = -1;
    root = el("div", "rj");
    map = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    map.setAttribute("class", "rj-map");
    map.setAttribute("viewBox", `0 0 ${W} ${H}`);
    map.innerHTML = `${land()}<g class="rj-routes"></g><g class="rj-cities"></g>`;
    routesEl = map.querySelector(".rj-routes");
    citiesEl = map.querySelector(".rj-cities");
    side = el("div", "rj-side ui-scale");
    root.append(side, map);
    stage.append(root);
    routesEl.addEventListener("click", e => {
      const g = e.target.closest(".rj-route.can");
      if (!g) return;
      const r = +g.dataset.r, opts = payOptions(G, whose(G), r);
      // One way to pay: claim it at once; several: ask which colour.
      if (opts.length === 1 && picked === r) { picked = -1; ctx.act({ t: "claim", r, color: opts[0] }); return; }
      picked = r;
      render();
    });
  },
  render(g, c) {
    ctx = c;
    if (shownTo >= 0 && !ctx.mine.includes(shownTo)) shownTo = -1;
    // Pass and play: when the move goes to another of this device's players, their cards start hidden.
    if (G && ctx.mine.length > 1 && whose(g) !== whose(G)) shownTo = -1;
    G = g;
    render();
  },
};

