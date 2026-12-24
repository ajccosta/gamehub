// Sueca's table: this device's player at the bottom with their hand, the partner across, the
// opponents left and right (play goes round to the right), the trick in the middle and a bar with the
// trump, the hand's points and the games. Each device shows only its own hand; the others show backs.
// A finished trick stays on the table a moment before it goes to the winner (busy() meanwhile), and
// the last trick of a hand a little longer, with the hand's result over it. A round dealt again says so
// before anyone leads.
import { allAutomatic } from "../../watch.js";
import { legal, teamOf, SEATS, TOTAL } from "./rules.js";
import { cardSvg, backSvg } from "./art.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t } = scope("sueca");

const TRICK_MS = 1300, HAND_MS = 3200, REDEAL_MS = 3200;
const PLACES = ["bottom", "right", "top", "left"];   // seat positions from the bottom player's view

let root, bar, table, hand, ctx, g = null, shownSeq = -1, hold = null, holdTimer = null;

export const teamName = (game, team) => t("{a} & {b}", { a: game.players[team].name, b: game.players[team + 2].name });

export function handLine(game) {
  const h = game.lastHand;
  if (!h) return "";
  if (h.team < 0) return t("Hand {no}: 60–60, a draw", { no: h.no });
  const pts = h.points[h.team], values = { no: h.no, team: teamName(game, h.team), pts, n: h.games };
  return pts === TOTAL ? t("Hand {no}: {team} took {pts} (all!), +{n} {n|game|games}", values)
    : t("Hand {no}: {team} took {pts}, +{n} {n|game|games}", values);
}

// Why the cards were dealt again, if they were: the last deal thrown in.
export function redealLine(game) {
  const r = (game.redeals || []).at(-1);
  return r ? t("Dealt again: {name} had only {pts} pts", { name: game.players[r.seat].name, pts: r.points }) : "";
}
// What to say before a hand's first card: how the last one went, and whether this one was dealt again.
export const freshLines = game => game.plays.length || game.done ? [] : [handLine(game), redealLine(game)].filter(Boolean);

// What the table stops to show on reaching this state, in order, each for `ms`.
function pauses(game) {
  const list = [], trick = game.last && game.last.trick;
  if (trick) list.push({ trick, handOver: !!game.last.handOver, ms: game.last.handOver ? HAND_MS : TRICK_MS });
  if (!game.done && !game.plays.length && redealLine(game)) list.push({ redeal: true, ms: REDEAL_MS });
  return list;
}
function pause(list) {
  clearTimeout(holdTimer);
  hold = list[0] || null;
  if (hold) holdTimer = setTimeout(() => { pause(list.slice(1)); draw(); ctx.redraw(); }, hold.ms);
}

export const view = {
  mount(stage) {
    clearTimeout(holdTimer);
    g = null; shownSeq = -1; hold = null;
    root = el("div", "sueca");
    bar = el("div", "sc-bar ui-scale");
    table = el("div", "sc-table");
    hand = el("div", "sc-hand");
    root.append(bar, table, hand);
    stage.append(root);
  },
  render(game, c) {
    ctx = c;
    const fresh = game.seq !== shownSeq;
    g = game; shownSeq = game.seq;
    if (fresh) pause(pauses(game));
    draw();
  },
  busy: () => !!hold,
};

// Whose view the table is drawn from: this device's seat; a spectator sees it from seat 0.
const bottomSeat = () => ctx.mine.length ? ctx.mine[0] : 0;
// Nobody plays here (the home screen's preview, a watched game): every hand lies face up.
const peek = () => allAutomatic(ctx.seats);
const name = i => ctx.you(i) ? t("You") : who(g.players[i].name);

function card(c, cls = "") {
  const d = el("div", "sc-card " + cls);
  d.innerHTML = c === null ? backSvg() : cardSvg(c);
  return d;
}

function draw() {
  if (!g || !root) return;
  const me = bottomSeat(), place = s => PLACES[(s - me + SEATS) % SEATS];
  const trick = hold && hold.trick ? hold.trick.plays : g.trick;
  const turn = hold || g.done ? -1 : g.turn;

  // The bar: trump, this hand's points, games.
  const trump = el("div", "sc-trump");
  trump.append(card(hold && hold.handOver ? g.lastHand.trump : g.trump, "small"),
    el("span", "sc-label", t("Trumps")));
  const myTeam = teamOf(me), shown = hold && hold.handOver ? g.lastHand.points : g.taken;
  const score = team => {
    const d = el("div", "sc-team" + (team === myTeam && ctx.mine.length ? " us" : ""));
    d.append(el("span", "sc-names", teamName(g, team)),
      el("span", "sc-pts", t("{n} pts", { n: shown[team] })), el("span", "sc-games", t("{n}/{target} games", { n: g.games[team], target: g.target })));
    return d;
  };
  bar.replaceChildren(trump, score(myTeam), score(1 - myTeam));

  // The table: a name and the cards left at each seat, the trick in the middle.
  table.replaceChildren();
  for (let s = 0; s < SEATS; s++) {
    const p = place(s), seat = el("div", `sc-seat ${p}` + (s === turn ? " turn" : "") + (g.players[s].out ? " out" : ""));
    seat.style.setProperty("--c", (ctx.seats[s] && ctx.seats[s].color) || g.players[s].color);
    seat.append(el("span", "sc-name", s === g.dealer ? t("{name} · deals", { name: name(s) }) : name(s)));
    // The others' cards, face down unless nobody plays: a fan as long as the hand.
    if (p !== "bottom" && g.hands[s].length) {
      const open = peek(), fan = el("div", "sc-fan" + (open ? " open" : ""));
      fan.append(...g.hands[s].map(c => card(open ? c : null, "tiny")));
      seat.append(fan);
    }
    table.append(seat);
  }
  const mid = el("div", "sc-trick");
  for (const pl of trick) {
    const won = hold && hold.trick && pl.seat === hold.trick.winner;
    mid.append(card(pl.card, `played ${place(pl.seat)}` + (won ? " won" : "")));
  }
  if (hold && hold.handOver) mid.append(el("div", "sc-handover", handLine(g)));
  else if (hold && hold.redeal) mid.append(el("div", "sc-handover", redealLine(g)));
  else if (!trick.length && freshLines(g).length) {
    const note = el("div", "sc-handover soft");
    note.append(...freshLines(g).map(line => el("div", "", line)));
    mid.append(note);
  }
  table.append(mid);

  // The hand: this device's cards, the ones it may play raised when it's its turn.
  const show = ctx.mine.includes(me) || peek();
  const cards = g.hands[me];
  const mayPlay = ctx.mine.includes(turn) && turn === me ? legal(g, me) : [];
  hand.replaceChildren(...cards.map(c => {
    const d = card(show ? c : null, mayPlay.includes(c) ? "can" : mayPlay.length ? "cannot" : "");
    if (mayPlay.includes(c)) d.addEventListener("click", () => ctx.act({ type: "play", card: c }));
    return d;
  }));
  hand.style.setProperty("--n", Math.max(cards.length, 1));
  hand.classList.toggle("mine", mayPlay.length > 0);
}
