// Avelar's table: the quest track along the top, a seat for each player (their card, face down unless
// this device's player knows something of them, and the leader, Lady, team and vote tokens), and this
// device's player's own card with what they can do now. With several people on one device the secrets
// hide behind a curtain that the player whose move it is lifts.
import { ROLES, knowledge, sideOf, allowed } from "./roles.js";
import { pending, assassinSeat } from "./rules.js";
import { card, back, token } from "./art.js";
import { el } from "../../utils.js";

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

const names = (g, list) => list.map(i => g.players[i].name).join(", ");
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
      if (g.leader === i && !g.done) tok("leader", "Leader");
      if (g.lady === i && !g.done) tok("lady", "Lady of the Lake");
      if (team.includes(i) && !g.done) tok("team", "On the team");
      if (g.phase === "vote" && i in g.votes) tok("voted", "Has voted");
      else if (last) tok(last.votes[i] ? "approve" : "reject", last.votes[i] ? "Approved the last team" : "Turned down the last team");
      if (g.phase === "quest" && i in g.cards) tok("voted", "Has played a card");
      const label = g.done || i === me ? ROLES[g.roles[i]].name : known[i] || "";
      seat.append(tokens, el("b", "av-name", p.name + (ctx.you(i) ? " (you)" : "")), el("small", null, label));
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
    else if (!r && g.need[q] > 1) d.append(el("small", null, "2 fails"));
    d.title = r ? `Quest ${q + 1}: ${names(g, r.team)}, ${r.fails} fail${r.fails === 1 ? "" : "s"}` : `Quest ${q + 1}: ${n} players`;
    return d;
  });
  const rejects = el("div", "av-rejects");
  rejects.title = "Teams turned down in a row: five and evil wins";
  for (let k = 0; k < 5; k++) rejects.append(el("i", k < g.rejects ? "on" : null));
  const row = [el("div", "av-quests"), rejects];
  row[0].append(...quests);
  if (g.switches) {
    const flips = el("div", "av-flips");
    flips.title = "Lancelot cards turned before quests 3, 4 and 5";
    flips.innerHTML = g.flips.map(f => token(f)).join("") + "";
    row.push(flips);
  }
  ui.track.replaceChildren(...row);
}

// This device's player: their card, what they know, and the buttons for their move.
function drawMe(g, ctx, me, curtain, known, size) {
  ui.me.replaceChildren();
  if (curtain !== undefined) {
    const b = el("button", null, `I'm ${g.players[curtain].name}: show my card`);
    b.onclick = () => { shown = curtain; redraw(); };
    ui.me.append(el("p", "note", `Pass the device to ${g.players[curtain].name}, with nobody else looking.`), b);
    return;
  }
  if (me === null) return;
  const role = ROLES[g.roles[me]], side = sideOf(g, me), facts = el("div", "av-facts");
  const cardEl = el("div", "av-mine"); cardEl.innerHTML = card(g.roles[me], role.team);
  facts.append(el("b", null, `${role.name}${side !== role.team ? ` (now ${side})` : ""}`), el("small", null, role.line));
  const labels = {};
  known.forEach((k, i) => { if (k) (labels[k] = labels[k] || []).push(i); });
  for (const [k, list] of Object.entries(labels)) facts.append(el("p", "note", `${names(g, list)}: ${k}`));
  const acts = el("div", "av-acts"), say = t => acts.append(el("p", "note", t));
  const done = () => { shown = null; };
  if (g.done) say(g.why);
  else if (g.phase === "team" && g.leader === me) {
    say(`Tap ${size} players for quest ${g.quest + 1}.`);
    const b = el("button", null, `Propose team (${pick.length}/${size})`);
    b.disabled = pick.length !== size;
    b.onclick = () => { ctx.act({ t: "team", team: pick }, me); pick = []; done(); };
    acts.append(b);
  } else if (g.phase === "vote" && !(me in g.votes)) {
    say(`Send ${names(g, g.team)}?`);
    acts.append(button(token("approve") + " Approve", "ghost", () => { done(); ctx.act({ t: "vote", yes: true }, me); }),
      button(token("reject") + " Reject", "ghost", () => { done(); ctx.act({ t: "vote", yes: false }, me); }));
  } else if (g.phase === "quest" && g.team.includes(me) && !(me in g.cards)) {
    const may = allowed(g, me);
    for (const fail of [false, true]) {
      const b = button(token(fail ? "fail" : "success") + (fail ? " Fail" : " Success"), "ghost", () => { done(); ctx.act({ t: "card", fail }, me); });
      b.disabled = !may.includes(fail ? "fail" : "success");
      acts.append(b);
    }
  } else if (g.phase === "lady" && g.lady === me) say("Tap a player to see which side they're on.");
  else if (g.phase === "assassin" && assassinSeat(g) === me) say("Tap the player you think is Merlin.");
  ui.me.append(cardEl, facts, acts);
}

// Every team put forward, oldest first, with how it went.
function drawLog(g) {
  const open = ui.log.open;
  ui.log.replaceChildren(el("summary", null, `Record (${g.proposals.length} teams)`));
  ui.log.open = open;
  for (const p of g.proposals) {
    const r = p.ok && g.results.find(r => r.quest === p.quest), yes = p.votes.filter(Boolean).length;
    const line = el("p", "note");
    line.innerHTML = `Quest ${p.quest + 1}: ${g.players[p.leader].name} → ${names(g, p.team)} · ${yes}–${p.votes.length - yes} `
      + p.votes.map(v => token(v ? "approve" : "reject", "av-tok-s")).join("")
      + (r ? ` · ${r.fails ? r.fails + " fail" + (r.fails > 1 ? "s" : "") : "success"}` : "");
    ui.log.append(line);
  }
  for (const c of g.checks) ui.log.append(el("p", "note", `The Lady: ${g.players[c.by].name} looked at ${g.players[c.of].name}.`));
}
