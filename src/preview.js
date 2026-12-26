// Hovering a game card on the home screen shows that game being played: its own view, drawn at a
// real screen's size and shrunk into a floating panel, with automatic players making a move a second
// through the game's `demo` hook (see games/index.js). Nothing here knows any game's rules.
import { readSettings } from "./settings.js";
import { loadGame, loaded } from "./games/load.js";
import { trouble } from "./loading.js";
import { t } from "./i18n.js";
import { $, el, colorFor } from "./utils.js";
import { forgetView } from "./ui.js";
import { AI_NAMES as NAMES } from "./ai/levels.js";

const SCREEN = { w: 960, h: 680 };   // the size the view lays itself out for, before shrinking
const PANEL_W = 520;   // at most; narrower on a small screen
const OPEN_AFTER = 250, HOLD = 900, STEP = 1000, REST = 3500, MAX_REFUSED = 25;
const SLOP = 10;   // px a held finger may drift before it counts as scrolling

let run = null; // {game, card, g, ctx, timer, refused}

// Make a card show its game's preview while hovered (with a mouse), focused from the keyboard, or
// held down for about a second (with a finger); the preview closes when the finger lifts, and that
// lift doesn't also pick the card.
export function previewOn(card, game) {
  if (!game.demo) return;
  let wait = null, press = null;
  const open = after => { clearTimeout(wait); wait = setTimeout(() => startPreview(card, game), after); };
  const close = () => { clearTimeout(wait); if (run && run.card === card) stopPreview(); };
  card.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") open(OPEN_AFTER); });
  card.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") close(); });
  card.addEventListener("focus", () => { if (card.matches(":focus-visible")) open(OPEN_AFTER); });
  card.addEventListener("blur", close);
  card.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch") return;
    press = { x: e.clientX, y: e.clientY };
    open(HOLD);
  });
  card.addEventListener("pointermove", e => {
    if (press && !(run && run.card === card) && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) { press = null; clearTimeout(wait); }
  });
  const lift = () => {
    if (!press) return;
    press = null;
    if (run && run.card === card) { swallowClick(); close(); } else clearTimeout(wait);
  };
  card.addEventListener("pointerup", lift);
  card.addEventListener("pointercancel", lift);
  // No long-press menu or text selection over a held card.
  card.addEventListener("contextmenu", e => { if (press) e.preventDefault(); });
  // The cards are redrawn when one is picked: keep playing on the new card under the pointer.
  if (run && run.game === game && card.matches(":hover")) { run.card = card; place(card); }
}

// The click that follows lifting a finger off a previewed card: drop it before it reaches the card.
function swallowClick() {
  const eat = e => { e.preventDefault(); e.stopPropagation(); };
  addEventListener("click", eat, { capture: true, once: true });
  setTimeout(() => removeEventListener("click", eat, { capture: true }), 400);
}

export function stopPreview() {
  if (!run) return;
  clearTimeout(run.timer);
  run = null;
  const box = $("preview");
  box.hidden = true;
  box.querySelector(".pv-screen").replaceChildren();
}

function startPreview(card, game) {
  stopPreview();
  const box = $("preview"), screen = box.querySelector(".pv-screen");
  box.querySelector(".pv-title").textContent = game.name;
  screen.style.width = SCREEN.w + "px";
  screen.style.height = SCREEN.h + "px";
  const w = Math.min(PANEL_W, innerWidth - 24);
  box.style.width = w + "px";
  box.hidden = false;
  // The frame is the panel less its padding.
  box.style.setProperty("--pv-scale", box.querySelector(".pv-frame").clientWidth / SCREEN.w);
  place(card);
  const mine = run = { game, card, timer: null }, say = s => { box.querySelector(".pv-status").textContent = s; };
  if (loaded(game)) { deal(); return; }
  say(t("Loading {game}…", { game: game.name }));
  loadGame(game.id).then(() => { if (run === mine) deal(); }, e => { if (run === mine) say(trouble(game, e).text); });
}

// A fresh game with a few automatic players, on the game's own view.
function deal() {
  const { game } = run, screen = $("preview").querySelector(".pv-screen");
  const n = Math.min(game.maxPlayers, Math.max(game.minPlayers, 3));
  const names = [...NAMES].sort(() => Math.random() - .5);
  const seats = Array.from({ length: n }, (_, i) => ({ name: names[i % names.length], color: colorFor(i), ctrl: "demo", online: true }));
  run.g = game.newGame(seats.map(({ name, color }) => ({ name, color })), readSettings(game.settings), Date.now());
  run.refused = 0;
  run.ctx = { mine: [], seats, you: () => false, viewing: null, quiet: true, now: Date.now, act() {}, live() {}, redraw() {} };
  forgetView();
  screen.replaceChildren();
  game.view.mount(screen, run.ctx);
  draw();
  run.timer = setTimeout(step, STEP);
}

function draw() {
  const { game, g, ctx } = run, turn = game.turnOf(g);
  if (game.pickPlayer) ctx.viewing = turn >= 0 ? turn : 0;
  game.view.render(g, ctx);
  $("preview").querySelector(".pv-status").textContent = game.status(g, ctx);
}

function step() {
  if (!run) return;
  const { game } = run;
  // Let the board finish animating the last move first.
  if (game.view.busy && game.view.busy()) { run.timer = setTimeout(step, 200); return; }
  if (game.result(run.g)) { run.timer = setTimeout(deal, REST); return; }
  const d = game.demo(run.g, Math.random);
  const next = d && game.act(run.g, d.seat ?? game.turnOf(run.g), d.action, Date.now());
  if (next) { run.g = next; run.refused = 0; draw(); }
  else if (++run.refused > MAX_REFUSED) { deal(); return; }
  run.timer = setTimeout(step, next ? STEP : 50);
}

// Beside the card where there's room (right, then left), else under it; always on screen.
function place(card) {
  const box = $("preview"), r = card.getBoundingClientRect(), gap = 12, m = 8;
  const w = box.offsetWidth, h = box.offsetHeight, vw = innerWidth, vh = innerHeight;
  let x = r.right + gap <= vw - w - m ? r.right + gap : r.left - gap - w >= m ? r.left - gap - w : r.left;
  let y = x === r.left ? r.bottom + gap : r.top + r.height / 2 - h / 2;
  if (x === r.left && y + h > vh - m) y = r.top - gap - h;
  box.style.left = Math.max(m, Math.min(x, vw - w - m)) + "px";
  box.style.top = Math.max(m, Math.min(y, vh - h - m)) + "px";
}
