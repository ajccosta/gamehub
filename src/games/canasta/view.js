// Canasta's table, built for a phone held upright: the other team's melds on top, the stock and the
// pile in the middle, your team's melds under them, and your hand at the bottom. Tap cards to pick
// them, then tap one of your team's melds to add them, or "New meld". Before your team's first meld,
// new melds wait (dashed) until together they reach the minimum, then "Lay them down"; to take the
// pile then, pick the cards that go with its top card, stage what else the minimum needs, and tap the
// pile. Tapping the pile with nothing picked takes it the first way that works.
import { allAutomatic } from "../../watch.js";
import {
  act, rank, isWild, isNatural, isBlack3, points, top, blocked, meldOf, melded, frozenFor, needs,
  isCanasta, isNaturalCanasta, hasCanasta, mates, sortKey, RANK_NAMES,
} from "./rules.js";
import { botTake } from "./bot.js";
import { card, back, cardName } from "./art.js";
import { el } from "../../utils.js";
import { scope, who as nameOf, many } from "../../i18n.js";

const { t: tx, tr: say } = scope("canasta");

let root = null, ctx = null, cur = null;
let sel = new Set(), staged = [], stamp = null, msg = "";

export const view = {
  mount(stage) {
    root = el("div", "cn");
    stage.append(root);
    sel = new Set(); staged = []; stamp = null; msg = "";
  },
  render(g, c) {
    ctx = c; cur = g;
    // A new move: forget picks that went, and the staged melds once the turn has passed.
    if (g.at !== stamp) {
      stamp = g.at;
      const hand = g.hands[me()] || [];
      sel = new Set([...sel].filter(x => hand.includes(x)));
      if (!myTurn() || melded(g, g.team[me()])) staged = [];
      staged = staged.filter(m => m.cards.every(x => hand.includes(x)));
      msg = "";
    }
    draw();
  },
};

// The player this device shows: whoever's turn it is if it's one of ours, else our first seat. The
// home screen's preview (every seat automatic) shows whoever is on turn, hand and all.
const preview = () => allAutomatic(ctx.seats);
function me() {
  const g = cur;
  if (preview()) return g.turn >= 0 ? g.turn : g.order[0];
  const mine = ctx.mine.filter(p => g.players[p] && !g.players[p].computer);
  return mine.includes(g.turn) ? g.turn : mine[0] ?? g.order[0];
}
const seesHand = () => preview() || ctx.mine.includes(me());
const myTurn = () => !preview() && !cur.done && cur.phase !== "scored" && ctx.mine.includes(cur.turn) && !cur.players[cur.turn].computer;
const name = p => ctx.you(p) ? tx("You") : nameOf(cur.players[p].name);
const send = a => {
  if (!act(cur, cur.turn, a)) return false;
  sel.clear(); staged = []; msg = "";
  ctx.act(a, cur.turn);
  return true;
};

// One card as a button-sized element.
function cardEl(c, cls = "") {
  const d = el("div", "cn-card " + cls + (c != null && isWild(c) ? " wild" : ""));
  d.innerHTML = c == null ? back() : card(c);
  if (c != null) d.title = cardName(c);
  return d;
}

function draw() {
  const g = cur, p = me(), t = g.team[p];
  root.replaceChildren();
  root.append(teamRow(1 - t, false), middle(), teamRow(t, true), handRow(p), bar(p));
  if (g.phase === "scored") root.append(scoreSheet(t));
}

// A team's melds and red 3s, with its players' names and card counts.
function teamRow(t, ours) {
  const g = cur, p = me();
  const box = el("section", "cn-team " + (ours ? "ours" : "theirs"));
  const head = el("div", "cn-head ui-scale");
  for (const q of mates(g, t)) {
    const who = el("span", "cn-who" + (q === g.turn && g.phase !== "scored" ? " turn" : ""));
    who.style.setProperty("--pc", g.players[q].color || "#888");
    who.append(el("b", "", name(q)), el("span", "cn-count", tx("{n} {n|card|cards}", { n: g.hands[q].length })));
    head.append(who);
  }
  const need = !melded(g, t) ? tx(" · first meld {n}", { n: needs(g, t) }) : "";
  head.append(el("span", "cn-score", `${g.scores[t]}${need}`));
  box.append(head);
  const row = el("div", "cn-melds");
  for (const c of g.red3[t]) row.append(cardEl(c, "red3"));
  const canPick = ours && myTurn() && sel.size > 0;
  for (const m of g.melds[t]) {
    const f = fan(m.cards, isCanasta(m) ? (isNaturalCanasta(m) ? "natural" : "mixed") : "");
    if (canPick && (g.phase === "play" || (g.phase === "draw" && melded(g, t)))) {
      f.classList.add("target");
      f.addEventListener("click", () => addTo(m.rank));
    }
    row.append(f);
  }
  if (ours) {
    staged.forEach((m, i) => {
      const f = fan(m.cards, "staged");
      f.title = tx("Waiting to go down: tap to take back");
      f.addEventListener("click", () => {
        if (sel.size) { const cs = [...sel]; if (validStage(m.rank, [...m.cards, ...cs])) { m.cards.push(...cs); sel.clear(); } else msg = tx("Those don't fit that meld"); }
        else staged.splice(i, 1);
        draw();
      });
      row.append(f);
    });
    if (myTurn() && sel.size && (g.phase === "play" || !melded(g, t))) {
      const b = el("button", "cn-new", tx("+ New meld"));
      b.type = "button";
      b.addEventListener("click", newMeld);
      row.append(b);
    }
  }
  if (!row.children.length) row.append(el("span", "cn-empty", ours ? tx("Your team's melds go here") : tx("No melds yet")));
  box.append(row);
  return box;
}

// Cards of a meld fanned out; a canasta is squared up under its top card, with a red (natural) or
// black (mixed) badge.
function fan(cards, kind) {
  const f = el("div", "cn-fan " + kind);
  const sorted = [...cards].sort((a, b) => sortKey(a) - sortKey(b));
  const shown = kind === "natural" || kind === "mixed" ? [sorted.find(c => !isWild(c)) ?? sorted[0]] : sorted;
  for (const c of shown) f.append(cardEl(c));
  if (shown.length < cards.length || kind === "staged") f.append(el("span", "cn-badge", String(cards.length)));
  else f.append(el("span", "cn-badge small", String(cards.length)));
  return f;
}

function middle() {
  const g = cur, p = me(), t = g.team[p];
  const box = el("section", "cn-mid");
  const stock = el("button", "cn-stock");
  stock.type = "button";
  stock.append(g.stock.length ? cardEl(null) : el("div", "cn-card none"), el("span", "cn-under", tx("{n} in stock", { n: g.stock.length })));
  stock.disabled = !(myTurn() && g.phase === "draw");
  stock.addEventListener("click", () => send({ t: "draw" }));
  const pile = el("button", "cn-pile" + (g.frozen ? " frozen" : ""));
  pile.type = "button";
  const stackCards = el("div", "cn-stack");
  // A wild card in the pile lies across it: frozen.
  const wild = g.pile.find(isWild);
  if (g.frozen && wild != null && wild !== top(g)) stackCards.append(cardEl(wild, "across"));
  stackCards.append(g.pile.length ? cardEl(top(g)) : el("div", "cn-card none"));
  const why = !g.pile.length ? tx("empty") : blocked(g) ? (isBlack3(top(g)) ? tx("blocked") : tx("frozen")) : frozenFor(g, t) ? (g.frozen ? tx("frozen") : tx("frozen for you")) : tx("open");
  pile.append(stackCards, el("span", "cn-under", tx("{n} in pile · {why}", { n: g.pile.length, why })));
  pile.disabled = !(myTurn() && g.phase === "draw" && !blocked(g));
  pile.addEventListener("click", takePile);
  box.append(stock, pile);
  const note = el("div", "cn-note ui-scale");
  if (msg) note.append(el("p", "cn-msg", msg));
  else note.append(el("p", "", lastText()));
  box.append(note);
  return box;
}

function lastText() {
  const l = cur.last;
  if (!l) return "";
  const you = ctx.you(l.p), name = cur.players[l.p].name, n = l.n;
  if (l.t === "deal") return you ? tx("You dealt hand {n}.", { n: cur.deal }) : tx("{name} dealt hand {n}.", { name, n: cur.deal });
  if (l.t === "draw") return you ? tx("You drew from the stock.") : tx("{name} drew from the stock.", { name });
  if (l.t === "take") return you ? tx("You took the pile ({n} {n|card|cards}).", { n }) : tx("{name} took the pile ({n} {n|card|cards}).", { name, n });
  if (l.t === "meld") return you ? tx("You melded {n} {n|card|cards}.", { n }) : tx("{name} melded {n} {n|card|cards}.", { name, n });
  if (l.t === "discard") return you ? tx("You threw {card}.", { card: cardName(l.card) }) : tx("{name} threw {card}.", { name, card: cardName(l.card) });
  return "";
}

function handRow(p) {
  // Cards waiting in a staged meld show there, not in the hand.
  const waiting = new Set(staged.flatMap(m => m.cards));
  const g = cur, hand = (g.hands[p] || []).filter(c => !waiting.has(c));
  const box = el("section", "cn-hand");
  const open = seesHand();
  // Overlap the cards so the hand fits on one line, two on a narrow screen.
  const lines = hand.length > 14 && root.clientWidth < 560 ? 2 : 1;
  const per = Math.ceil(hand.length / lines);
  box.style.setProperty("--per", Math.max(per, 6));
  const fresh = new Set(myTurn() || preview() ? g.drew || [] : []);
  for (let i = 0; i < lines; i++) {
    const line = el("div", "cn-line");
    for (const c of hand.slice(i * per, (i + 1) * per)) {
      const d = cardEl(open ? c : null, (sel.has(c) ? "on " : "") + (open && fresh.has(c) ? "fresh" : ""));
      if (open && myTurn()) {
        d.tabIndex = 0;
        d.setAttribute("role", "button");
        const pick = () => { sel.has(c) ? sel.delete(c) : sel.add(c); msg = ""; draw(); };
        d.addEventListener("click", pick);
        d.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
      }
      line.append(d);
    }
    box.append(line);
  }
  return box;
}

function bar(p) {
  const g = cur, t = g.team[p];
  const box = el("div", "cn-bar ui-scale");
  const button = (text, fn, cls = "") => { const b = el("button", "small " + cls, text); b.type = "button"; b.addEventListener("click", fn); box.append(b); return b; };
  if (!myTurn()) {
    box.append(el("span", "cn-hint", g.phase === "scored" || preview() ? "" : tx("Waiting for {name}…", { name: cur.players[g.turn].name })));
    return box;
  }
  if (g.phase === "draw") box.append(el("span", "cn-hint", melded(g, t) || !staged.length ? tx("Draw from the stock, or take the pile") : tx("Pick the cards for the pile's top card, then tap the pile")));
  if (staged.length && g.phase === "play") {
    const pts = staged.reduce((s, m) => s + m.cards.reduce((a, c) => a + points(c), 0), 0);
    button(tx("Lay them down ({pts}/{need})", { pts, need: needs(g, t) }), () => { if (!send({ t: "meld", melds: staged })) { msg = pts < needs(g, t) ? tx("Your first meld needs {n} points", { n: needs(g, t) }) : tx("Those melds can't go down (keep two cards unless you can go out)"); draw(); } }, "go");
  }
  if (staged.length) button(tx("Take back"), () => { staged = []; draw(); }, "ghost");
  if (g.phase === "play") {
    const one = sel.size === 1 ? [...sel][0] : null;
    const b = button(one != null ? tx("Throw {card}", { card: cardName(one) }) : tx("Throw a card"), () => {
      if (!send({ t: "discard", card: one })) { msg = tx("You can't go out without a canasta"); draw(); }
    }, "throw");
    b.disabled = one == null;
    if (one == null) box.prepend(el("span", "cn-hint", sel.size ? tx("Tap a meld, or New meld") : tx("Meld, then pick a card to throw")));
  }
  if (sel.size) button(tx("Clear"), () => { sel.clear(); draw(); }, "ghost");
  return box;
}

// The rank picked cards would meld as: their natural rank (all the same), or 3 for black 3s.
function rankOf(cards) {
  const ranks = new Set(cards.filter(c => !isWild(c)).map(rank));
  return ranks.size === 1 ? [...ranks][0] : null;
}
const validStage = (r, cards) => r != null && cards.length >= 3 && cards.filter(isNatural).length >= 2 && cards.filter(isWild).length <= 3 && cards.every(c => isWild(c) || rank(c) === r);

function addTo(r) {
  const g = cur, cards = [...sel];
  if (!send({ t: "meld", melds: [{ rank: r, cards }] })) { msg = whyNot(cards, r); draw(); }
}

function newMeld() {
  const g = cur, t = g.team[g.turn], cards = [...sel], r = rankOf(cards);
  if (r == null) { msg = tx("A meld is cards of one rank (and wild cards)"); draw(); return; }
  if (meldOf(g, t, r)) { addTo(r); return; }
  if (!melded(g, t)) {
    if (staged.some(m => m.rank === r)) { msg = tx("You already have a meld of {rank}s waiting", { rank: RANK_NAMES[r] }); draw(); return; }
    if (r !== 3 && !validStage(r, cards)) { msg = whyNot(cards, r); draw(); return; }
    staged.push({ rank: r, cards });
    sel.clear(); msg = "";
    draw();
    return;
  }
  if (!send({ t: "meld", melds: [{ rank: r, cards }] })) { msg = whyNot(cards, r); draw(); }
}

function whyNot(cards, r) {
  const g = cur, t = g.team[g.turn];
  if (r === 3) return tx("Black 3s go down only when you go out, three or four together");
  const old = meldOf(g, t, r), all = [...(old ? old.cards : []), ...cards];
  if (all.length < 3) return tx("A meld needs at least three cards");
  if (all.filter(isNatural).length < 2) return tx("A meld needs at least two natural cards");
  if (all.filter(isWild).length > 3) return tx("A meld holds at most three wild cards");
  if (g.hands[g.turn].length - cards.length < 2 && !hasCanasta(g, t)) return tx("Keep two cards in hand until your team has a canasta");
  return tx("That can't go down");
}

function takePile() {
  const g = cur, p = g.turn, t = g.team[p];
  if (!sel.size && !staged.length) {
    const a = botTake(g, p, true);
    const v = { rank: RANK_NAMES[rank(top(g))], n: needs(g, t) };
    if (!a || !send(a)) { msg = !frozenFor(g, t) ? tx("You need a {rank} and a wild card, or a pair", v) : melded(g, t) ? tx("Frozen: you need a natural pair of {rank}s", v) : tx("Frozen: you need a natural pair of {rank}s, and {n} points for your first meld", v); draw(); }
    return;
  }
  const a = { t: "take", with: [...sel], melds: staged };
  if (!send(a)) { msg = melded(g, t) ? tx("Those cards can't take the pile") : tx("Your first meld (the top card included) needs {n} points", { n: needs(g, t) }); draw(); }
}

// The hand's scores, over the table until someone deals on.
function scoreSheet(t) {
  const g = cur, h = g.hand;
  const box = el("div", "cn-sheet ui-scale");
  const out = h.out >= 0 && { name: cur.players[h.out].name };
  const title = !out ? tx("The stock ran out")
    : ctx.you(h.out) ? (h.concealed ? tx("You went out concealed") : tx("You went out"))
    : h.concealed ? tx("{name} went out concealed", out) : tx("{name} went out", out);
  box.append(el("h3", "", title));
  const teams = [t, 1 - t];
  const label = u => g.n === 2 ? name(mates(g, u)[0]) : say(many(mates(g, u).map(name), " & "));
  const table = el("table");
  const row = (text, f, cls = "") => {
    const tr = el("tr", cls);
    tr.append(el("th", "", text), ...teams.map(u => el("td", "", f(u))));
    table.append(tr);
  };
  row("", label, "names");
  const L = u => h.lines[u];
  row(tx("Cards melded"), u => String(L(u).cards));
  row(tx("Canastas"), u => [L(u).natural && tx("{n} natural", { n: L(u).natural }), L(u).mixed && tx("{n} mixed", { n: L(u).mixed })].filter(Boolean).join(" ") || "–");
  row(tx("Canasta bonus"), u => String(L(u).natural * 500 + L(u).mixed * 300));
  row(tx("Red 3s"), u => String(L(u).red3));
  row(tx("Going out"), u => String(L(u).out));
  row(tx("Left in hand"), u => L(u).hand ? "−" + L(u).hand : "0");
  row(tx("This hand"), u => String(L(u).total), "sum");
  row(tx("Score"), u => String(h.scores[u]), "sum");
  box.append(table);
  if (!g.done && ctx.mine.length && !preview()) {
    const b = el("button", "", tx("Deal the next hand"));
    b.type = "button";
    b.addEventListener("click", () => ctx.act({ t: "next" }, ctx.mine[0]));
    box.append(b);
  }
  return box;
}
