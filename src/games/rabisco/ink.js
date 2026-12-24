// Rabisco's drawings: how they are written down, and painted.
//
// A drawing is a list of ops on a W×H grid, each a short string: a palette letter, a width digit (or
// "f" for a fill), then the points, four letters each. A stroke in progress only ever grows at its
// end, so one drawing carries on another exactly when its strings start with the other's.
//
// It travels twice. As the drawer draws, paper.js sends the new letters on the live channel about 20
// times a second (60–100 bytes each time). Every few seconds it also puts what's new into the game
// with a `draw` action; that sends the whole room to everyone, so it's batched: a usual drawing is 1–2
// thousand points, 4–8 kB, and never more than MAX_CHARS. Whoever missed live letters has it all again
// at the next one. Undo and clear shorten the drawing, so they raise its `rev` and go out at once.
//
// Every device paints the ops onto the same bitmap with the same arithmetic instead of the browser's
// own (which smooths edges differently from one to the next), so a fill stops at the same dots
// everywhere. The bitmap has S dots per grid unit; the browser scales it to the screen.
export const W = 800, H = 600, S = 2, BW = W * S, BH = H * S;
export const PALETTE = ["#ffffff", "#1d2233", "#8a90a0", "#8a5a34", "#e0392f", "#f28a24", "#f7cf2e",
  "#8ccf4a", "#23924f", "#6cc5ee", "#2b66d9", "#7e4bc4", "#f283b6", "#f6c9a0"];
export const PAPER = 0;                      // the palette entry the eraser paints with
export const RADII = [2, 5, 10, 22];         // the pen's widths, in grid units
export const MAX_OPS = 500, MAX_FILLS = 50, MAX_CHARS = 24000, OP_CHARS = 4002;
const MARGIN = 100;                          // how far past the paper's edge a stroke may run
export const THIN = 5;                       // points closer than this to the last one are left out

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const num = v => ABC[v >> 6] + ABC[v & 63];
const clamp = (v, max) => Math.max(0, Math.min(max + 2 * MARGIN, Math.round(v) + MARGIN));
export const point = (x, y) => num(clamp(x, W)) + num(clamp(y, H));
export const penOp = (color, width) => ABC[color] + width;
export const fillOp = (color, x, y) => ABC[color] + "f" + point(x, y);
const at = (op, i) => ABC.indexOf(op[i]) * 64 + ABC.indexOf(op[i + 1]) - MARGIN;
export const pointAt = (op, i) => [at(op, i), at(op, i + 2)];
export const isFill = op => op[1] === "f";

const SHAPE = /^[A-Za-z0-9_-][0-9f](?:[A-Za-z0-9_-]{4})+$/;
export function validOp(op) {
  if (typeof op !== "string" || op.length > OP_CHARS || !SHAPE.test(op) || ABC.indexOf(op[0]) >= PALETTE.length) return false;
  if (isFill(op) ? op.length !== 6 : Number(op[1]) >= RADII.length) return false;
  for (let i = 2; i < op.length; i += 4) { const [x, y] = pointAt(op, i); if (x > W + MARGIN || y > H + MARGIN) return false; }
  return true;
}
export const chars = ops => ops.reduce((n, op) => n + op.length, 0);
export const validOps = ops => ops.length <= MAX_OPS && chars(ops) <= MAX_CHARS && ops.filter(isFill).length <= MAX_FILLS;
// Whether `ops` is `was` or carries on from it.
export function carriesOn(ops, was) {
  const last = was.length - 1;
  return ops.length > last && was.every((op, i) => i < last ? ops[i] === op : ops[i].startsWith(op));
}

// A game's `draw` action: keeps the first `keep` ops and puts `ops` after them. With the same rev the
// drawing may only grow. Changes g, or returns false to refuse.
export function redraw(g, a) {
  if (!Number.isInteger(a.keep) || a.keep < 0 || a.keep > g.ops.length || !Array.isArray(a.ops)) return false;
  if (!Number.isInteger(a.rev) || a.rev < g.rev || a.rev > g.rev + 1000 || !a.ops.every(validOp)) return false;
  const ops = [...g.ops.slice(0, a.keep), ...a.ops];
  if (!validOps(ops) || (a.rev === g.rev && (!a.ops.length || !carriesOn(ops, g.ops)))) return false;
  g.ops = ops;
  g.rev = a.rev;
}

// A bitmap of palette entries. show(ops) paints what's new since the last time, or all of it again when
// the ops don't carry on from those; `dirty` is the box of dots [x0, y0, x1, y1) changed since it was
// last set to null.
export function makeBoard() {
  const px = new Uint8Array(BW * BH);
  const board = { px, dirty: null, show };
  let shown = [];

  function touch(x0, y0, x1, y1) {
    const d = board.dirty;
    board.dirty = d ? [Math.min(d[0], x0), Math.min(d[1], y0), Math.max(d[2], x1), Math.max(d[3], y1)] : [x0, y0, x1, y1];
  }
  function show(ops) {
    if (!carriesOn(ops, shown)) { px.fill(PAPER); touch(0, 0, BW, BH); shown = []; }
    for (let i = Math.max(0, shown.length - 1); i < ops.length; i++) paint(ops[i], shown[i] ? shown[i].length : 0);
    shown = ops.slice();
  }
  // Paints an op from its letter `from` on.
  function paint(op, from) {
    const color = ABC.indexOf(op[0]);
    if (isFill(op)) { if (!from) flood(...pointAt(op, 2).map(v => v * S), color); return; }
    const r = RADII[op[1]] * S;
    for (let i = Math.max(2, from); i < op.length; i += 4) {
      const [x, y] = pointAt(op, i), [x0, y0] = i > 2 ? pointAt(op, i - 4) : [x, y];
      line(x0 * S, y0 * S, x * S, y * S, r, color);
    }
  }
  // A line with round ends, a row of dots at a time: the shape has no dents, so each row runs between
  // the outermost of its two end circles and its two long sides.
  function line(x0, y0, x1, y1, r, color) {
    const top = Math.max(0, Math.min(y0, y1) - r), bottom = Math.min(BH - 1, Math.max(y0, y1) + r);
    const left = Math.max(0, Math.min(x0, x1) - r), right = Math.min(BW - 1, Math.max(x0, x1) + r);
    if (top > bottom || left > right) return;
    const dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
    const nx = len ? -dy / len * r : 0, ny = len ? dx / len * r : 0;
    for (let y = top; y <= bottom; y++) {
      let lo = Infinity, hi = -Infinity;
      const reach = (a, b) => { if (a < lo) lo = a; if (b > hi) hi = b; };
      const d0 = y - y0, d1 = y - y1;
      if (Math.abs(d0) <= r) { const h = Math.sqrt(r * r - d0 * d0); reach(x0 - h, x0 + h); }
      if (Math.abs(d1) <= r) { const h = Math.sqrt(r * r - d1 * d1); reach(x1 - h, x1 + h); }
      if (dy) for (const side of [1, -1]) {
        const t = (y - y0 - side * ny) / dy, x = x0 + side * nx + t * dx;
        if (t >= 0 && t <= 1) reach(x, x);
      }
      const a = Math.max(0, Math.ceil(lo)), b = Math.min(BW - 1, Math.floor(hi));
      if (a <= b) px.fill(color, y * BW + a, y * BW + b + 1);
    }
    touch(left, top, right + 1, bottom + 1);
  }
  // Fills the patch of one colour round a dot.
  function flood(x, y, color) {
    if (x < 0 || y < 0 || x >= BW || y >= BH) return;
    const was = px[y * BW + x];
    if (was === color) return;
    const todo = [x, y];
    while (todo.length) {
      const cy = todo.pop(), row = cy * BW;
      let a = todo.pop();
      if (px[row + a] !== was) continue;
      let b = a;
      while (a > 0 && px[row + a - 1] === was) a--;
      while (b < BW - 1 && px[row + b + 1] === was) b++;
      px.fill(color, row + a, row + b + 1);
      touch(a, cy, b + 1, cy + 1);
      for (const ny of [cy - 1, cy + 1]) {
        if (ny < 0 || ny >= BH) continue;
        for (let i = a, n = ny * BW; i <= b; i++) if (px[n + i] === was && (i === a || px[n + i - 1] !== was)) todo.push(i, ny);
      }
    }
  }
  return board;
}
