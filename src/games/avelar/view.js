// Avelar's table: the quest track along the top, a seat for each player (their card, face down unless
// this device's player knows something of them, and the leader, Lady, team and vote tokens), and this
// device's player's own card with what they can do now. With several people on one device the secrets
// hide behind a curtain that the player whose move it is lifts.
import { ROLES, knowledge, sideOf, allowed } from "./roles.js";
import { pending, assassinSeat } from "./rules.js";
import { card, back, token } from "./art.js";
import { el } from "../../utils.js";
import { scope, who, many } from "../../i18n.js";

const { t, tr } = scope("avelar");
// What a player can know of another (roles.js knowledge), as shown.
const KNOWN = { evil: () => t("evil"), "Merlin or Morgana": () => t("Merlin or Morgana"), "the other Lancelot": () => t("the other Lancelot"),
  "looks good": () => t("looks good"), "looks evil": () => t("looks evil") };

let root, ui = {};
let pick = [];      // seats the leader on this device has picked for the team
let shown = null;   // the seat whose secrets are showing, when several players share this device
let current = null; // [g, ctx] last drawn, so a local choice can redraw
const redraw = () => view.render(...current);

// Whose eyes this device shows the table through, and whether they first have to lift the curtain.
function viewpoint(g, ctx) {
  const humans = ctx.mine.filter(i => !(ctx.seats[i] && ctx.seats[i].ai));
  if (humans.length === 1) return { me: humans[0] };
  const want = g.done ? undefined : pending(g).find(i => humans.includes(i));
  if (want === undefined) return { me: null };
  return want === shown ? { me: want } : { me: null, curtain: want };
}

const names = (g, list) => many(list.map(i => g.players[i].name), ", ");
const button = (html, cls, on) => { const b = el("button", cls); b.innerHTML = html; b.onclick = on; return b; };

export const view = {
  mount(stage) {
    pick = []; shown = null;
    root = el("div", "av");
    ui.track = el("div", "av-track ui-scale");
    ui.seats = el("div", "av-seats");
    ui.me = el("div", "av-me ui-scale");
    ui.log = el("details", "av-log ui-scale");
    root.append(ui.track, ui.seats, ui.me, ui.log);
    stage.append(root);
  },

  render(g, ctx) {
    current = [g, ctx];
    const { me, curtain } = viewpoint(g, ctx), known = me === null ? [] : knowledge(g, me);
    if (g.phase !== "team" || g.leader !== me) pick = [];
    drawTrack(g);

    // The seats. Who can be tapped depends on the phase and on whether it's this device's move.
    const size = g.sizes[g.quest], last = g.proposals[g.proposals.length - 1];
    const tap = me === null || g.done ? null
      : g.phase === "team" && g.leader === me ? i => { pick = pick.includes(i) ? pick.filter(j => j !== i) : pick.length < size ? [...pick, i] : pick; redraw(); }
      : g.phase === "lady" && g.lady === me ? i => i !== me && !g.ladyPast.includes(i) && ctx.act({ t: "lady", of: i }, me)
      : g.phase === "assassin" && assassinSeat(g) === me ? i => i !== me && known[i] !== "evil" && ctx.act({ t: "name", of: i }, me)
      : null;
    ui.seats.replaceChildren(...g.players.map((p, i) => {
      const seat = el(tap ? "button" : "div", "av-seat");
      const open = g.done || i === me, team = g.phase === "team" ? pick : g.team;
      seat.classList.toggle("on-team", team.includes(i));
      seat.classList.toggle("evil", open ? sideOf(g, i) === "evil" : known[i] === "evil" || known[i] === "looks evil");
      seat.classList.toggle("out", !!p.out);
      if (tap) seat.onclick = () => tap(i);
      seat.innerHTML = open ? card(g.roles[i], ROLES[g.roles[i]].team) : back();
      const tokens = el("span", "av-toks");
      const tok = (k, title) => { const s = el("span", null); s.innerHTML = token(k); s.title = title; tokens.append(s); };
      if (g.leader === i && !g.done) tok("leader", t("Leader"));
      if (g.lady === i && !g.done) tok("lady", t("Lady of the Lake"));
      if (team.includes(i) && !g.done) tok("team", t("On the team"));
      if (g.phase === "vote" && i in g.votes) tok("voted", t("Has voted"));
      else if (last) tok(last.votes[i] ? "approve" : "reject", last.votes[i] ? t("Approved the last team") : t("Turned down the last team"));
      if (g.phase === "quest" && i in g.cards) tok("voted", t("Has played a card"));
      const label = g.done || i === me ? tr(ROLES[g.roles[i]].name) : known[i] ? KNOWN[known[i]]() : "";
      seat.append(tokens, el("b", "av-name", who(p.name) + (ctx.you(i) ? t(" (you)") : "")), el("small", null, label));
      return seat;
    }));

    drawMe(g, ctx, me, curtain, known, size);
    drawLog(g);
  },
};

// Five quests (size, and a mark when one needs two fails), how many teams in a row were turned down, and
// the Lancelot cards turned so far.
function drawTrack(g) {
  const quests = g.sizes.map((n, q) => {
    const r = g.results.find(r => r.quest === q), d = el("div", "av-quest" + (q === g.quest && !g.done ? " now" : ""));
    d.innerHTML = r ? token(r.ok ? "success" : "fail") : `<b>${n}</b>`;
    if (r && r.fails) d.append(el("small", null, r.fails + "✕"));
    else if (!r && g.need[q] > 1) d.append(el("small", null, t("2 fails")));
    d.title = r ? t("Quest {q}: {names}, {n} {n|fail|fails}", { q: q + 1, names: names(g, r.team), n: r.fails }) : t("Quest {q}: {n} players", { q: q + 1, n });
    return d;
  });
  const rejects = el("div", "av-rejects");
  rejects.title = t("Teams turned down in a row: five and evil wins");
  for (let k = 0; k < 5; k++) rejects.append(el("i", k < g.rejects ? "on" : null));
  const row = [el("div", "av-quests"), rejects];
  row[0].append(...quests);
  if (g.switches) {
    const flips = el("div", "av-flips");
    flips.title = t("Lancelot cards turned before quests 3, 4 and 5");
    flips.innerHTML = g.flips.map(f => token(f)).join("") + "";
    row.push(flips);
  }
  ui.track.replaceChildren(...row);
}

// This device's player: their card, what they know, and the buttons for their move.
function drawMe(g, ctx, me, curtain, known, size) {
  ui.me.replaceChildren();
  if (curtain !== undefined) {
    const b = el("button", null, t("I'm {name}: show my card", { name: g.players[curtain].name }));
    b.onclick = () => { shown = curtain; redraw(); };
    ui.me.append(el("p", "note", t("Pass the device to {name}, with nobody else looking.", { name: g.players[curtain].name })), b);
    return;
  }
  if (me === null) return;
  const role = ROLES[g.roles[me]], side = sideOf(g, me), facts = el("div", "av-facts");
  const cardEl = el("div", "av-mine"); cardEl.innerHTML = card(g.roles[me], role.team);
  facts.append(el("b", null, tr(role.name) + (side === role.team ? "" : side === "good" ? t(" (now good)") : t(" (now evil)"))), el("small", null, tr(role.line)));
  const labels = {};
  known.forEach((k, i) => { if (k) (labels[k] = labels[k] || []).push(i); });
  for (const [k, list] of Object.entries(labels)) facts.append(el("p", "note", `${tr(names(g, list))}: ${KNOWN[k]()}`));
  const acts = el("div", "av-acts"), say = text => acts.append(el("p", "note", text));
  const done = () => { shown = null; };
  if (g.done) say(tr(g.why));
  else if (g.phase === "team" && g.leader === me) {
    say(t("Tap {n} players for quest {q}.", { n: size, q: g.quest + 1 }));
    const b = el("button", null, t("Propose team ({n}/{size})", { n: pick.length, size }));
    b.disabled = pick.length !== size;
    b.onclick = () => { ctx.act({ t: "team", team: pick }, me); pick = []; done(); };
    acts.append(b);
  } else if (g.phase === "vote" && !(me in g.votes)) {
    say(t("Send {names}?", { names: names(g, g.team) }));
    acts.append(button(token("approve") + " " + t("Approve"), "ghost", () => { done(); ctx.act({ t: "vote", yes: true }, me); }),
      button(token("reject") + " " + t("Reject"), "ghost", () => { done(); ctx.act({ t: "vote", yes: false }, me); }));
  } else if (g.phase === "quest" && g.team.includes(me) && !(me in g.cards)) {
    const may = allowed(g, me);
    for (const fail of [false, true]) {
      const b = button(token(fail ? "fail" : "success") + " " + (fail ? t("Fail") : t("Success")), "ghost", () => { done(); ctx.act({ t: "card", fail }, me); });
      b.disabled = !may.includes(fail ? "fail" : "success");
      acts.append(b);
    }
  } else if (g.phase === "lady" && g.lady === me) say(t("Tap a player to see which side they're on."));
  else if (g.phase === "assassin" && assassinSeat(g) === me) say(t("Tap the player you think is Merlin."));
  ui.me.append(cardEl, facts, acts);
}

// Every team put forward, oldest first, with how it went.
function drawLog(g) {
  const open = ui.log.open;
  ui.log.replaceChildren(el("summary", null, t("Record ({n} {n|team|teams})", { n: g.proposals.length })));
  ui.log.open = open;
  for (const p of g.proposals) {
    const r = p.ok && g.results.find(r => r.quest === p.quest), yes = p.votes.filter(Boolean).length;
    // Names go in as text; only the tokens are markup.
    const line = el("p", "note", t("Quest {q}: {name} → {names} · {yes}–{no}", { q: p.quest + 1, name: g.players[p.leader].name, names: names(g, p.team), yes, no: p.votes.length - yes }) + " ");
    line.insertAdjacentHTML("beforeend", p.votes.map(v => token(v ? "approve" : "reject", "av-tok-s")).join(""));
    if (r) line.append(" · " + (r.fails ? t("{n} {n|fail|fails}", { n: r.fails }) : t("success")));
    ui.log.append(line);
  }
  for (const c of g.checks) ui.log.append(el("p", "note", t("The Lady: {a} looked at {b}.", { a: g.players[c.by].name, b: g.players[c.of].name })));
}
