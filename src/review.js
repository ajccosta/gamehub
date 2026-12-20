// Reviewing a finished game, the way chess sites do: step through it on the game's own board while
// the computer (ai/review.js, in a worker) rates every move, from best to blunder, and says what the
// best move was. A graph follows each player's chances, and each player gets an accuracy score.
//
// Works for any game with an `ai` hook. It takes {gameId, seats: [{name, color}], history} with the
// history the host records (host.js `record`): the start, then moves the game's own act replays,
// and `entries` when the analysis comes with it (a shared game, share.js).
import { gameById } from "./games/index.js";
import { $, el } from "./utils.js";
import { review as runReview } from "./ai/client.js";
import { CLASSES, FORCED, classify, summary, winChance } from "./ai/review.js";
import { reviewable } from "./ai/levels.js";
import { forgetView, render } from "./ui.js";
import { encodeGame, gameLink, codeInHash } from "./share.js";

const THINK_MS = 400;   // per move: about a minute for a long game, and it fills in as it goes
let rv = null;          // {game, gameId, seats, history, states, steps, entries, at, best, stop}
let kept = null;        // {key, entries} of the last review that finished, so reopening it is instant

export const reviewing = () => !!rv;

// Every state the game went through, by replaying its moves; stops early if one doesn't replay.
function replay(game, history) {
  const states = [history.start];
  for (const s of history.steps) {
    const next = s.state || game.act(states[states.length - 1], s.seat, s.action, s.at);
    if (!next) break;
    states.push(next);
  }
  return states;
}

export function openReview(data) {
  const game = data && gameById(data.gameId);
  if (!reviewable(game) || !data.history) return;
  closeReview(true);
  const states = replay(game, data.history), steps = data.history.steps.slice(0, states.length - 1);
  const key = data.gameId + JSON.stringify(data.history.steps);
  const known = data.entries && data.entries.length === steps.length ? data.entries : kept && kept.key === key ? kept.entries : null;
  rv = { game, gameId: data.gameId, history: data.history, seats: data.seats, states, steps, entries: known ? known.slice() : steps.map(() => undefined), at: states.length - 1, best: false };
  $("rv-title").textContent = `Review: ${game.name}`;
  $("review").hidden = false;
  const stage = $("rv-stage");
  stage.replaceChildren();
  stage.dataset.game = game.id;
  game.view.mount(stage, ctx());
  const history = { start: states[0], steps: steps.map((s, k) => ({ seat: s.seat, action: s.action || null, state: states[k + 1] })) };
  const mine = rv;
  if (!known) rv.stop = runReview(game.id, history, { ms: THINK_MS },
    (k, entry) => { if (rv !== mine) return; rv.entries[k] = entry; draw(false); },
    err => {
      if (rv !== mine) return;
      rv.error = err;
      if (!err) kept = { key, entries: rv.entries.slice() };
      draw(false);
    });
  show(rv.at);
}

export function closeReview(quiet) {
  if (!rv) return;
  if (rv.stop) rv.stop();
  rv = null;
  $("review").hidden = true;
  $("rv-stage").replaceChildren();
  // A shared game's link has done its job: a reload shouldn't open it again.
  if (codeInHash()) history.replaceState(null, "", location.pathname + location.search);
  // The game screen remounts its view, which the review had borrowed.
  forgetView();
  if (!quiet) render();
}

// The board can't be played on here.
const ctx = () => ({ mine: [], seats: rv.seats, you: () => false, viewing: null, now: Date.now, redraw() {}, act() {} });

// The engine's move was really better than the one played: two moves that both win are both "Best".
const missed = e => !!e && classify(e) !== CLASSES[0] && classify(e) !== FORCED && e.bestName !== e.playedName;

// Shows the position after `at` steps (0 is the start), with the best move marked when the one played
// wasn't it, as chess sites draw their arrow; with `best`, the position before that move instead.
function show(at) {
  rv.at = Math.max(0, Math.min(rv.states.length - 1, at));
  const e = rv.entries[rv.at - 1], best = rv.best && missed(e);
  if (rv.game.view.hint) rv.game.view.hint(missed(e) ? rv.game.ai.action(e.best, rv.game.ai.encode(rv.states[rv.at - 1])) : null);
  rv.game.view.render(rv.states[best ? rv.at - 1 : rv.at], ctx());
  draw(true);
}

function draw(moved) {
  const { steps, entries, seats, at } = rv;
  const done = entries.filter(e => e !== undefined).length;
  $("rv-progress").textContent = rv.error ? `Couldn't finish: ${rv.error}` : done < steps.length ? `Analysing… ${done}/${steps.length}` : "";
  $("rv-at").textContent = at ? `Move ${at} of ${steps.length}` : "Start";
  $("rv-first").disabled = $("rv-prev").disabled = at === 0;
  $("rv-next").disabled = $("rv-last").disabled = at === steps.length;
  drawMove(steps[at - 1], entries[at - 1]);
  drawGraph();
  drawSummary();
  drawList(moved);
}

// The move that led here: who, what, how good, and what was best. Always three lines, so the page
// below keeps still while stepping through the game.
function drawMove(step, e) {
  const box = $("rv-move"), [who, best, chance] = [el("div"), el("div"), el("div")];
  box.replaceChildren(who, best, chance);
  if (!step) { who.append(el("span", "note", "Step through the game with the arrows, or pick a move.")); return; }
  const seat = rv.seats[step.seat] || { name: "", color: "" };
  who.append(swatch(seat.color));
  if (!step.action) { who.append(`${seat.name || "A player"} left the game.`); return; }
  if (e === undefined) { who.append(`${seat.name} played. `, el("span", "note", "Analysing…")); return; }
  if (!e) { who.append(`${seat.name} played.`); return; }
  const c = classify(e);
  who.append(`${seat.name} played ${e.playedName} `, badge(c), el("b", null, c.name));
  if (missed(e)) {
    best.append(el("span", "rv-best", `${e.bestName} was best`));
    const t = el("button", "ghost small", rv.best ? "Show what was played" : "Show it before the move");
    t.addEventListener("click", () => { rv.best = !rv.best; show(rv.at); });
    best.append(t);
  }
  chance.append(el("span", "note", `Chances: ${pct(e.playedValue)}${missed(e) ? `, best play ${pct(e.value)}` : ""}`));
}
const pct = v => Math.round(100 * winChance(v)) + "%";

// One line per player: their chances right after each of their moves.
function drawGraph() {
  const svg = $("rv-graph"), n = Math.max(1, rv.steps.length), ns = "http://www.w3.org/2000/svg";
  const make = (tag, attrs) => { const x = document.createElementNS(ns, tag); for (const k in attrs) x.setAttribute(k, attrs[k]); return x; };
  const X = k => (k + 1) / n * 300, Y = v => 100 - winChance(v) * 100;
  const kids = [make("line", { x1: 0, x2: 300, y1: 50, y2: 50, class: "rv-mid" })];
  rv.seats.forEach((s, seat) => {
    const pts = rv.entries.map((e, k) => e && e.seat === seat ? `${X(k).toFixed(1)},${Y(e.playedValue).toFixed(1)}` : null).filter(Boolean);
    if (pts.length) kids.push(make("polyline", { points: pts.join(" "), stroke: s.color, class: "rv-line" }));
  });
  if (rv.at) kids.push(make("line", { x1: X(rv.at - 1), x2: X(rv.at - 1), y1: 0, y2: 100, class: "rv-now" }));
  svg.replaceChildren(...kids);
  svg.onclick = ev => { const r = svg.getBoundingClientRect(); rv.best = false; show(Math.round((ev.clientX - r.left) / r.width * n)); };
}

// Accuracy and how many moves of each kind, per player.
function drawSummary() {
  const rows = summary(rv.entries, rv.seats), kinds = [...CLASSES, FORCED];
  const head = el("tr");
  head.append(el("th"), el("th", null, "Accuracy"), ...kinds.map(c => { const th = el("th"); th.title = c.name; th.append(badge(c)); return th; }));
  $("rv-summary").replaceChildren(head, ...rows.filter(r => r.moves).map(r => {
    const tr = el("tr"), who = el("th");
    who.append(swatch(rv.seats[r.seat].color), rv.seats[r.seat].name);
    tr.append(who, el("td", "rv-acc", r.accuracy === null ? "–" : r.accuracy.toFixed(0)), ...kinds.map(c => el("td", null, String(r.counts[c.id] || ""))));
    return tr;
  }));
}

// Every move, marked by how good it was; the one on the board is highlighted.
function drawList(moved) {
  const list = $("rv-moves");
  if (list.childElementCount !== rv.steps.length) list.replaceChildren(...rv.steps.map((_, k) => {
    const li = el("li"), b = el("button", "rv-step");
    b.type = "button";
    b.addEventListener("click", () => { rv.best = false; show(k + 1); });
    li.append(b);
    return li;
  }));
  rv.steps.forEach((s, k) => {
    const b = list.children[k].firstChild, e = rv.entries[k], seat = rv.seats[s.seat] || { name: "?", color: "" };
    const c = e ? classify(e) : null, key = `${k === rv.at - 1}|${c ? c.id : e}`;
    if (b.dataset.k === key) return;
    b.dataset.k = key;
    b.classList.toggle("on", k === rv.at - 1);
    b.replaceChildren(swatch(seat.color), el("span", "rv-n", String(k + 1)), s.action ? (e ? e.playedName : "…") : "left");
    if (missed(e)) b.append(el("span", "rv-alt", `best ${e.bestName}`));
    if (c) b.append(badge(c));
  });
  const on = list.children[rv.at - 1];
  // Scrolls the list alone: scrollIntoView would scroll the whole review too, away from the board.
  if (moved && on) {
    const top = on.offsetTop - 6, bottom = top + on.offsetHeight + 12 - list.clientHeight;
    list.scrollTop = Math.max(bottom, Math.min(top, list.scrollTop));
  }
}

const badge = c => { const b = el("span", "rv-badge", c.mark); b.style.setProperty("--c", c.color); b.title = c.name; return b; };
function swatch(color) { const s = el("span", "swatch"); s.style.background = color || "var(--line)"; return s; }

$("rv-close").addEventListener("click", () => closeReview());
// Copies a link to this game (with its analysis once that has finished).
$("rv-share").addEventListener("click", async () => {
  const b = $("rv-share"), url = gameLink(await encodeGame({ gameId: rv.gameId, seats: rv.seats, history: rv.history }, rv.entries));
  try { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; }
  catch { prompt("Link to this game", url); }
  setTimeout(() => b.textContent = "Share", 2500);
});
for (const [id, to] of [["rv-first", () => 0], ["rv-prev", () => rv.at - 1], ["rv-next", () => rv.at + 1], ["rv-last", () => rv.steps.length]])
  $(id).addEventListener("click", () => { rv.best = false; show(to()); });
addEventListener("keydown", e => {
  if (!rv || e.target.closest("input, textarea, select")) return;
  const to = { ArrowLeft: rv.at - 1, ArrowRight: rv.at + 1, Home: 0, End: rv.steps.length }[e.key];
  if (e.key === "Escape") closeReview();
  else if (to !== undefined) { e.preventDefault(); rv.best = false; show(to); }
});
