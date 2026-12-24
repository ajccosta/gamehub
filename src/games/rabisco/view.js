// Rabisco's table: the time and the word (or its letters so far), the paper, the drawer's tools or the
// guessers' field, and the guesses. The paper shows the game's drawing plus whatever has come on the
// live channel since; the drawer's own device is ahead of both and sends what's new (see ink.js). The
// field sits above the paper so a phone's keyboard never covers it, and the rest shrinks to fit.
import { hint, hasGot, isGuesser, teamOf, GUESS_MAX } from "./rules.js";
import { W, H, BW, BH, PALETTE, PAPER, RADII, OP_CHARS, THIN, makeBoard, carriesOn, validOp, validOps, penOp, fillOp, point, pointAt } from "./ink.js";
import { TOOLS, tool, dot } from "./art.js";
import { el } from "../../utils.js";
import { scope, language, who as shown } from "../../i18n.js";

const { t, tr } = scope("rabisco");

const LIVE_MS = 50, KEEP_MS = 2500;   // how often what's new goes out live, and into the game
const LIVE_CHARS = 240;               // letters in one live message, which the hub caps at 300 in all
const KEYBOARD = 120;                 // px the visible page loses when it's a keyboard that opened
// The palette as the canvas wants it: a 32-bit colour per entry (red in the lowest byte).
const RGBA = PALETTE.map(c => { const n = parseInt(c.slice(1), 16); return (0xff000000 | (n & 255) << 16 | (n & 0xff00) | n >> 16) >>> 0; });

let root, ui, ctx, G, board, image, dots, timer = 0, painting = false;
let ink;    // the drawing on this device: {turn, rev, ops}; the op and letter to send live next; when it last had news to keep
let pen;    // {tool, color, width}, and the finger or mouse drawing now
let drawnFor;  // what the paper's note and the guesses were last drawn for

const me = () => ctx.mine.length ? ctx.mine[0] : -1;
const drawing = () => !!G && !G.done && G.phase === "draw" && me() === G.drawer;
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export const view = {
  keep: true,   // the drawer's stroke and the guess being typed outlive a change of language: render changes the texts
  mount(stage, c) {
    ctx = c; G = null; ink = null; drawnFor = {};
    pen = { tool: "pen", color: 1, width: 1, id: null };
    board = makeBoard();
    root = el("div", "rb");
    ui = { top: el("div", "rb-top ui-scale"), time: el("b", "rb-time"), word: el("div", "rb-word"), round: el("span", "rb-round"), texts: [] };
    ui.top.append(ui.time, ui.word, ui.round);
    buildForm();
    const paper = el("div", "rb-paper"), sheet = el("div", "rb-sheet");
    ui.canvas = el("canvas");
    ui.canvas.width = BW; ui.canvas.height = BH;
    ui.c2d = ui.canvas.getContext("2d");
    image = ui.c2d.createImageData(BW, BH);
    dots = new Uint32Array(image.data.buffer).fill(RGBA[PAPER]);
    ui.c2d.putImageData(image, 0, 0);
    ui.note = el("div", "rb-note ui-scale");
    sheet.append(ui.canvas, ui.note);
    paper.append(sheet);
    buildTools();
    ui.log = el("ul", "rb-log ui-scale");
    root.append(ui.top, ui.form, paper, ui.tools, ui.log);
    stage.append(root);
    ui.canvas.addEventListener("pointerdown", down);
    ui.canvas.addEventListener("pointermove", move);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) ui.canvas.addEventListener(type, up);
    // touch-action covers most browsers; older iPhones scroll and zoom unless the touch itself is refused.
    for (const type of ["touchstart", "touchmove"]) ui.canvas.addEventListener(type, e => { if (drawing()) e.preventDefault(); }, { passive: false });
    if (window.visualViewport) for (const type of ["resize", "scroll"]) visualViewport.addEventListener(type, fit);  // the same fit: added once
    clearInterval(timer);
    timer = setInterval(beat, LIVE_MS);
  },

  render(g, c) {
    ctx = c; G = g;
    if (drawnFor.lang !== language()) {
      drawnFor = { focus: drawnFor.focus, word: drawnFor.word, lang: language() };
      for (const say of ui.texts) say();
    }
    // The drawer's own drawing is ahead of the game's; others' may be, by what came live.
    if (!ink || ink.turn !== g.turn || g.rev > ink.rev || (!drawing() && (g.rev !== ink.rev || !carriesOn(ink.ops, g.ops)))) {
      const same = ink && ink.turn === g.turn;
      ink = { turn: g.turn, rev: g.rev, ops: g.ops.slice(), op: g.ops.length, char: 0, kept: 0 };
      if (!same) { pen.id = null; pen.tool = "pen"; pen.color = 1; ui.input.value = ""; }
      paint();
    }
    if (!drawing()) pen.id = null;
    const seat = me(), guesser = !g.done && isGuesser(g, seat);
    root.classList.toggle("drawing", drawing());
    ui.form.hidden = !guesser;
    ui.tools.hidden = !drawing();
    if (!guesser) fit();
    drawTools();
    drawNote();
    drawLog();
    const last = guesser && g.log.filter(l => l.s === seat).pop();
    setText(ui.said, last && last.k === "right" ? t("Got it!") : last && last.k === "close" ? t("Close!") : "");
    const key = `${g.turn} ${g.phase}`;
    // A new drawing puts a computer's keyboard in the field, unless it's in use (the chat, say).
    const idle = !document.activeElement || document.activeElement === document.body;
    if (guesser && g.phase === "draw" && drawnFor.focus !== key && idle && matchMedia("(pointer: fine)").matches) ui.input.focus({ preventScroll: true });
    drawnFor.focus = key;
    drawTop();
  },

  // New letters of op `i` from its letter `k` on. A gap (letters missed) waits for the game's drawing.
  live(seat, d) {
    if (!G || !ink || seat !== G.drawer || G.phase !== "draw" || drawing() || !d || d.n !== ink.turn || d.r !== ink.rev || typeof d.d !== "string") return;
    const { ops } = ink, last = ops.length - 1;
    const next = d.i === ops.length && d.k === 0 ? d.d : d.i === last && last >= 0 && d.k === ops[last].length ? ops[last] + d.d : null;
    if (next === null || !validOp(next)) return;
    const grown = [...ops.slice(0, d.i), next];
    if (!validOps(grown)) return;
    ink.ops = grown;
    paint();
  },
};

// ---- the drawer's hand

const spot = e => {
  const r = ui.canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
};
// Adds an op, or carries on the last one with `more`, unless the paper is full.
function put(op, more = "") {
  const ops = more ? [...ink.ops.slice(0, -1), op + more] : [...ink.ops, op];
  const full = !validOps(ops);
  ui.full.hidden = !full;
  if (full) return false;
  if (!ink.kept) ink.kept = Date.now();
  ink.ops = ops;
  paint();
  return true;
}
function down(e) {
  if (!drawing() || pen.id !== null || e.button > 0) return;
  e.preventDefault();
  const [x, y] = spot(e);
  if (pen.tool === "fill") { put(fillOp(pen.color, x, y)); return; }
  if (!put(penOp(pen.tool === "eraser" ? PAPER : pen.color, pen.width) + point(x, y))) return;
  pen.id = e.pointerId;
  try { ui.canvas.setPointerCapture(e.pointerId); } catch {}
}
function move(e) {
  if (e.pointerId !== pen.id || !drawing()) return;
  const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  for (const p of all.length ? all : [e]) stretch(spot(p), THIN);
}
function up(e) {
  if (e.pointerId !== pen.id) return;
  if (e.type === "pointerup" && drawing()) stretch(spot(e), 1);
  pen.id = null;
}
// Takes the stroke on to a point at least `least` away; a very long stroke goes on as a new op.
function stretch([x, y], least) {
  const op = ink.ops[ink.ops.length - 1];
  if (pen.id === null || !op) return;
  const from = op.slice(-4), [px, py] = pointAt(op, op.length - 4), to = point(x, y);
  if (to === from || Math.hypot(x - px, y - py) < least) return;
  if (!(op.length + 4 > OP_CHARS ? put(op.slice(0, 2) + from + to) : put(op, to))) pen.id = null;
}
// Undo and clear: back to the first `n` ops, at once.
function cut(n) {
  if (!drawing() || !ink.ops.length) return;
  pen.id = null;
  ink.ops = ink.ops.slice(0, n);
  ink.rev++;
  ink.op = n; ink.char = 0;
  ui.full.hidden = true;
  paint();
  keep();
}

// ---- sending it

function beat() {
  if (!root.isConnected) { clearInterval(timer); return; }
  if (!G) return;
  drawTop();
  if (!drawing()) return;
  sendLive();
  if (ink.kept && Date.now() - ink.kept >= KEEP_MS) keep();
}
function sendLive() {
  while (ink.op < ink.ops.length) {
    const op = ink.ops[ink.op];
    // The first message of a stroke has its two letters of colour and width besides the points.
    while (ink.char < op.length) {
      const d = op.slice(ink.char, ink.char + LIVE_CHARS + (ink.char ? 0 : 2)), k = ink.char;
      ink.char += d.length;
      ctx.live({ n: ink.turn, r: ink.rev, i: ink.op, k, d }, me());
    }
    if (ink.op === ink.ops.length - 1) return;
    ink.op++; ink.char = 0;
  }
}
// Puts what the game's drawing lacks into it, compared with the last game seen, so anything a dropped
// connection swallowed goes again.
function keep() {
  const { ops, rev, turn } = ink;
  let k = 0;
  while (k < ops.length && ops[k] === G.ops[k]) k++;
  const behind = rev !== G.rev || k < ops.length;
  ink.kept = behind ? Date.now() : 0;
  if (behind) ctx.act({ t: "draw", turn, rev, keep: k, ops: ops.slice(k) }, me());
}

// ---- the screen

// Paints what's new onto the bitmap now, and the bitmap onto the canvas with the next frame.
function paint() {
  board.show(ink.ops);
  if (painting || !board.dirty) return;
  painting = true;
  requestAnimationFrame(() => {
    painting = false;
    if (!board.dirty) return;
    const [x0, y0, x1, y1] = board.dirty;
    board.dirty = null;
    for (let y = y0; y < y1; y++) for (let i = y * BW + x0, end = y * BW + x1; i < end; i++) dots[i] = RGBA[board.px[i]];
    ui.c2d.putImageData(image, 0, 0, x0, y0, x1 - x0, y1 - y0);
  });
}

// The time left, and the word: whole for the drawer, for who has guessed it and once the turn is over.
function drawTop() {
  const left = G.done ? 0 : Math.max(0, Math.ceil((G.ends - ctx.now()) / 1000)), seat = me();
  setText(ui.time, G.done ? "" : String(left));
  ui.time.classList.toggle("low", G.phase === "draw" && left <= 10);
  setText(ui.round, t("Round {n}/{total}", { n: G.round, total: G.set.rounds }));
  const knows = G.phase === "reveal" || seat === G.drawer || hasGot(G, seat);
  const letters = G.phase === "pick" ? [] : knows ? [...G.word] : hint(G, ctx.now());
  const key = JSON.stringify(letters);
  if (drawnFor.word === key) return;
  drawnFor.word = key;
  ui.word.classList.toggle("whole", knows);
  // Words stay in one piece when the line wraps.
  const parts = [el("span")];
  for (const c of letters) if (c === " ") parts.push(el("span")); else parts[parts.length - 1].append(el("i", c === null ? "blank" : null, c === null ? "\u00a0" : c));
  ui.word.replaceChildren(...parts);
}

// Over the paper: the drawer's three words, who is choosing, or how the turn went. Redrawn only when
// that changes, so a tap isn't lost to someone else's move.
function drawNote() {
  const mine = me() === G.drawer, key = `${G.turn} ${G.phase} ${G.done} ${mine}`;
  if (drawnFor.note === key) return;
  drawnFor.note = key;
  ui.note.replaceChildren();
  ui.note.className = `rb-note ui-scale ${G.phase}`;
  ui.note.hidden = G.phase === "draw" || G.done;
  const { turn } = G, name = i => ctx.you(i) ? t("You") : shown(G.players[i].name);
  if (G.phase === "pick" && mine) {
    ui.note.append(el("b", null, t("Pick a word to draw")), ...G.choices.map((w, i) => {
      const b = el("button", null, w);
      b.type = "button";
      b.onclick = () => ctx.act({ t: "pick", i, turn }, me());
      return b;
    }));
  } else if (G.phase === "pick") ui.note.append(el("b", null, t("{name} is picking a word…", { name: name(G.drawer) })));
  else if (G.phase === "reveal") {
    const gains = [...G.got.map(x => [x.s, x.pts]), ...(G.drew ? [[G.drawer, G.drew]] : [])];
    ui.note.append(el("b", null, G.word), el("span", null, gains.length ? gains.map(([s, pts]) => G.teams ? t("{name} got it: +{pts} for team {n}", { name: name(s), pts, n: teamOf(G, s) + 1 }) : `${name(s)} +${pts}`).join(" · ") : t("Nobody got it")));
    if (mine) {
      const b = el("button", "small", t("Next turn"));
      b.type = "button";
      b.onclick = () => ctx.act({ t: "next", turn }, me());
      ui.note.append(b);
    }
  }
}

// The guesses, newest first. Only the player who made a close one is told so.
function drawLog() {
  const last = G.log[G.log.length - 1], key = `${G.turn} ${last ? last.n : 0}`;
  if (drawnFor.log === key) return;
  drawnFor.log = key;
  ui.log.replaceChildren(...G.log.slice().reverse().map(l => {
    const mine = ctx.mine.includes(l.s), close = mine && l.k === "close";
    const li = el("li", l.k === "right" ? "right" : close ? "close" : null), who = el("b", null, shown(G.players[l.s].name));
    who.style.color = G.players[l.s].color;
    li.append(who, l.k === "right" ? t(" got it!") : ` ${l.x}`);
    if (close) li.append(el("em", null, t(" close!")));
    return li;
  }));
}

function buildForm() {
  ui.form = el("form", "rb-form ui-scale");
  ui.input = el("input");
  Object.assign(ui.input, { type: "text", maxLength: GUESS_MAX, autocomplete: "off", spellcheck: false, enterKeyHint: "send" });
  for (const [k, v] of [["autocorrect", "off"], ["autocapitalize", "off"]]) ui.input.setAttribute(k, v);
  ui.said = el("span", "rb-said");
  ui.said.setAttribute("aria-live", "polite");
  const send = el("button");
  ui.texts.push(() => { ui.input.placeholder = t("Type your guess"); ui.input.setAttribute("aria-label", t("Your guess")); send.textContent = t("Guess"); });
  send.addEventListener("mousedown", e => e.preventDefault());   // the field keeps the keyboard
  ui.form.append(ui.input, ui.said, send);
  ui.form.addEventListener("submit", e => {
    e.preventDefault();
    const x = ui.input.value.trim();
    if (!x || !G || G.phase !== "draw" || hasGot(G, me())) return;
    ui.input.value = "";
    ctx.act({ t: "guess", x, turn: G.turn }, me());
  });
  for (const type of ["focus", "blur"]) ui.input.addEventListener(type, fit);
}

function buildTools() {
  ui.tools = el("div", "rb-tools ui-scale");
  ui.buttons = [];
  const button = (cls, label, html, on, tap) => {
    const b = el("button", cls);
    b.type = "button";
    ui.texts.push(() => { b.title = label(); b.setAttribute("aria-label", label()); });
    if (html) b.innerHTML = html;
    b.onclick = () => { tap(); drawTools(); };
    if (on) ui.buttons.push([b, on]);
    return b;
  };
  const row = (cls, list) => { const r = el("div", cls); r.append(...list); return r; };
  const pick = id => button("rb-tool", () => tr(TOOLS[id].name), tool(id), () => pen.tool === id, () => { pen.tool = id; });
  const colors = PALETTE.map((c, i) => {
    const b = button("rb-color", () => t("Colour {n}", { n: i + 1 }), "", () => pen.color === i && pen.tool !== "eraser", () => { pen.color = i; if (pen.tool === "eraser") pen.tool = "pen"; });
    b.style.background = c;
    return b;
  });
  const widths = RADII.map((r, i) => button("rb-tool", () => t("Width {n}", { n: i + 1 }), dot(r), () => pen.width === i && pen.tool !== "fill", () => { pen.width = i; if (pen.tool === "fill") pen.tool = "pen"; }));
  ui.full = el("p", "note");
  ui.texts.push(() => { ui.full.textContent = t("The paper is full: undo or clear to draw more."); });
  ui.full.hidden = true;
  ui.tools.append(row("rb-colors", colors), row("rb-row", [pick("pen"), pick("fill"), pick("eraser"), ...widths,
    button("rb-tool", () => tr(TOOLS.undo.name), tool("undo"), null, () => cut(ink.ops.length - 1)),
    button("rb-tool", () => tr(TOOLS.clear.name), tool("clear"), null, () => cut(0))]), ui.full);
}
function drawTools() {
  for (const [b, on] of ui.buttons) { b.classList.toggle("on", on()); b.setAttribute("aria-pressed", on()); }
}

// With a phone's keyboard open the page keeps its size and the keyboard covers the bottom of it: fit the
// game into what's left, and (style.css) put the hub's header away meanwhile.
function fit() {
  if (!root || !root.isConnected || !window.visualViewport) return;
  const v = visualViewport, typing = !ui.form.hidden && document.activeElement === ui.input && innerHeight - v.height * v.scale > KEYBOARD;
  root.classList.toggle("typing", typing);
  root.style.height = typing ? `${Math.max(160, v.offsetTop + v.height - root.getBoundingClientRect().top - 6)}px` : "";
}
