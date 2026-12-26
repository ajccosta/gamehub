// Pandemónio's board: the map, with every city's cubes, stations and pawns, beside (or under, on a tall
// screen) a panel with the tracks, whose turn it is, the actions and everyone's hand. On your turn the
// cities you can reach are ringed: tap one to see the ways there (driving there goes at once). The
// other actions (treat, build, share, cure, end turn) are buttons, each with its picture.
import { legal, turnOf, cubesAt, cityColor, cityName, ROLES, DISEASES, COLOURS, RATE, MAX_OUTBREAKS, COLORS, N } from "./rules.js";
import { HUES, pic, place, land, W, H, SPOTS } from "./art.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t: tx, tr } = scope("pandemonio");
const nameOf = p => esc(who(p.name));

const NS = "http://www.w3.org/2000/svg";
const MOVES = ["drive", "shuttle", "direct", "charter", "fly"];
// How each way of moving reads on its button.
const HOW = {
  drive: () => tx("Drive"),
  shuttle: () => tx("Shuttle (station to station)"),
  direct: a => tx("Fly, spending {city}", { city: cityName(a.to) }),
  charter: (a, g) => tx("Charter, spending {city}", { city: cityName(g.at[g.turn]) }),
  fly: () => tx("Engineer's flight (spends a spare card)"),
};

let root, svg, dyn, side, ctx, G, sel = -1;

const mineNow = g => !g.done && ctx.mine.includes(turnOf(g)) && !(ctx.seats && ctx.seats[turnOf(g)] && ctx.seats[turnOf(g)].ai);
const send = (a, seat) => ctx.act(a, seat);

export const view = {
  mount(stage, c) {
    ctx = c; G = null; sel = -1;
    root = el("div", "pd");
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "pd-map");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = land();
    dyn = document.createElementNS(NS, "g");
    svg.append(dyn);
    side = el("div", "pd-side ui-scale");
    root.append(svg, side);
    stage.append(root);
    svg.addEventListener("click", e => {
      const t = e.target.closest("[data-city]");
      if (!t || !G) return;
      tapCity(+t.dataset.city);
    });
    side.addEventListener("click", e => {
      const b = e.target.closest("[data-act]");
      if (!b || !G) return;
      const a = JSON.parse(b.dataset.act);
      sel = -1;
      send(a, a.t === "discard" ? G.discarder : undefined);
    });
  },
  render(g, c) {
    if (c) ctx = c;
    if (!G || G.turn !== g.turn || G.actions !== g.actions) sel = -1;
    G = g;
    draw();
  },
};

function tapCity(c) {
  if (!mineNow(G)) { sel = sel === c ? -1 : c; return draw(); }
  const ways = legal(G).filter(a => a.to === c && (MOVES.includes(a.t) || a.t === "dispatch"));
  // Driving next door needs no choice.
  const drive = ways.find(a => a.t === "drive");
  if (drive && ways.length === 1) { sel = -1; return send(drive); }
  sel = sel === c ? -1 : c;
  draw();
}

function draw() {
  const g = G, acts = mineNow(g) ? legal(g) : [];
  const reach = new Set(acts.filter(a => MOVES.includes(a.t)).map(a => a.to));
  const hit = new Map(g.infected.map(x => [x.c, x]));
  const out = [];
  // Cities: a dot of the disease's colour, the name under it, the cubes above.
  for (let c = 0; c < N; c++) {
    const [x, y] = SPOTS[c], d = cityColor(c);
    const ring = c === sel ? "sel" : reach.has(c) ? "reach" : "";
    out.push(`<g class="pd-city ${ring}" data-city="${c}">`);
    if (hit.has(c)) out.push(`<circle class="pd-hit${hit.get(c).outbreak ? " burst" : ""}" cx="${x}" cy="${y}" r="5" style="--hue:${HUES[hit.get(c).d]}"/>`);
    out.push(`<circle class="pd-tap" cx="${x}" cy="${y}" r="5.5"/>`);
    if (ring) out.push(`<circle class="pd-ring" cx="${x}" cy="${y}" r="3.6"/>`);
    out.push(`<circle cx="${x}" cy="${y}" r="2" fill="${HUES[d]}" stroke="#fff" stroke-width=".6"/>`);
    out.push(`<text class="pd-name" x="${x}" y="${y + 5.6}">${tr(cityName(c))}</text>`);
    const cubes = [];
    for (let k = 0; k < COLORS; k++) for (let i = 0; i < cubesAt(g, c, k); i++) cubes.push(k);
    cubes.forEach((k, i) => {
      const row = Math.floor(i / 3), col = i % 3, inRow = Math.min(3, cubes.length - row * 3);
      out.push(place("cube", HUES[k], x + (col - (inRow - 1) / 2) * 3.3, y - 4.4 - row * 3.3, 3.6));
    });
    if (g.stations.includes(c)) out.push(place("station", null, x - 4.2, y + .6, 4.4));
    out.push("</g>");
  }
  // Pawns: beside their city, side by side when they share one.
  const here = {};
  g.at.forEach((c, p) => {
    if (g.out[p]) return;
    const k = here[c] = (here[c] || 0) + 1, [x, y] = SPOTS[c];
    out.push(`<g class="pd-pawn${p === g.turn && !g.done ? " now" : ""}">${place("pawn", g.players[p].color, x + 2.2 + k * 2.6, y + .4, 5.2)}</g>`);
  });
  dyn.innerHTML = out.join("");
  side.innerHTML = panel(g, acts);
}

function panel(g, acts) {
  const t = turnOf(g), p = g.turn, h = [];
  // The tracks: outbreaks, infection rate, cures, cubes left, cards left.
  h.push(`<div class="pd-tracks">
    <span title="${tx("Outbreaks ({n} lose)", { n: MAX_OUTBREAKS })}">${pic("outbreak")}<b>${g.outbreaks}</b>/${MAX_OUTBREAKS}</span>
    <span title="${tx("Infection rate: cities infected each turn")}">${pic("rate")}<b>${RATE[g.rate]}</b></span>
    <span title="${tx("Player cards left")}">${pic("card", "#9aa")}<b>${g.pdeck.length}</b></span>
    <span class="pd-cures">${g.cured.map((k, d) => `<i title="${[tx("{disease}: no cure yet", { disease: DISEASES[d] }), tx("{disease}: cured", { disease: DISEASES[d] }), tx("{disease}: eradicated", { disease: DISEASES[d] })][k]}">${pic(["nocure", "cure", "gone"][k], HUES[d])}</i>`).join("")}</span>
    <span class="pd-supply">${g.supply.map((n, d) => `<i title="${tx("{disease} cubes left", { disease: DISEASES[d] })}" class="${n < 6 ? "low" : ""}">${pic("cube", HUES[d])}${n}</i>`).join("")}</span>
  </div>`);
  // Whose turn and what they can do.
  if (g.done) {
    h.push(`<div class="pd-turn ${g.won ? "won" : "lost"}">${g.won ? tx("All four cures found: everyone wins!") : esc(tr(g.why))}</div>`);
  } else if (g.phase === "discard") {
    const q = g.discarder;
    h.push(`<div class="pd-turn">${esc(mineNow(g) ? tx("{name} holds too many cards: tap one to discard", { name: g.players[q].name })
      : tx("{name} holds too many cards: waiting for a discard…", { name: g.players[q].name }))}</div>`);
  } else {
    const role = ROLES[g.roles[p]];
    h.push(`<div class="pd-turn">${pic("pawn", g.players[p].color)}<span>${tx("<b>{name}</b>, {role}: {n} {n|action|actions} left", { name: nameOf(g.players[p]), role: role.name, n: g.actions })}<small>${tr(role.text)}</small></span></div>`);
  }
  if (acts.length && g.phase === "act") h.push(`<div class="pd-acts">${buttons(g, acts)}</div>`);
  else if (sel >= 0) h.push(`<div class="pd-acts"><div class="pd-pick">${cityLine(g, sel)}</div></div>`);
  // Everyone's hand (open in this game), with the role.
  h.push(`<div class="pd-hands">${g.players.map((pl, q) => g.out[q] ? "" : `<div class="pd-hand${q === p && !g.done ? " now" : ""}">
    <div class="pd-who">${pic("pawn", pl.color)}<b>${nameOf(pl)}</b><span title="${esc(tr(ROLES[g.roles[q]].text))}">${tr(ROLES[g.roles[q]].name)}</span><em>${tr(cityName(g.at[q]))}</em></div>
    <div class="pd-cards">${g.hands[q].slice().sort((a, b) => cityColor(a) - cityColor(b) || a - b).map(c => {
      const disc = g.phase === "discard" && q === g.discarder && mineNow(g);
      return `<${disc ? "button" : "span"} class="pd-card" style="--hue:${HUES[cityColor(c)]}"${disc ? ` data-act="${esc(JSON.stringify({ t: "discard", card: c }))}"` : ""}>${esc(tr(cityName(c)))}</${disc ? "button" : "span"}>`;
    }).join("") || `<small>${tx("no cards")}</small>`}</div></div>`).join("")}</div>`);
  if (g.log.length) h.push(`<div class="pd-log">${g.log.slice(-4).map(s => `<div>${esc(tr(s))}</div>`).join("")}</div>`);
  if (t >= 0 && !mineNow(g) && !g.done && g.phase === "act") h.push(`<div class="pd-hint">${tx("Tap a city to see its cubes.")}</div>`);
  return h.join("");
}

// The action buttons: the ways to the selected city first, then everything done where you stand.
function buttons(g, acts) {
  const b = (a, inner, cls = "") => `<button class="pd-btn ${cls}" data-act="${esc(JSON.stringify(a))}">${inner}</button>`, out = [];
  if (sel >= 0) {
    out.push(`<div class="pd-pick">${cityLine(g, sel)}</div>`);
    const ways = acts.filter(a => a.to === sel && MOVES.includes(a.t));
    for (const a of ways) out.push(b(a, `${pic("pawn", g.players[g.turn].color)}${HOW[a.t](a, g)}`, "move"));
    for (const a of acts.filter(a => a.t === "dispatch" && a.to === sel)) out.push(b(a, `${pic("pawn", g.players[a.who].color)}${tx("Send {name} here", { name: nameOf(g.players[a.who]) })}`, "move"));
    if (!ways.length && !out[1]) out.push(`<small>${tx("You can't get there from {city} this action.", { city: cityName(g.at[g.turn]) })}</small>`);
  } else out.push(`<small>${tx("Tap a ringed city to move there.")}</small>`);
  const here = g.at[g.turn];
  for (const a of acts) {
    switch (a.t) {
      case "treat": out.push(b(a, `${pic("cube", HUES[a.d])}${tx("Treat {colour}", { colour: COLOURS[a.d] })}`)); break;
      case "build": out.push(b(a, `${pic("station")}${tx("Build a station")}`)); break;
      case "cure": out.push(b(a, `${pic("cure", HUES[a.d])}${tx("Cure {colour}", { colour: COLOURS[a.d] })}`, "big")); break;
      case "give": out.push(b(a, `${pic("card", HUES[cityColor(a.card)])}${tx("Give {city} to {name}", { city: cityName(a.card), name: nameOf(g.players[a.to]) })}`)); break;
      case "take": out.push(b(a, `${pic("card", HUES[cityColor(a.card)])}${tx("Take {city} from {name}", { city: cityName(a.card), name: nameOf(g.players[a.from]) })}`)); break;
      case "dispatch": if (sel < 0 && a.to === here) out.push(b(a, `${pic("pawn", g.players[a.who].color)}${tx("Bring {name} here", { name: nameOf(g.players[a.who]) })}`)); break;
    }
  }
  out.push(b({ t: "pass" }, g.actions > 1 ? tx("End turn (skip {n} actions)", { n: g.actions }) : tx("End turn"), "end"));
  return out.join("");
}

// A city's name, its cubes and who's there.
function cityLine(g, c) {
  const cubes = [...Array(COLORS).keys()].map(d => cubesAt(g, c, d) ? `${pic("cube", HUES[d])}${cubesAt(g, c, d)}` : "").join("");
  return `<b style="--hue:${HUES[cityColor(c)]}">${esc(tr(cityName(c)))}</b>${g.stations.includes(c) ? pic("station") : ""}${cubes || `<small>${tx("no cubes")}</small>`}`;
}

const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
