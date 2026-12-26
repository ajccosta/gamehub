// Reviewing a finished game, the way chess sites do: step through it on the game's own board while
// the computer (ai/review.js, in a worker) rates every move, from best to blunder, and says what the
// best move was. A graph follows each player's chances, and each player gets an accuracy score.
// From any position the computer can show its best few moves and play one out, the way chess sites
// let you leave the game and see how the engine would have gone on.
//
// Works for any game with an `ai` hook. It takes {gameId, seats: [{name, color}], history} with the
// history the host records (host.js `record`): the start, then moves the game's own act replays,
// and `entries` when the analysis comes with it (a shared game, share.js).
import { gameById } from "./games/index.js";
import { needGame, here } from "./loading.js";
import { $, el } from "./utils.js";
import { review as runReview, think, topMoves } from "./ai/client.js";
import { CLASSES, FORCED, classify, summary, winChance } from "./ai/review.js";
import { reviewable } from "./ai/levels.js";
import { forgetView, render } from "./ui.js";
import { t as tx, tr, who as shownName, onLanguage } from "./i18n.js";
import { encodeGame, gameLink, codeInHash } from "./share.js";

const THINK_MS = 400;   // per move: about a minute for a long game, and it fills in as it goes
const EXPLORE = { top: 3, ms: 500, plies: 8, lineMs: 300, wait: 250 };   // the computer's picks and lines
let rv = null;          // {game, gameId, seats, history, states, steps, entries, at, best, stop, ex}
let kept = null;        // {key, entries} of the last review that finished, so reopening it is instant
let exploring = false;  // the computer's picks stay open from one position to the next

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

export async function openReview(data) {
  const game = data && gameById(data.gameId);
  if (!reviewable(game) || !data.history) return;
  if (!here(data.gameId, "review") && !await needGame(data.gameId, "review")) return;
  closeReview(true);
  const states = replay(game, data.history), steps = data.history.steps.slice(0, states.length - 1);
  const key = data.gameId + JSON.stringify(data.history.steps);
  const known = data.entries && data.entries.length === steps.length ? data.entries : kept && kept.key === key ? kept.entries : null;
  rv = { game, gameId: data.gameId, history: data.history, seats: data.seats, states, steps, entries: known ? known.slice() : steps.map(() => undefined), at: states.length - 1, best: false, names: new Map() };
  $("rv-title").textContent = tx("Review: {game}", { game: game.name });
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

// Everything again in the new language, the board included.
onLanguage(() => {
  if (!rv) return;
  const { game } = rv, stage = $("rv-stage");
  $("rv-title").textContent = tx("Review: {game}", { game: game.name });
  if (!game.view.keep) { stage.replaceChildren(); game.view.mount(stage, ctx()); }
  $("rv-moves").replaceChildren();
  rv.names.clear();
  show(rv.at);
});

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
const ctx = () => ({ mine: [], seats: rv.seats, you: () => false, viewing: null, now: Date.now, quiet: true, redraw() {}, act() {} });

// The engine's move was really better than the one played: two moves that both win are both "Best".
const missed = e => !!e && classify(e) !== CLASSES[0] && classify(e) !== FORCED && moveName(e.k, "best") !== moveName(e.k, "played");

const seatName = seat => shownName((rv.seats[seat] || {}).name || "");
// What the move of step k, "played" or "best", is called. The entry has a name from the computer's worker
// (or from whoever shared the game), in English (and cut short in a shared game), so it's named again here for this reader's language, once: a
// name can take working out.
function moveName(k, which) {
  const e = rv.entries[k], key = `${k} ${which}`;
  if (!rv.names.has(key)) rv.names.set(key, named(k, which, e));
  return rv.names.get(key);
}
function named(k, which, e) {
  const { ai } = rv.game;
  if (ai.describe) try {
    const pos = ai.encode(rv.states[k]), m = which === "played" && !ai.rate ? ai.moveOf(rv.steps[k].action, pos) : e[which];
    return ai.describe(m, pos);
  } catch {}
  return String(e[which + "Name"]);
}

// Shows the position after `at` steps (0 is the start), with the best move marked when the one played
// wasn't it, as chess sites draw their arrow; with `best`, the position before that move instead.
// While a line the computer played out is open, one of its positions instead (or, before its first move,
// the game's own position), with the line's next move marked.
function show(at) {
  rv.at = Math.max(0, Math.min(rv.states.length - 1, at));
  if (!rv.ex || rv.ex.at !== rv.at) explore();
  const e = rv.entries[rv.at - 1], best = rv.best && missed(e), ex = rv.ex;
  if (ex && ex.pick !== null) {
    const next = ex.line[ex.shown + 1], line = ex.shown < 0 ? rv.states[rv.at] : ex.line[ex.shown].state;
    if (rv.game.view.hint) rv.game.view.hint(next ? next.action : null, line);
    rv.game.view.render(line, ctx());
  } else {
    const before = rv.states[rv.at - 1];
    if (rv.game.view.hint) rv.game.view.hint(missed(e) ? rv.game.ai.action(e.best, rv.game.ai.encode(before)) : null, before);
    rv.game.view.render(rv.states[best ? rv.at - 1 : rv.at], ctx());
  }
  draw(true);
}

// Who moves in a game state (-1 when nobody can), and what a move is called there.
function turnIn(state) {
  const ai = rv.game.ai, pos = ai.encode(state);
  return ai.moves(pos).length ? ai.turn(pos) : -1;
}
function nameIn(state, action) {
  const ai = rv.game.ai, pos = ai.encode(state), m = ai.moveOf(action, pos);
  return m === null ? "…" : ai.describe ? ai.describe(m, pos) : String(m);
}

// The computer's picks where the game stands at rv.at: rv.ex = {at, seat, top, pick, line, shown,
// thinking}, top being [{action, name, value}] once it has looked (or an error), line the moves of the
// pick played out [{seat, action, state}], shown the one on the board (-1: the game's own).
function explore() {
  const at = rv.at, state = rv.states[at], seat = turnIn(state), ex = rv.ex = { at, seat, top: null, pick: null, line: [], shown: -1 };
  if (!exploring || seat < 0) return;
  // Only once the review stays on a position, so stepping through the game doesn't queue searches.
  setTimeout(() => {
    if (!rv || rv.ex !== ex) return;
    topMoves(rv.gameId, state, { ms: EXPLORE.ms, n: EXPLORE.top }).then(
      top => { if (rv && rv.ex === ex) { ex.top = top; drawExplore(); } },
      err => { if (rv && rv.ex === ex) { ex.top = String(err.message || err); drawExplore(); } });
  }, EXPLORE.wait);
}

// Plays the computer's k-th pick, then lets it carry on for both sides. The board stays where it is,
// with the pick marked; the moves join the line as they come, for the player to step through.
async function playOut(k) {
  const ex = rv.ex, run = ex.run = {}, game = rv.game;
  ex.pick = k; ex.line = []; ex.shown = -1; ex.thinking = true;
  let state = rv.states[ex.at], seat = ex.seat, action = ex.top[k].action;
  let at = (rv.steps[ex.at - 1] || {}).at || Date.now();
  while (ex.line.length < EXPLORE.plies) {
    const next = game.act(state, seat, action, at += 1000);
    if (!next) break;
    ex.line.push({ seat, action, state: next });
    if (ex.line.length === 1) show(rv.at); else drawExplore();
    state = next; seat = turnIn(state);
    if (seat < 0 || ex.line.length === EXPLORE.plies) break;
    const r = await think(rv.gameId, state, { ms: EXPLORE.lineMs }, undefined, seat).catch(() => null);
    if (!rv || rv.ex !== ex || ex.run !== run) return;
    if (!r || !r.action) break;
    action = r.action;
  }
  ex.thinking = false;
  drawExplore();
}

function draw(moved) {
  const { steps, entries, seats, at } = rv;
  const done = entries.filter(e => e !== undefined).length;
  $("rv-progress").textContent = rv.error ? tx("Couldn't finish: {why}", { why: String(rv.error) }) : done < steps.length ? tx("Analysing… {done}/{n}", { done, n: steps.length }) : "";
  $("rv-at").textContent = at ? tx("Move {k} of {n}", { k: at, n: steps.length }) : tx("Start##of a game");
  $("rv-first").disabled = $("rv-prev").disabled = at === 0;
  $("rv-next").disabled = $("rv-last").disabled = at === steps.length;
  drawMove(steps[at - 1], entries[at - 1]);
  drawExplore();
  drawGraph();
  drawSummary();
  drawList(moved);
}

// The move that led here: who, what, how good, and what was best. Always three lines, so the page
// below keeps still while stepping through the game.
function drawMove(step, e) {
  const box = $("rv-move"), [who, best, chance] = [el("div"), el("div"), el("div")];
  box.replaceChildren(who, best, chance);
  if (!step) { who.append(el("span", "note", tx("Step through the game with the arrows, or pick a move."))); return; }
  const seat = rv.seats[step.seat] || { name: "", color: "" }, name = seatName(step.seat);
  if (!step.action && step.seat < 0) { who.append(tx("Time ran out.")); return; }
  who.append(swatch(seat.color));
  if (!step.action) { who.append(tx("{name} left the game.", { name: name || tx("A player") })); return; }
  if (e === undefined) { who.append(tx("{name} played.", { name }) + " ", el("span", "note", tx("Analysing…"))); return; }
  if (!e) { who.append(tx("{name} played.", { name }) + " ", el("span", "note", tx("The computer can't judge this move."))); return; }
  const c = classify(e);
  who.append(tx("{name} played {move}", { name, move: moveName(rv.at - 1, "played") }) + " ", badge(c), el("b", null, tr(c.name)));
  if (missed(e)) {
    best.append(el("span", "rv-best", tx("{move} was best", { move: moveName(rv.at - 1, "best") })));
    const t = el("button", "ghost small", rv.best ? tx("Show what was played") : tx("Show it before the move"));
    t.addEventListener("click", () => { rv.best = !rv.best; show(rv.at); });
    best.append(t);
  }
  chance.append(el("span", "note", missed(e) ? tx("Chances: {a}, best play {b}", { a: pct(e.playedValue), b: pct(e.value) })
    : tx("Chances: {a}", { a: pct(e.playedValue) })));
}
const pct = v => tx("{n}%", { n: Math.round(100 * winChance(v)) });

// The computer's picks where the game stands, and the line it played out from one of them.
function drawExplore() {
  const box = $("rv-explore"), ex = rv.ex;
  const toggle = el("button", "ghost small", exploring ? tx("Hide the computer's moves") : tx("What would the computer play here?"));
  toggle.addEventListener("click", () => { exploring = !exploring; rv.ex = null; show(rv.at); });
  box.replaceChildren(toggle);
  if (!exploring || !ex) return;
  if (ex.seat < 0) { box.append(el("p", "note", tx("Nobody has a move here."))); return; }
  const seat = rv.seats[ex.seat] || { name: "", color: "" }, name = seatName(ex.seat), here = rv.states[ex.at];
  if (typeof ex.top === "string") { box.append(el("p", "note", tx("Couldn't look: {why}", { why: ex.top }))); return; }
  const head = el("p", "note");
  head.append(swatch(seat.color), ex.top ? tx("Best moves for {name}: pick one to see the computer play on", { name }) : tx("{name} to move. Thinking…", { name }));
  const picks = el("ol", "rv-picks");
  // Placeholders while it thinks, so the panel doesn't change height when the moves come in.
  for (let k = 0; k < EXPLORE.top; k++) {
    const t = ex.top && ex.top[k], b = el("button", "rv-pick" + (ex.pick === k ? " on" : ""));
    b.type = "button";
    b.disabled = !t;
    b.append(el("span", "rv-n", String(k + 1)), el("b", null, t ? nameIn(here, t.action) : ""), el("span", "note", t ? pct(t.value) : ""));
    if (t) b.addEventListener("click", () => playOut(k));
    const li = el("li");
    li.append(b);
    if (ex.top && k >= ex.top.length) li.style.visibility = "hidden";
    picks.append(li);
  }
  box.append(head, picks);
  if (ex.pick === null) return;
  const line = el("div", "rv-line-moves");
  for (const [label, d, off] of [["◀", -1, ex.shown < 0], ["▶", 1, ex.shown >= ex.line.length - 1]]) {
    const b = el("button", "ghost small", label);
    b.type = "button";
    b.disabled = off;
    b.setAttribute("aria-label", d < 0 ? tx("Previous move in the line") : tx("Next move in the line"));
    b.addEventListener("click", () => stepLine(d));
    line.append(b);
  }
  ex.line.forEach((ply, k) => {
    const b = el("button", "rv-ply" + (ex.shown === k ? " on" : ""));
    b.type = "button";
    b.append(swatch((rv.seats[ply.seat] || {}).color), nameIn(k ? ex.line[k - 1].state : here, ply.action));
    b.addEventListener("click", () => { ex.shown = k; show(rv.at); });
    line.append(b);
  });
  if (ex.thinking) line.append(el("span", "note", "…"));
  const back = el("button", "ghost small", tx("Back to the game"));
  back.addEventListener("click", () => { ex.run = null; ex.pick = null; ex.line = []; ex.shown = -1; show(rv.at); });
  box.append(line, back);
}

// A move along the open line (-1 is the position it starts from). False when no line is open.
function stepLine(d) {
  const ex = rv.ex;
  if (!ex || ex.pick === null) return false;
  ex.shown = Math.max(-1, Math.min(ex.line.length - 1, ex.shown + d));
  show(rv.at);
  return true;
}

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
  head.append(el("th"), el("th", null, tx("Accuracy")), ...kinds.map(c => { const th = el("th"); th.title = tr(c.name); th.append(badge(c)); return th; }));
  $("rv-summary").replaceChildren(head, ...rows.filter(r => r.moves).map(r => {
    const tr = el("tr"), who = el("th");
    who.append(swatch(rv.seats[r.seat].color), seatName(r.seat));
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
    b.replaceChildren(swatch(seat.color), el("span", "rv-n", String(k + 1)), s.action ? (e ? moveName(k, "played") : e === null ? nameIn(rv.states[k], s.action) : "…") : tx("left##the game"));
    if (missed(e)) b.append(el("span", "rv-alt", tx("best {move}", { move: moveName(k, "best") })));
    if (c) b.append(badge(c));
  });
  // Games that name their moves in words get a row for each.
  list.classList.toggle("wide", [...rv.names.values()].some(n => n.length > 14));
  const on = list.children[rv.at - 1];
  // Scrolls the list alone: scrollIntoView would scroll the whole review too, away from the board.
  if (moved && on) {
    const top = on.offsetTop - 6, bottom = top + on.offsetHeight + 12 - list.clientHeight;
    list.scrollTop = Math.max(bottom, Math.min(top, list.scrollTop));
  }
}

const badge = c => { const b = el("span", "rv-badge", c.mark); b.style.setProperty("--c", c.color); b.title = tr(c.name); return b; };
function swatch(color) { const s = el("span", "swatch"); s.style.background = color || "var(--line)"; return s; }

$("rv-close").addEventListener("click", () => closeReview());
// Copies a link to this game (with its analysis once that has finished).
$("rv-share").addEventListener("click", async () => {
  const b = $("rv-share"), url = gameLink(await encodeGame({ gameId: rv.gameId, seats: rv.seats, history: rv.history }, rv.entries));
  try { await navigator.clipboard.writeText(url); b.textContent = tx("Link copied"); }
  catch { prompt(tx("Link to this game"), url); }
  setTimeout(() => b.textContent = tx("Share"), 2500);
});
for (const [id, to] of [["rv-first", () => 0], ["rv-prev", () => rv.at - 1], ["rv-next", () => rv.at + 1], ["rv-last", () => rv.steps.length]])
  $(id).addEventListener("click", () => { rv.best = false; show(to()); });
addEventListener("keydown", e => {
  if (!rv || e.target.closest("input, textarea, select")) return;
  const to = { ArrowLeft: rv.at - 1, ArrowRight: rv.at + 1, Home: 0, End: rv.steps.length }[e.key];
  if (e.key === "Escape") closeReview();
  // With a line open, the arrows step through it.
  else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && stepLine(e.key === "ArrowLeft" ? -1 : 1)) e.preventDefault();
  else if (to !== undefined) { e.preventDefault(); rv.best = false; show(to); }
});
