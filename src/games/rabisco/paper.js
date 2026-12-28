// The paper and the drawer's tools, for every game that draws (Rabisco, Desenrasca). The paper shows the
// game's drawing plus whatever has come on the live channel since; the drawer's own device is ahead of
// both and sends what's new (see ink.js). The game keeps {turn, phase, drawer, done, ops, rev}, is being
// drawn on while its phase is "draw", and takes a `draw` action through ink.js's redraw().
//
//   const paper = makePaper(word);   word(g) is the drawing's word once it's over and no secret, else "":
//                                    the drawing can then be saved (album.js). paper.el and paper.tools go where the view wants them; paper.sheet
//                                    is the sheet itself, to lay notes over
//   paper.render(g, ctx)             each render; true when it's a new turn's paper
//   paper.live(seat, data)           from the view's live()
//   paper.beat()                     from the view's timer, every BEAT_MS
//   paper.keep()                     puts the drawing into the game now, before a move that ends it
//   paper.say()                      the tools' names, at first and after a change of language
import { W, H, BW, BH, PALETTE, PAPER, RADII, OP_CHARS, THIN, makeBoard, carriesOn, validOp, validOps, penOp, fillOp, point, pointAt } from "./ink.js";
import { TOOLS, tool, dot } from "./art.js";
import { makeAlbum } from "./album.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("rabisco");

export const BEAT_MS = 50;            // how often what's new goes out live
const KEEP_MS = 2500;                 // and how often into the game
const LIVE_CHARS = 240;               // letters in one live message, which the hub caps at 300 in all
// The palette as the canvas wants it: a 32-bit colour per entry (red in the lowest byte).
const RGBA = PALETTE.map(c => { const n = parseInt(c.slice(1), 16); return (0xff000000 | (n & 255) << 16 | (n & 0xff00) | n >> 16) >>> 0; });

// Drawing with a controller, for the view's `pad` (src/pad): its pointer is the pen.
export const PEN = { at: ".rb-sheet.drawing canvas", aim: msg("Move the pen"), a: msg("Hold to draw"), tr };

export function makePaper(word) {
  let G = null, ctx = null, painting = false;
  let ink = null;    // the drawing on this device: {turn, rev, ops}; the op and letter to send live next; when it last had news to keep
  const pen = { tool: "pen", color: 1, width: 1, id: null };   // and the finger or mouse drawing now
  const texts = [], buttons = [];
  const drawing = () => !!G && !G.done && G.phase === "draw" && ctx.mine.includes(G.drawer);

  const board = makeBoard();
  const box = el("div", "rb-paper"), sheet = el("div", "rb-sheet"), canvas = el("canvas");
  canvas.width = BW; canvas.height = BH;
  const c2d = canvas.getContext("2d"), image = c2d.createImageData(BW, BH);
  const dots = new Uint32Array(image.data.buffer).fill(RGBA[PAPER]);
  c2d.putImageData(image, 0, 0);
  // An empty layer over the canvas in the paper's own units: it knows where a touch falls on the paper
  // however the hub has turned the screen toward the player (facing.js).
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  layer.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const album = makeAlbum();
  sheet.append(canvas, layer, album.el);
  box.append(sheet);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(type, up);
  // touch-action covers most browsers; older iPhones scroll and zoom unless the touch itself is refused.
  for (const type of ["touchstart", "touchmove"]) canvas.addEventListener(type, e => { if (drawing()) e.preventDefault(); }, { passive: false });
  const full = el("p", "note");
  const tools = buildTools();

  function render(g, c) {
    ctx = c; G = g;
    // The drawer's own drawing is ahead of the game's; others' may be, by what came live.
    const same = !!ink && ink.turn === g.turn;
    if (!same || g.rev > ink.rev || (!drawing() && (g.rev !== ink.rev || !carriesOn(ink.ops, g.ops)))) {
      ink = { turn: g.turn, rev: g.rev, ops: g.ops.slice(), op: g.ops.length, char: 0, kept: 0 };
      if (!same) { pen.id = null; pen.tool = "pen"; pen.color = 1; full.hidden = true; }
      paint();
    }
    if (!drawing()) pen.id = null;
    sheet.classList.toggle("drawing", drawing());
    tools.hidden = !drawing();
    drawTools();
    album.show(g, ctx, word(g), ink.ops);
    return !same;
  }

  // New letters of op `i` from its letter `k` on. A gap (letters missed) waits for the game's drawing.
  function live(seat, d) {
    if (!G || !ink || seat !== G.drawer || G.phase !== "draw" || drawing() || !d || d.n !== ink.turn || d.r !== ink.rev || typeof d.d !== "string") return;
    const { ops } = ink, last = ops.length - 1;
    const next = d.i === ops.length && d.k === 0 ? d.d : d.i === last && last >= 0 && d.k === ops[last].length ? ops[last] + d.d : null;
    if (next === null || !validOp(next)) return;
    const grown = [...ops.slice(0, d.i), next];
    if (!validOps(grown)) return;
    ink.ops = grown;
    paint();
  }

  // ---- the drawer's hand

  function spot(e) {
    const m = layer.getScreenCTM().inverse();
    return [m.a * e.clientX + m.c * e.clientY + m.e, m.b * e.clientX + m.d * e.clientY + m.f];
  }
  // Adds an op, or carries on the last one with `more`, unless the paper is full.
  function put(op, more = "") {
    const ops = more ? [...ink.ops.slice(0, -1), op + more] : [...ink.ops, op];
    const over = !validOps(ops);
    full.hidden = !over;
    if (over) return false;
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
    try { canvas.setPointerCapture(e.pointerId); } catch {}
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
    full.hidden = true;
    paint();
    keep();
  }

  // ---- sending it

  function beat() {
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
        ctx.live({ n: ink.turn, r: ink.rev, i: ink.op, k, d }, G.drawer);
      }
      if (ink.op === ink.ops.length - 1) return;
      ink.op++; ink.char = 0;
    }
  }
  // Puts what the game's drawing lacks into it, compared with the last game seen, so anything a dropped
  // connection swallowed goes again.
  function keep() {
    if (!drawing()) return;
    const { ops, rev, turn } = ink;
    let k = 0;
    while (k < ops.length && ops[k] === G.ops[k]) k++;
    const behind = rev !== G.rev || k < ops.length;
    ink.kept = behind ? Date.now() : 0;
    if (behind) ctx.act({ t: "draw", turn, rev, keep: k, ops: ops.slice(k) }, G.drawer);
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
      c2d.putImageData(image, 0, 0, x0, y0, x1 - x0, y1 - y0);
    });
  }

  function buildTools() {
    const all = el("div", "rb-tools ui-scale");
    const button = (cls, label, html, on, tap) => {
      const b = el("button", cls);
      b.type = "button";
      texts.push(() => { b.title = label(); b.setAttribute("aria-label", label()); });
      if (html) b.innerHTML = html;
      b.onclick = () => { tap(); drawTools(); };
      if (on) buttons.push([b, on]);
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
    texts.push(() => { full.textContent = t("The paper is full: undo or clear to draw more."); });
    full.hidden = true;
    all.append(row("rb-colors", colors), row("rb-row", [pick("pen"), pick("fill"), pick("eraser"), ...widths,
      button("rb-tool", () => tr(TOOLS.undo.name), tool("undo"), null, () => cut(ink.ops.length - 1)),
      button("rb-tool", () => tr(TOOLS.clear.name), tool("clear"), null, () => cut(0))]), full);
    return all;
  }
  function drawTools() {
    for (const [b, on] of buttons) { b.classList.toggle("on", on()); b.setAttribute("aria-pressed", on()); }
  }

  return { el: box, sheet, tools, render, live, beat, keep, say: () => { texts.forEach(f => f()); album.say(); } };
}
