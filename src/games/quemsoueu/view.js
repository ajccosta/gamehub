// Quem Sou Eu?'s table: everybody's head with their character on it, "?" for the one you may not know, and below them
// a place for your own notes and the way to say who won: tap the winners, then confirm.
import { active } from "./rules.js";
import { groupOf, nameOf } from "./characters.js";
import { symbol, head, crown } from "./art.js";
import { dealOf, readNotes, keepNotes, dropNotes } from "./notes.js";
import { el } from "../../utils.js";
import { scope, language, many, who } from "../../i18n.js";

const { t } = scope("quemsoueu");

let ctx, G, ui, picks = null;   // the seats tapped as winners; null while nobody is being picked
let drawn, deal;   // what's on screen, and the deal the notes there are about

const me = () => ctx.mine.find(i => !G.players[i].out) ?? -1;
const button = (text, cls, act) => { const b = el("button", cls, text); b.type = "button"; b.onclick = act; return b; };
const choose = next => { picks = next; draw(); };

export const view = {
  mount(stage, c) {
    ctx = c; G = null; picks = null; drawn = ""; deal = null;
    ui = { heads: el("div", "qse-heads"), notes: el("textarea", "qse-notes"), bar: el("div", "qse-bar ui-scale") };
    const root = el("div", "qse");
    ui.notes.rows = 2;
    ui.notes.maxLength = 1000;
    ui.notes.oninput = () => deal && keepNotes(deal, ui.notes.value);
    root.append(ui.heads, ui.notes, ui.bar);
    stage.append(root);
  },
  render(g, c) {
    ctx = c; G = g;
    if (g.done || me() < 0) picks = null;
    if (picks) picks = picks.filter(i => !g.players[i].out);
    notes();
    draw();
  },
  gone: dropNotes,
};

// The field stays the same one all game long, so nobody's news takes the cursor out of it.
function notes() {
  const now = G.done || me() < 0 || ctx.quiet ? null : dealOf(G, me());
  if (G.done && deal) dropNotes();
  ui.notes.hidden = !now;
  ui.notes.placeholder = t("Your notes: what you know about yourself");
  ui.notes.setAttribute("aria-label", t("Your notes"));
  if (now !== deal) ui.notes.value = now ? readNotes(now) : "";
  deal = now;
}

// Redrawn only when something changed, so a tap isn't lost to somebody else's news.
function draw() {
  const key = JSON.stringify([G, picks, ctx.mine, language()]);
  if (key === drawn) return;
  drawn = key;
  const at = [...ui.heads.children, ...ui.bar.children].indexOf(document.activeElement);
  const seats = active(G);
  ui.heads.classList.toggle("many", seats.length > 3);
  ui.heads.replaceChildren(...seats.map(tile));
  ui.bar.replaceChildren(...bar());
  if (at >= 0) [...ui.heads.children, ...ui.bar.children][at]?.focus?.();
}

function tile(i) {
  const c = G.chars[i], p = G.players[i], name = ctx.you(i) ? t("You") : who(p.name);
  const box = picks ? button("", "qse-tile", () => choose(picks.includes(i) ? picks.filter(x => x !== i) : [...picks, i])) : el("div", "qse-tile");
  if (picks) { box.classList.toggle("on", picks.includes(i)); box.setAttribute("aria-pressed", picks.includes(i)); }
  const card = el("div", c ? "qse-card" : "qse-card unknown"), person = el("div", "qse-person");
  card.innerHTML = symbol(c ? groupOf(c) : "unknown");
  if (c) card.append(el("b", null, nameOf(c)));
  person.innerHTML = head(p.color) + (G.won.includes(i) ? crown : "");
  box.append(card, person, el("span", "qse-name", name));
  return box;
}

function bar() {
  if (G.done) return [];
  if (me() < 0) return [el("p", null, t("Ask out loud. The players say who won on their own screens."))];
  if (!picks) return [el("p", null, t("Ask the others yes or no questions, out loud.")), button(t("Who won?"), "primary", () => choose([]))];
  const ok = button(picks.length ? t("{names} won", { names: many(picks.map(i => G.players[i].name), ", ", " & ") }) : t("Tap who won"), "primary", () => {
    const seats = picks;
    choose(null);
    ctx.act({ t: "won", seats }, me());
  });
  ok.disabled = !picks.length;
  return [button(t("Keep playing"), "ghost", () => choose(null)), ok];
}
