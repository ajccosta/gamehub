// Playing the hub with a game controller. Every frame it looks at the controllers and does one of two things:
//   choosing   a highlight goes between what can be chosen right now (nav.js), and the right stick is a mouse
//              (pointer.js): the menus, the lobby, sheets, and every game of choices
//   direct     the game takes the buttons itself, as its view's `pad` says (direct.js, games/index.js)
// The small button on the left (Share, View) goes between the two in a game played directly, and the one on the
// right (Options, Menu) opens the overview. The hints under the board come from the same tables.
//
// To the rest of the hub, and to the other devices, a controller is nothing new: it presses what's on the page or
// calls what the game's keys call.
import { $, el } from "../utils.js";
import { t, msg, gameText, language, onLanguage } from "../i18n.js";
import { notice, onStage } from "../ui.js";
import { state } from "../state.js";
import { openSheet, closeSheet, sheetOpen, onSheet } from "../sheets.js";
import { stepBack } from "../app.js";
import { gameById } from "../games/index.js";
import { pref, prefControl, onPref } from "../prefs.js";
import { glyph, BUTTONS, STICKS } from "./layouts.js";
import { makePads } from "./pads.js";
import { makeDirect } from "./direct.js";
import { hand } from "./pointer.js";
import { makeUsing, HANDS } from "./using.js";
import { choices, toward, nearest, rectOf, pointOn, scrollerOf } from "./nav.js";
import { listFor, slide, writeIn, typing, typeKey, keepTyping, TYPED } from "./boxes.js";
import { assign, assigning, mapOf, forget } from "./assign.js";
import { startRumble, feel, shake } from "./rumble.js";
import { makeLender } from "./lend.js";
import { onScreen } from "../hands.js";
import { anyPhone, onPhone, openPhones, phoneRaws, showFace } from "./phones.js";

const pads = makePads(mapOf), direct = makeDirect(), using = makeUsing();
let back = [], now = [], inUse = null, last = 0, frame = 0;
let menu = false;       // in a game played directly: choosing with the highlight for now
let game = null;        // whose sounds are felt, and whom `menu` was for
let kinds = ["other"];  // of the controllers in use: theirs are the pictures shown

const shown = id => { const e = $(id); return !!e && !e.hidden; };
const plugged = () => { try { return [...navigator.getGamepads()]; } catch { return []; } };
const raws = () => plugged().concat(phoneRaws());
// Another window in front keeps a plugged-in controller to itself; a phone is only ever meant for this one.
const awake = raw => !document.hidden && (!!(raw && raw.phone) || document.hasFocus());

// --- what's on screen ---------------------------------------------------------------------------------------------

// The top one of what covers the rest, or the page itself.
function layerNow() {
  const boxes = document.querySelectorAll("dialog[open]");
  if (boxes.length) return boxes[boxes.length - 1];
  if (sheetOpen()) return [...document.querySelectorAll(".sheet")].find(s => !s.hidden);
  for (const id of ["result", "player-view", "review"]) if (shown(id)) return $(id);
  return document.body.classList.contains("stage-only") ? $("stage") : document.body;
}
const bare = layer => layer === document.body || layer === $("stage");
// The game that takes the buttons itself now -> {game, g, ctx, spec}, or null.
function directNow(layer) {
  const p = shown("game") && bare(layer) && onStage(), spec = p && p.game.view.pad;
  if (!spec || !spec.controls || p.over || !p.ctx.mine.length) return null;
  return !spec.when || spec.when(p.g, p.ctx) ? { ...p, spec } : null;
}

// --- the highlight ------------------------------------------------------------------------------------------------

const cover = el("div", "pad-cover"), ring = el("div", "pad-ring"), arrow = el("div", "pad-arrow");
cover.append(ring, arrow);
arrow.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 2l15 11-7 1.2L8.4 21z" fill="#fff" stroke="#1d2233" stroke-width="2" stroke-linejoin="round"/></svg>`;
let at = null, rect = null, layer = null, looked = 0, pointing = false;
const left = new WeakMap();   // where the highlight was on each layer
// Where it starts: what there is to do on each screen, the first of these found.
const FIRST = ["[data-first]", "#rematch", "#start", ".game-card.on", ".primary", "[aria-pressed=true]", ".on"];

const look = () => {
  const p = onStage(), pick = shown("game") && bare(layer) && p && p.game.view.pad && p.game.view.pad.pick;
  return choices(layer, { pick: typeof pick === "function" ? pick(p.g, p.ctx) : pick || null, stage: $("turner"), skip: ".pad-cover, .pad-strip, [inert]" });
};
const away = r => !r || r.bottom > innerHeight - 56 || r.top < 8;
// What the pointer is for on this board just now (`pad.point`), as {e, spec}: a paper to draw on, say.
function forPointer() {
  const p = shown("game") && bare(layer) ? onStage() : null, spec = p && p.game.view.pad && p.game.view.pad.point;
  const e = spec && $("turner").querySelector(spec.at);
  return e && rectOf(e) ? { e, spec } : null;
}
// Its words: what holding A does there only once the pointer is on it, as A still chooses the tools beside it.
function pointerWords() {
  const f = forPointer(), r = f && rectOf(f.e);
  return f && (pointing && inside(r) ? f.spec : { ...f.spec, a: null });
}
const inside = r => hand.x >= r.left && hand.x < r.right && hand.y >= r.top && hand.y < r.bottom;
let spot = null;        // where the pointer last was there
// Where the pointer comes up: there, where it was left or else in the middle; otherwise from the highlight.
function comeUp() {
  const f = forPointer();
  if (!f) { if (rect) hand.move(rect.left + rect.width / 2, rect.top + rect.height / 2); return; }
  const r = rectOf(f.e), back = spot && spot.e === f.e && spot.x < r.width && spot.y < r.height ? spot : { x: r.width / 2, y: r.height / 2 };
  hand.move(r.left + back.x, r.top + back.y);
}
const toView = e => e.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
const board = () => look().filter(it => $("turner").contains(it.e));
let ready = true;       // the board had something to choose when last looked at
function choose(it) {
  if (!it) return false;
  at = it.e; pointing = false;
  if (!it.at || away(rectOf(at))) toView(at);
  rect = rectOf(at);
  const p = pointOn(at, rect);
  if (p) hand.move(p.x, p.y, topAt(p, at));
  left.set(layer, at);
  return true;
}
const topAt = (p, e) => { const x = document.elementFromPoint(p.x, p.y); return x && e.contains(x) ? x : e; };
// The first choice on a layer: where it was, or what matters most there, or what's nearest the middle of the board.
// In a game only the board counts, unless it's `asked` for: nothing there means waiting, not the Leave button.
function begin(asked = false) {
  const playing = shown("game") && bare(layer), every = look(), here = playing ? every.filter(it => $("turner").contains(it.e)) : every;
  const all = here.length || !asked ? here : every;
  if (!all.length) { at = null; return false; }
  const was = all.find(it => it.e === left.get(layer));
  if (was) return choose(was);
  if (rect) return choose(nearest(all, rect.left + rect.width / 2, rect.top + rect.height / 2));
  if (playing) { const r = $("turner").getBoundingClientRect(); return choose(nearest(all, r.left + r.width / 2, r.top + r.height / 2)); }
  for (const sel of FIRST) { const it = all.find(it => it.e.matches(sel)); if (it) return choose(it); }
  return choose(all.find(it => !it.e.matches(".sheet-close") && !it.e.closest("header")) || all[0]);
}
function go(dx, dy) {
  if (pointing) { rect = { left: hand.x, right: hand.x, top: hand.y, bottom: hand.y, width: 0, height: 0 }; at = null; }
  if (at && at.type === "range" && dx) { slide(at, dx); return; }
  if (at && at.isConnected) rect = rectOf(at) || rect;
  if (!rect) return begin(true);
  const all = look().filter(it => it.e !== at);
  // Scrolled away from it: on from what's on screen now.
  if (rect.bottom < 0 || rect.top > innerHeight) { choose(nearest(all.filter(it => it.at), rect.left + rect.width / 2, rect.top < 0 ? 0 : innerHeight)); return; }
  if (!choose(toward(rect, all, dx, dy, at)) && !(at && at.isConnected) && !choose(nearest(all, rect.left, rect.top))) return;
}
// The next or the one before, as they come on the page.
function step(way) {
  const all = look().sort((a, b) => a.e.compareDocumentPosition(b.e) & 4 ? -1 : 1), i = all.findIndex(it => it.e === at);
  if (all.length) choose(all[(i + way + all.length) % all.length]);
}
function press() {
  if (!pointing && !(at && at.isConnected)) { begin(true); return; }
  if (pointing) return hand.press();
  if (!pointOn(at)) toView(at);
  if (at.localName === "select") return listFor(at);
  if (writes(at)) return writeIn(at);
  const p = pointOn(at);
  if (p) hand.move(p.x, p.y, topAt(p, at));
  hand.press(p ? topAt(p, at) : at);
}
function release() {
  if (!hand.pressing) return;
  // A field the pointer clicked is written in too.
  const on = document.elementFromPoint(hand.x, hand.y);
  hand.release();
  follow = performance.now() + 600;
  const field = pointing && on && on.closest("input, textarea, select");
  if (field && writes(field)) writeIn(field); else if (field && field.localName === "select") listFor(field);
  looked = 0;
}
let follow = 0;         // until when the highlight brings what it's on back into view: what was pressed may move it
const writes = e => e.isContentEditable || e.localName === "textarea" || e.localName === "input" && /^(text|search|email|url|tel|password|number)$/.test(e.type);

// The highlight's place on screen, each frame: things move, scroll and go.
function draw(on) {
  const host = layer && layer.localName === "dialog" ? layer : document.fullscreenElement || document.body;
  if (cover.parentNode !== host) host.append(cover);
  cover.hidden = !on;
  if (!on) return;
  const o = cover.getBoundingClientRect();
  ring.hidden = pointing || !at || !at.isConnected;
  if (!ring.hidden) {
    const r = rectOf(at);
    if (r) {
      if (performance.now() < follow && (r.bottom > innerHeight || r.top < 0)) toView(at);
      rect = r;
      ring.style.transform = `translate(${r.left - o.left - 4}px, ${r.top - o.top - 4}px)`;
      ring.style.width = r.width + 8 + "px"; ring.style.height = r.height + 8 + "px";
    } else ring.hidden = true;
  }
  arrow.hidden = !pointing;
  if (pointing) arrow.style.transform = `translate(${hand.x - o.left - 4}px, ${hand.y - o.top - 2}px)`;
}

function choosing(pad, dt, time) {
  keepTyping();
  const was = layer;
  layer = layerNow();
  if (was !== layer) { if (hand.pressing) hand.cancel(); at = null; if (bare(layer) && was && bare(was)) rect = null; else { rect = null; pointing = false; } looked = 0; }
  // Left on the buttons around the board while others played: back to the board when it has something to choose.
  if (at && !pointing && !hand.pressing && shown("game") && bare(layer) && !$("turner").contains(at)) {
    if (time - looked > 250) { looked = time; const some = board().length > 0; if (some && !ready) { at = rect = null; begin(); } ready = some; }
  } else ready = true;
  // Something has to be highlighted: the page may have been redrawn, or has something to choose only now.
  if (!pointing && !hand.pressing && !(at && at.isConnected && rectOf(at)) && time - looked > 180) { looked = time; at = null; begin(); }
  if (typing()) for (const b in TYPED) if (pad.again(b)) typeKey(TYPED[b]);
  const aim = pad.stick("aim"), wide = Math.max(innerWidth, innerHeight);
  if (aim.x || aim.y) {
    if (!pointing && !hand.pressing) comeUp();
    pointing = true;
    const fast = Math.hypot(aim.x, aim.y) * wide * .85 * dt;
    hand.move(Math.max(1, Math.min(innerWidth - 2, hand.x + aim.x * fast)), Math.max(1, Math.min(innerHeight - 2, hand.y + aim.y * fast)));
    const on = forPointer(), r = on && rectOf(on.e);
    if (r && inside(r)) spot = { e: on.e, x: hand.x - r.left, y: hand.y - r.top };
    const box = !hand.pressing && scrollerOf(document.elementFromPoint(hand.x, hand.y));
    if (box && (hand.y < 12 && aim.y < 0 || hand.y > innerHeight - 14 && aim.y > 0)) box.scrollTop += aim.y * 900 * dt;
  }
  if (!hand.pressing) {
    if (pad.again("left")) go(-1, 0); else if (pad.again("right")) go(1, 0);
    if (pad.again("up")) go(0, -1); else if (pad.again("down")) go(0, 1);
    if (!typing()) { if (pad.again("l1")) step(-1); else if (pad.again("r1")) step(1); }
  }
  const turn = pad.amount("r2") - pad.amount("l2");
  if (Math.abs(turn) > .1) {
    const from = pointing ? document.elementFromPoint(hand.x, hand.y) : at, box = scrollerOf(from && from.isConnected ? from : layer.querySelector(".sheet-in, .panel") || layer);
    if (box) box.scrollTop += turn * 1100 * dt;
    else if (time - wheeled > 60) { wheeled = time; if (!pointing) middle(); hand.wheel(turn * 60); }
  }
  if (pad.down("a") && time > calm) press();
  if (pad.up("a")) release();
  if (pad.down("b")) goBack();
}
const BREATH = 400;             // ms
let wheeled = 0, played = false, calm = 0;
const middle = () => { const r = $("turner").getBoundingClientRect(); hand.move(r.left + r.width / 2, r.top + r.height / 2); };
function goBack() {
  if (hand.pressing) return hand.cancel();
  if (shown("game") && bare(layer)) {
    if (menu) { menu = false; pads.quiet(); return; }
    const p = onStage(), own = p && p.game.view.pad && p.game.view.pad.back;
    if (own && own(p.g, p.ctx)) return;
    // What Escape takes back in a game, and nothing more.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    return;
  }
  stepBack(back);
}

// --- hints and the overview ---------------------------------------------------------------------------------------

const MOVES = [
  { on: "move", name: msg("Move") }, { on: "a", name: msg("Choose") }, { on: "b", name: msg("Back") },
  { on: "aim", name: msg("Pointer") }, { on: ["l1", "r1"], name: msg("Previous or next"), more: true },
  { on: ["l2", "r2"], name: msg("Scroll or zoom"), more: true },
];
const TYPING = [{ on: "a", name: msg("Write") }, { on: "x", name: msg("Delete") }, { on: "y", name: msg("Space") }, { on: "l1", name: msg("Capitals") }, { on: "r1", name: msg("More letters") }, { on: "start", name: msg("Done") }, { on: "b", name: msg("Cancel") }];
// A button's picture on each of `kinds`, once where they look the same.
const glyphs = (c, kinds) => [].concat(c.show || c.on).map(n => [...new Set(kinds.map(k => glyph(n, k)))].join("")).join("");
// A control in words: its pictures and what it does, or null when there's nothing to do with it now.
function line(c, say, kinds, p) {
  const name = typeof c.name === "function" ? p ? c.name(p.g, p.ctx) : null : c.name;
  if (!name) return null;
  const row = el("span", "pad-hint");
  row.innerHTML = glyphs(c, kinds);
  row.append(el("b", null, say(name)));
  return row;
}
// The highlight's own controls, with the words a game has for its pointer (`pad.point`, now or in general).
const moves = (rows, kinds, point) => rows.map(c => point && point[c.on]
  ? line({ ...c, name: point[c.on] }, point.tr, kinds) : line(c, x => t(x.k), kinds));
// A game's words, also when its controls come from another's folder.
const wordsOf = g => g.view && g.view.pad && g.view.pad.tr || gameText(g).tr;
const strip = el("div", "pad-strip"), stripes = { key: "" };
strip.setAttribute("aria-hidden", "true");
function hints(p) {
  const tr = p ? wordsOf(p.game) : null, hub = x => t(x.k);
  const rows = typing() ? TYPING.map(c => line(c, hub, kinds))
    : p ? p.spec.controls.filter(c => !c.more).map(c => line(c, tr, kinds, p)) : moves(MOVES.filter(c => !c.more), kinds, pointerWords());
  const spec = !p && menu;
  if (!typing()) {
    if (p || spec) rows.push(line({ on: "select", name: p ? msg("Other buttons") : msg("Back to playing") }, hub, kinds));
    if (!(p && p.spec.own)) rows.push(line({ on: "start", name: msg("Controls") }, hub, kinds));
  }
  const key = rows.map(r => r ? r.outerHTML : "").join("");
  const host = layer && layer.localName === "dialog" ? layer : shown("game") && bare(layer) && !document.body.classList.contains("stage-only") ? $("stage") : document.fullscreenElement || document.body;
  const loose = host !== $("stage") || document.body.classList.contains("stage-only");
  strip.classList.toggle("loose", loose);
  if (loose ? strip.parentNode !== host : strip.previousElementSibling !== host) loose ? host.append(strip) : host.after(strip);
  if (key !== stripes.key) { stripes.key = key; strip.replaceChildren(...rows.filter(Boolean)); }
}

// --- phones -------------------------------------------------------------------------------------------------------

let faced = 0;
// What a phone shows as its buttons (wire.js, readFace): the same tables as the hints, whole, so that what has
// nothing to do for now keeps its place there.
function faceNow() {
  const on = onStage(), g = shown("game") && on ? on.game : shown("lobby") && state.room ? gameById(state.room.gameId) : null;
  return faceOf({ g, play: menu ? null : directNow(layerNow()), menu, writing: typing(), point: pointerWords(), spec: g && g.view && g.view.pad, lent: canLend });
}
export function faceOf({ g, play, menu, writing, point, spec, lent }) {
  const hub = x => t(x.k), controls = [];
  const add = (on, text, off, steer) => controls.push({ on: [].concat(on), text, off: !!off, ...(steer && { steer }) });
  const own = !writing && play && play.spec.own && play.spec.own(), deaf = own && !lent(own);
  if (writing) for (const c of [MOVES[0], ...TYPING]) add(c.on, hub(c.name));
  else if (play) {
    const say = wordsOf(g);
    if (!deaf) for (const c of play.spec.controls) {
      const name = typeof c.name === "function" ? c.name(play.g, play.ctx) : c.name;
      add(c.on, name || c.all ? say(name || c.all) : "", !name && !!(c.all || typeof c.name === "function"), c.steer);
    }
    // Its own menus need more than left and right.
    if (own && !deaf && play.spec.controls.some(c => c.steer)) add("dpad", t("Menus"));
  } else for (const c of MOVES) { const own = point && point[c.on]; add(c.on, own ? point.tr(own) : hub(c.name)); }
  if (!writing) {
    if (play || menu) add("select", play ? t("Other buttons") : t("Back to playing"));
    if (!own) add("start", t("Controls"));
  }
  const note = deaf ? t("This game only takes controllers plugged in to the screen. From here, the small button reaches the buttons around it.") : !play && spec && spec.none ? wordsOf(g)(spec.none) : "";
  return { title: g ? g.name : "GameHub", lang: language(), kind: writing ? "write" : play ? "play" : "menu", note, buzz: !!pref("rumble"), controls };
}
// A game in a frame that reads the controllers itself (`pad.own`) finds the phones among them. A page from another
// site can't be reached, so a phone can't play that one.
const canLend = frame => { try { return !!frame.contentWindow.navigator; } catch { return false; } };
function lend(frame) {
  try {
    const nav = frame.contentWindow.navigator;
    if (nav.withPhones) return;
    const real = nav.getGamepads ? nav.getGamepads.bind(nav) : () => [], together = makeLender();
    nav.withPhones = true;
    nav.getGamepads = () => together(real(), phoneRaws());
  } catch {}
}

const SHEET = "pad-sheet";
function makeSheet() {
  const s = el("section", "sheet"), box = el("div", "sheet-in");
  s.id = SHEET; s.hidden = true;
  s.setAttribute("role", "dialog");
  s.append(box);
  document.body.append(s);
  onSheet(SHEET, { open: fillSheet });
}
function fillSheet() {
  const s = $(SHEET), box = s.firstChild, p = shown("game") ? onStage() : null;
  const g = p ? p.game : shown("lobby") && state.room ? gameById(state.room.gameId) : null, spec = g && g.view && g.view.pad;
  s.setAttribute("aria-label", t("Controller"));
  const head = el("div", "sheet-head"), close = el("button", "ghost small icon sheet-close", "✕");
  close.type = "button"; close.title = close.ariaLabel = t("Close");
  head.append(el("h2", null, t("Controller")), close);
  box.replaceChildren(head);
  const table = (title, rows) => { const list = el("div", "pad-table"); list.append(...rows.filter(Boolean)); box.append(el("h3", null, title), list); };
  if (spec && spec.controls) table(gameText(g).t(g.name), spec.controls.map(c => line(c.all ? { ...c, name: c.all } : c, wordsOf(g), kinds, p)));
  if (spec && spec.none) box.append(el("p", "note", wordsOf(g)(spec.none)));
  if (spec && spec.note) box.append(el("p", "note", wordsOf(g)(spec.note)));
  table(spec && spec.controls ? t("Menus and other buttons") : g ? gameText(g).t(g.name) : t("Menus"), moves(MOVES, kinds, spec && spec.point));
  if (spec && spec.controls) box.append(el("p", "note", t("The small button on the left goes between playing and the buttons on the screen.")));
  const buttons = el("div", "row"), b = (text, on) => { const x = el("button", "ghost", text); x.type = "button"; x.addEventListener("click", on); buttons.append(x); };
  b(t("Use a phone as a controller"), () => { closeSheet(); openPhones(); });
  if (inUse && !inUse.raw.phone) {
    b(t("Assign the buttons"), () => ask(inUse));
    if (mapOf(inUse.id)) b(t("Forget my assignment"), () => { forget(inUse.id); fillSheet(); });
  }
  if (p) b(t("Leave the game"), () => { closeSheet(); menu = true; layer = layerNow(); at = null; const leave = look().find(it => it.e === $("leave-game")); if (leave) choose(leave); });
  const felt = el("div", "pref");
  felt.append(el("b", null, t("Controller vibration")), prefControl("rumble"));
  box.append(felt, buttons);
}
function ask(pad) {
  closeSheet();
  direct.release(); hand.cancel();
  assign(pad.raw, i => raws().find(r => r && r.index === i), () => { askAgain = performance.now() + 15e3; pads.quiet(); });
}
let askAgain = 0;
const keysDown = new Set();   // held on the keyboard

// --- the loop -----------------------------------------------------------------------------------------------------

// `inUse` is the controller that moves the highlight, or none. In the menus the instructions are for whatever was
// touched last; in a game `using` (using.js) says whose to show, as several may be in use at once.
function use(pad) {
  if (inUse === pad) return;
  inUse = pad;
  if (!game) alone();
  if (!pad) { mark(false); direct.release(); hand.cancel(); hand.away(); strip.remove(); cover.remove(); }
}
function mark(only) {
  document.body.classList.toggle("pad-on", !!inUse);
  document.body.classList.toggle("pad-only", !!inUse && only);
}
function alone() { if (inUse) kinds = [inUse.kind]; mark(true); }
function inGame(time) {
  using.people = onStage().ctx.mine.length;
  const { hands, pads: whose } = using.shown(time), on = now.filter(p => whose.includes(p.index));
  if (inUse && !on.length) use(null);
  if (on.length) kinds = [...new Set(on.map(p => p.kind))];
  mark(!hands);
}
// Another game, or none. With more people here than controllers, somebody will want the keys.
function changeGame(p, g, time) {
  game = g; menu = false; at = rect = null;     // the highlight starts afresh, not where Start was
  feel(g);
  if (!g) return alone();
  using.begin(time, [...(p.ctx.mine.length > now.length ? [HANDS] : []), ...(inUse ? [inUse.index] : [])]);
}
function turnOver(time) {
  frame = requestAnimationFrame(turnOver);
  const dt = Math.min(.05, (time - last) / 1000 || .016);
  last = time;
  const had = now;
  now = pads.read(raws(), time, awake);
  if (now.length !== had.length) changed(had);
  if (!now.length) { cancelAnimationFrame(frame); frame = 0; return; }
  if (assigning()) return;
  if (!now.some(p => awake(p.raw))) { rest(); return; }
  if (anyPhone() && time - faced > 150) { faced = time; showFace(faceNow()); }
  // One the browser doesn't know says nothing until its buttons are assigned: offered when any is pressed.
  const stranger = time > askAgain && now.find(p => !p.known && p.raw.buttons.some(b => b.pressed));
  if (stranger) { if (game) using.touch(stranger.index, time); use(stranger); ask(stranger); return; }
  const p = onStage(), g = shown("game") && p ? p.game : null, busy = now.filter(p => p.any);
  if (g !== game) changeGame(p, g, time);
  if (game) { if (keysDown.size) using.touch(HANDS, time); for (const p of busy) using.touch(p.index, time); }
  // The first press only brings the highlight, unless the game takes the buttons itself.
  if (busy.length && !busy.includes(inUse) && !(inUse && hand.pressing)) {
    const fresh = !inUse;
    use(busy[0]);
    if (fresh) { if (directNow(layerNow()) && !menu) played = true; else pads.quiet(); }
  }
  if (game) inGame(time);
  if (!inUse) return;
  const asked = b => now.some(p => p.down(b));
  let play = directNow(layerNow());
  if (play && asked("select")) { menu = !menu; pads.quiet(); direct.release(); at = rect = null; }
  if (asked("start") && !(play && !menu && play.spec.own) && !typing() && !document.querySelector("dialog[open]")) { sheetOpen(SHEET) ? closeSheet() : openSheet(SHEET); pads.quiet(); play = null; }
  // Between the two, what's held counts as let go; and the button being hammered when a game ends or asks
  // something doesn't answer at once.
  if (played !== !!(play && !menu)) { played = !played; pads.quiet(); if (!played) calm = time + (menu ? 0 : BREATH); }
  if (play && !menu) {
    if (hand.pressing) hand.cancel();
    layer = layerNow(); pointing = false; at = null;
    const own = play.spec.own && play.spec.own();
    if (own && document.activeElement !== own) own.focus({ preventScroll: true });
    if (own && anyPhone()) lend(own);
    direct.step(now, play.spec, play.game, play.g, play.ctx, dt);
    draw(false); hints(play);
  } else {
    direct.release();
    choosing(inUse, dt, time);
    layer = layerNow();
    draw(true); hints(null);
  }
}
// Nothing stays held when the page isn't looked at.
function rest() { direct.release(); hand.cancel(); pads.quiet(); }
function changed(before) {
  const had = before.length, { phone, owner } = now.length > had ? now[now.length - 1].raw : {}, name = owner && onScreen().nameOf(owner);
  notice(name ? t("{name} is now a controller", { name }) : phone ? t("Phone {n} is now a controller", { n: phone }) : now.length > had ? t("Controller connected") : t("Controller disconnected"));
  if (now.length > had) shake(.3, .5, 120);
  for (const p of before) if (!now.includes(p)) using.drop(p.index);
  if (!inUse || now.includes(inUse)) return;
  // The others play on, with what they hold.
  const next = game && now.find(p => using.shown(last).pads.includes(p.index));
  if (next) { hand.cancel(); use(next); } else { rest(); use(null); }
}

export function run(steps) {
  back = steps;
  document.head.append(Object.assign(el("link"), { rel: "stylesheet", href: new URL("./pad.css", import.meta.url).href }));
  makeSheet();
  startRumble(() => inUse && pref("rumble") ? now.map(p => p.raw) : []);
  onLanguage(() => { stripes.key = ""; if (sheetOpen(SHEET)) fillSheet(); });
  onPref(key => { if (key === "rumble" && sheetOpen(SHEET)) fillSheet(); });
  addEventListener("blur", () => { if (!document.hasFocus() && !(inUse && inUse.raw.phone)) rest(); });
  document.addEventListener("visibilitychange", rest);
  // Back to the mouse, the keyboard or a finger. In the menus the highlight and the hints go until the controller is
  // touched; in a game somebody else may be holding it, so `using` decides and nothing it holds is let go.
  let mouse = 0;
  const other = e => {
    if (!e.isTrusted || !inUse && !game) return;
    if (e.type === "keydown") keysDown.add(e.code);
    if (e.type === "pointermove" && (e.pointerType !== "mouse" || (mouse += Math.hypot(e.movementX, e.movementY)) < 40)) return;
    mouse = 0;
    if (game && !using.handsUsed(performance.now(), bare(layerNow()))) return;
    use(null);
  };
  // A Mac doesn't tell of keys let go while Command is held.
  addEventListener("keyup", e => { if (e.key === "Meta") keysDown.clear(); else keysDown.delete(e.code); }, true);
  addEventListener("blur", () => keysDown.clear());
  for (const type of ["pointerdown", "pointermove", "keydown"]) addEventListener(type, other, true);
  const start = () => { if (!frame) frame = requestAnimationFrame(turnOver); };
  addEventListener("gamepadconnected", start);
  onPhone(start);
  start();
}
export { BUTTONS, STICKS };
