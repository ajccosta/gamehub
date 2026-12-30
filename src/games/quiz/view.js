// The quiz on the screen, the same for a phone and for the big screen: what is asked, the answers and the clock, then who
// got it right and where everybody stands. A device without a seat of its own (`ctx.mine` empty) shows it all and has no
// buttons. What a question shows comes from art.js, how it is answered from boards.js.
import { ranking, active } from "./rules.js";
import { typeById } from "./types.js";
import { KINDS } from "./kinds.js";
import { BOARDS, button } from "./boards.js";
import { picture, pictureKey, typeIcon, typeColour } from "./art.js";
import { MINE } from "./sounds.js";
import { el } from "../../utils.js";
import { ready, play } from "../../sound.js";
import { scope, num, who } from "../../i18n.js";

const { t, tr } = scope("quiz");
let root, ui, ctx, G, timer = 0, draft = {}, at = "", peeked = -1;

const me = () => ctx.mine.length && !G.players[ctx.mine[0]].out ? ctx.mine[0] : -1;
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
// Builds `node`'s children again only when `key` changed, so a button isn't replaced under a finger.
function fill(node, key, build) {
  key = JSON.stringify(key);
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.replaceChildren(...build().filter(Boolean));
}
const send = a => ctx.act({ ...a, turn: G.n }, me());
const art = (svg, cls) => { const s = el("span", cls); s.innerHTML = svg; return s; };

export const view = {
  mount(stage, c) {
    ctx = c; G = null; at = ""; draft = {};
    if (!c.quiet) ready();
    root = el("div", "qz");
    ui = { head: el("div", "qz-head"), what: el("span", "qz-what"), count: el("span", "qz-count"), clock: el("b", "qz-clock"), bar: el("div", "qz-bar"), left: el("i"),
      ask: el("p", "qz-ask"), body: el("div", "qz-body"), about: el("div", "qz-about"), board: el("div", "qz-board ui-scale"), verdict: el("div", "qz-verdict"), foot: el("div", "qz-foot ui-scale"), table: el("ol", "qz-table") };
    ui.ask.setAttribute("aria-live", "polite");
    ui.verdict.setAttribute("aria-live", "polite");
    ui.head.append(ui.what, ui.count, ui.clock);
    ui.bar.append(ui.left);
    ui.body.append(ui.about, ui.board);
    root.append(ui.head, ui.bar, ui.ask, ui.body, ui.verdict, ui.table, ui.foot);
    stage.append(root);
    clearInterval(timer);
    timer = setInterval(beat, 200);
    if (!c.quiet) addEventListener("keydown", keys);
  },
  render(g, c) {
    const was = at;
    ctx = c; G = g; at = `${g.n} ${g.phase} ${g.done}`;
    if (was !== at) { draft = {}; peeked = -1; if (was && !g.done && g.phase === "reveal" && !c.quiet) hear(); }
    draw();
  },
  gone() { clearInterval(timer); removeEventListener("keydown", keys); },
};

function hear() {
  const seat = me();
  if (seat >= 0) play(G.gains[seat] && G.gains[seat].pts ? MINE.right : MINE.wrong);
}
// The keyboard types numbers and moves the pin. Enter on a button that has the focus is that button's.
function keys(e) {
  if (!root.isConnected) return removeEventListener("keydown", keys);
  if (!G || G.done || G.phase !== "ask" || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, dialog") || (e.key === "Enter" && e.target.closest?.("button"))) return;
  const c = board();
  if (c.open && BOARDS[G.q.kind].key?.(c, e.key)) e.preventDefault();
}
const leftOf = () => Math.max(0, Math.min(1, (G.ends - ctx.now()) / (G.ends - G.at)));
function beat() {
  if (!root.isConnected) return clearInterval(timer);
  if (!G) return;
  drawClock();
  if (G.phase === "ask" && G.q.about && G.q.about.peek) drawAbout();
}
function drawClock() {
  const asking = !G.done && G.phase === "ask", s = asking ? Math.ceil(Math.max(0, G.ends - ctx.now()) / 1000) : 0;
  setText(ui.clock, asking ? num(s) : "");
  ui.clock.classList.toggle("soon", asking && s <= 5);
  ui.bar.classList.toggle("soon", asking && s <= 5);
  ui.left.style.transform = `scaleX(${G.done ? 0 : leftOf()})`;
}

// What boards.js needs to know to draw this question here.
function board() {
  const g = G, seat = me(), over = g.phase === "reveal", mine = seat >= 0 ? g.answers[seat] : null, given = mine ? mine.v : draft.sent;
  const people = f => g.players.map((p, i) => ({ ...p, v: g.answers[i] && g.answers[i].v })).filter(p => p.v !== undefined && p.v !== null && f(p.v));
  return {
    q: g.q, over, given, draft, open: !over && seat >= 0 && given === undefined, redraw: draw,
    send: v => { draft.sent = v; send({ t: "answer", v }); if (G === g) draw(); },
    by: i => people(v => g.q.kind === "choice" ? v === i : g.q.kind === "many" && v.includes(i)),
    get pins() { return people(() => true); },
  };
}

function draw() {
  const g = G, q = g.q, phase = g.done ? "done" : g.phase, type = typeById(g.type);
  root.dataset.phase = phase;
  root.classList.toggle("watch", me() < 0);
  root.style.setProperty("--qz", typeColour(g.type));
  fill(ui.what, [g.type, phase === "done"], () => phase === "done" ? [el("b", null, t("The end"))] : [art(typeIcon(g.type), "qz-icon"), el("b", null, tr(type.name))]);
  setText(ui.count, t("{n} of {all}", { n: g.n + 1, all: g.total }));
  drawClock();
  const asked = phase === "ask" || phase === "reveal";
  ui.ask.hidden = !asked; ui.body.hidden = phase === "done"; ui.board.hidden = !asked;
  if (asked) setText(ui.ask, tr(q.ask));
  drawAbout();
  if (asked) { const c = board(); root.dataset.kind = q.kind; fill(ui.board, [g.n, phase, c.given, draft, c.open, c.over && g.answers], () => BOARDS[q.kind].draw(c)); }
  drawVerdict(phase);
  drawFoot(phase);
  drawTable(phase);
}
function drawAbout() {
  const g = G, q = g.q;
  if (g.done) return;
  if (g.phase === "ready") {
    ui.about.hidden = false;
    ui.about.className = "qz-about title";
    return fill(ui.about, ["title", g.n], () => [art(typeIcon(g.type), "qz-big"), el("b", null, tr(typeById(g.type).name)), el("span", null, t("Question {n} of {all}", { n: g.n + 1, all: g.total }))]);
  }
  const a = q.about;
  ui.about.hidden = !a;
  root.classList.toggle("plain", !a);
  if (!a) return;
  const pic = pictureKey(a);
  ui.about.className = "qz-about " + (pic ? "picture" : "text");
  // A flag that comes bit by bit is all there with a little time left.
  const opened = a.peek && g.phase === "ask" ? Math.floor(Math.min(1, (1 - leftOf()) / .85) * 24) / 24 : 1;
  fill(ui.about, [g.n, a, opened], () => {
    if (!pic) return [el("b", null, tr(a.text))];
    const s = art(picture(a, { opened }), "qz-pic");
    s.setAttribute("role", "img");
    s.setAttribute("aria-label", tr(typeById(q.type).name));
    return [s];
  });
}

// How you did, and what else there is to know about the answer.
function drawVerdict(phase) {
  const g = G, seat = me();
  ui.verdict.hidden = phase !== "reveal";
  if (phase !== "reveal") return;
  const x = seat < 0 ? null : g.gains[seat], q = g.q, nearest = KINDS[q.kind].nearest;
  const line = seat < 0 ? "" : !x ? t("No answer") : x.best ? t("The closest!") : x.share === 1 ? t("Right!") : x.pts ? nearest ? t("Not far off") : t("Partly right") : nearest ? t("Too far off") : t("Wrong");
  ui.verdict.className = "qz-verdict " + (seat < 0 ? "" : x && x.pts ? "good" : "bad");
  fill(ui.verdict, [g.n, seat, x], () => [line && el("b", null, line), x && x.pts > 0 && el("b", "qz-gain", "+" + num(x.pts)), q.after && !Array.isArray(q.after) && el("span", null, tr(q.after))]);
}

function drawFoot(phase) {
  const g = G, seat = me(), on = active(g), given = seat >= 0 && (g.answers[seat] || draft.sent !== undefined), went = g.went.includes(seat);
  ui.foot.hidden = phase === "done";
  fill(ui.foot, [g.n, phase, g.answers.map(Boolean), g.went, given, seat, on], () => {
    if (phase === "ready") return [seat >= 0 && button(t("Start"), "primary qz-go", () => send({ t: "start" }))];
    if (phase === "reveal") return [seat >= 0 && (went ? el("span", "qz-wait", t("Waiting for the others…")) : button(g.n + 1 < g.total ? t("Next question") : t("See who won"), "primary qz-go", () => send({ t: "next" })))];
    const faces = el("span", "qz-faces");
    for (const i of on) { const f = el("i", g.answers[i] ? "in" : ""); f.style.setProperty("--c", g.players[i].color); f.title = who(g.players[i].name); faces.append(f); }
    return [faces, el("span", "qz-wait", (given ? t("Your answer is in.") + " " : "") + t("{n} of {all} answered", { n: on.filter(i => g.answers[i]).length, all: on.length }))];
  });
}
function drawTable(phase) {
  const g = G, show = phase === "reveal" || phase === "done";
  ui.table.hidden = !show;
  if (!show) return;
  fill(ui.table, [g.n, phase, g.scores, g.players.map(p => !!p.out), ctx.mine], () => ranking(g).map((i, k) => {
    const li = el("li", [i === me() && "you", g.players[i].out && "out"].filter(Boolean).join(" ")), a = g.answers[i], said = phase === "reveal" && a && BOARDS[g.q.kind].said, x = g.gains[i];
    li.style.setProperty("--c", g.players[i].color);
    const place = ranking(g).findIndex(j => g.scores[j] === g.scores[i] && g.hits[j] === g.hits[i]) + 1;
    li.append(el("span", "qz-place", String(place || k + 1)), el("b", "qz-name", who(g.players[i].name)), el("span", "qz-said", said ? said(g.q, a.v) : phase === "done" ? t("{n} right", { n: g.hits[i] }) : ""),
      el("span", "qz-gain", phase === "reveal" && x && x.pts ? "+" + num(x.pts) : ""), el("b", "qz-score", num(g.scores[i])));
    return li;
  }));
}
