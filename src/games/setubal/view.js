// Setúbal's table: a lane per player with their cards in the order they came (numbers, then
// modifiers, action cards and a Second Chance), their total, this round's points and how they stand;
// under it the deck, the discard pile and the Hit / Stay buttons. An action card to hand out lights up
// the lanes it can go to: tap one (or its button).
//
// Each new state is shown from the one on screen: the cards it added deal in one by one, in the order
// they were drawn (g.events). When the move ended a round, the finished round (g.lastRound) stays up
// with each player's gain before the next round is dealt.
import { points, targets, turnOf } from "./rules.js";
import { card, back, cardName } from "./art.js";
import { encode, bustRisk } from "./ai.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t: tx, msg, tr } = scope("setubal");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const DEAL_MS = 240, ROUND_MS = 1700;

// How a row stands, as the lane's badge.
const BADGES = { in: "", stay: msg("Stayed"), frozen: msg("Frozen"), bust: msg("Bust"), seven: msg("Seven!"), out: msg("Left") };

let root, lanes, panel, deckEl, discardEl, info, buttons, ctx, shown = null, queue = [], busy = false, hinted = null;

export const view = {
  mount(stage) {
    shown = null; queue = []; busy = false; hinted = null;
    root = el("div", "sb");
    lanes = el("div", "sb-lanes");
    panel = el("div", "sb-panel ui-scale");
    const piles = el("div", "sb-piles");
    deckEl = el("div", "sb-pile");
    discardEl = el("div", "sb-pile discard");
    piles.append(deckEl, discardEl);
    info = el("div", "sb-info");
    buttons = el("div", "sb-buttons");
    panel.append(piles, info, buttons);
    root.append(lanes, panel);
    stage.append(root);
  },
  render(g, c) { ctx = c; queue.push(g); pump(); },
  busy: () => busy || queue.length > 0,
  hint(action) { hinted = action; if (shown && !busy) draw(shown, shown.rows); },
};

async function pump() {
  if (busy) return;
  busy = true;
  const mount = root, fast = reduced();
  let animated = false;
  try {
    while (queue.length) {
      const g = queue.shift();
      if (shown && g.seq === shown.seq + 1 && g.events && g.events.length) {
        animated = true;
        const ended = g.events.findIndex(e => e.k === "round");
        if (ended >= 0 && g.lastRound) {
          // The finished round first, with what each player gained.
          const n = draw(g, g.lastRound.rows, { from: shown.round === g.lastRound.round ? shown.rows : null, events: g.events.slice(0, ended), gains: g.lastRound.gains });
          await sleep(fast ? 0 : n * DEAL_MS + (g.done ? 400 : ROUND_MS));
          if (mount !== root) return;
          if (!g.done) {
            const m = draw(g, g.rows, { from: null, events: g.events.slice(ended + 1) });
            await sleep(fast ? 0 : m * DEAL_MS + 200);
          }
        } else {
          const n = draw(g, g.rows, { from: shown.rows, events: g.events });
          await sleep(fast ? 0 : n * DEAL_MS + 200);
        }
        if (mount !== root) return;
      }
      shown = g;
      draw(g, g.done && g.lastRound ? g.lastRound.rows : g.rows, g.done && g.lastRound ? { gains: g.lastRound.gains } : {});
    }
  } catch (e) { console.error("setubal view", e); }
  busy = false;
  if (animated) ctx.redraw();
}

// A row's cards as they lie, each [card, extra class].
function cardsOf(r) {
  return [...r.nums.map(c => [c, ""]), ...(r.dup !== null ? [[r.dup, "dup"]] : []), ...r.mods.map(c => [c, ""]),
    ...r.acts.map(c => [c, ""]), ...r.held.map(c => [c, "held"]), ...(r.second ? [["second", ""]] : [])];
}
// The order each new card is dealt in: walks the events and hands each the first card of that kind in
// its player's row that wasn't on the table before (`from`, the rows on screen, or nothing).
function dealOrder(rows, from, events) {
  const fresh = rows.map((r, s) => cardsOf(r).map(([c], i) => ({ c, i, old: from && cardsOf(from[s]).length > i && cardsOf(from[s])[i][0] === c })));
  const order = rows.map(r => cardsOf(r).map(() => -1));
  let k = 0;
  const claim = (s, c) => {
    const f = fresh[s] && fresh[s].find(x => !x.old && x.c === c && order[s][x.i] < 0);
    if (f) order[s][f.i] = k++;
  };
  for (const e of events || []) {
    if (e.k === "draw" && !e.saved) claim(e.seat, e.card);
    else if (e.k === "give") claim(e.to, e.card);
  }
  // Anything left over that's new comes in last.
  fresh.forEach((list, s) => list.forEach(x => { if (!x.old && order[s][x.i] < 0 && from) order[s][x.i] = k++; }));
  return { order, n: k };
}

// Draws `rows` (the state's own, or the round just ended) with g's totals; returns how many cards
// deal in.
function draw(g, rows, { from, events, gains } = {}) {
  const settled = !queue.length;
  const seat = turnOf(g), live = !events && !g.done && ctx.mine.includes(seat);
  const giving = g.choice && !events && !gains ? targets(g, g.choice.card, g.choice.seat) : [];
  const { order, n } = events ? dealOrder(rows, from, events) : { order: rows.map(() => []), n: 0 };
    root.style.setProperty("--rows", rows.length);
  root.style.setProperty("--rows2", Math.ceil(rows.length / 2));
  root.classList.toggle("many", rows.length > 4);

  lanes.replaceChildren(...rows.map((r, s) => {
    const p = g.players[s], lane = el(giving.includes(s) ? "button" : "div", "sb-lane");
    lane.style.setProperty("--pc", p.color);
    lane.classList.toggle("turn", !gains && !events && s === seat);
    lane.classList.toggle("target", giving.includes(s));
    lane.classList.toggle("hint", !!hinted && hinted.type === "give" && Number(hinted.to) === s && giving.includes(s));
    lane.classList.add(r.state);
    if (giving.includes(s)) {
      lane.setAttribute("aria-label", tx("Give {card} to {name}", { card: cardName(g.choice.card), name: p.name }));
      if (live) lane.addEventListener("click", () => ctx.act({ type: "give", to: s }));
      else lane.disabled = true;
    }
    const head = el("div", "sb-head");
    const name = el("div", "sb-name", ctx.you(s) ? tx("You") : who(p.name));
    const total = el("div", "sb-total", String(g.totals[s]));
    const sub = el("div", "sb-sub");
    const pts = points(r);
    if (gains) sub.textContent = r.state === "out" ? tr(BADGES.out) : gains[s] ? `+${gains[s]}` : r.state === "bust" ? tr(BADGES.bust) : "+0";
    else sub.textContent = tr(BADGES[r.state]) || (r.nums.length || r.mods.length ? `+${pts}` : "");
    if (!gains && BADGES[r.state] && r.state !== "bust" && r.state !== "out") sub.textContent += ` +${pts}`;
    sub.classList.toggle("bad", r.state === "bust");
    head.append(name, total, sub);
    const cards = el("div", "sb-cards");
    cardsOf(r).forEach(([c, cls], i) => {
      const box = el("div", "sb-c" + (cls ? " " + cls : ""));
      box.innerHTML = card(c);
      if (order[s][i] >= 0) { box.classList.add("new"); box.style.animationDelay = `${order[s][i] * DEAL_MS}ms`; }
      cards.append(box);
    });
    lane.append(head, cards);
    return lane;
  }));

  // The piles and what's going on.
  const deckN = g.deck.length, discN = g.discard.length;
  deckEl.innerHTML = back("sb-pile-card") + `<span>${deckN}</span>`;
  deckEl.classList.toggle("empty", !deckN);
  deckEl.title = tx("{n} {n|card|cards} in the deck", { n: deckN });
  discardEl.innerHTML = (discN ? back("sb-pile-card") : "") + `<span>${discN}</span>`;
  discardEl.classList.toggle("empty", !discN);
  discardEl.title = tx("{n} {n|card|cards} in the discard pile", { n: discN });
  info.innerHTML = gains ? tx("Round {n} scored", { n: g.lastRound.round }) : tx("Round {n} · to {target}", { n: g.round, target: g.target });

  buttons.replaceChildren();
  if (g.done || gains || events) return n;
  if (g.choice) {
    const c = g.choice.card, row = el("div", "sb-give");
    row.innerHTML = card(c, "sb-card small");
    row.append(el("span", null, live ? tx("Give {card} to:", { card: cardName(c) }) : tx("{name} gives {card}…", { name: g.players[g.choice.seat].name, card: cardName(c) })));
    buttons.append(row);
    if (live) for (const s of giving) {
      const b = el("button", "small ghost", ctx.you(s) ? tx("You") : who(g.players[s].name));
      b.style.setProperty("--pc", g.players[s].color);
      b.classList.toggle("hint", !!hinted && hinted.type === "give" && Number(hinted.to) === s);
      b.addEventListener("click", () => ctx.act({ type: "give", to: s }));
      buttons.append(b);
    }
    return n;
  }
  const risk = seat >= 0 ? bustRisk(encode(g), seat) : 0;
  const hit = el("button", "sb-hit", tx("Hit")), stay = el("button", "sb-stay ghost", tx("Stay"));
  hit.disabled = stay.disabled = !live || !settled;
  hit.title = tx("Take a card: {n}% chance of a number you have", { n: Math.round(risk * 100) });
  hit.classList.toggle("hint", !!hinted && hinted.type === "hit");
  stay.classList.toggle("hint", !!hinted && hinted.type === "stay");
  hit.addEventListener("click", () => ctx.act({ type: "hit" }));
  stay.addEventListener("click", () => ctx.act({ type: "stay" }));
  buttons.append(hit, stay);
  if (live) buttons.append(el("div", "sb-risk note", tx("Bust risk {n}%", { n: Math.round(risk * 100) })));
  return n;
}
