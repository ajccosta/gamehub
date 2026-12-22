// Azulém's table: the market (factory plates in a ring round the centre) and one player's board
// (pattern lines, wall, floor), picked from the player strip. On your turn, tap a tile on a plate or
// in the centre to pick up every tile of that colour there, then tap a pattern line (or the floor)
// to put them on; tap the same tile again to put them back. Beside or below, a line tells what the
// last move or round did.
import { N, FLOOR, FIRST, TO_FLOOR, fits, colourAt } from "./rules.js";
import { TILES, COLORS, tile, slot, plate } from "./art.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t: tx } = scope("azulem");

const NS = "http://www.w3.org/2000/svg";
const S = 20, STEP = 22, WALL_X = 118, FLOOR_Y = 124;   // the board's tile size and layout

let root, market, board, msgEl, ctx, G, sel = null;

const svg = cls => { const n = document.createElementNS(NS, "svg"); n.setAttribute("class", cls); return n; };
const myTurn = () => G && !G.done && ctx.mine.includes(G.turn);
const at = (x, y, s) => `<g transform="translate(${x} ${y})">${s}</g>`;
const count = (src, c) => (src === -1 ? G.centre : G.factories[src])[c];

export const view = {
  mount(stage, c) {
    ctx = c; G = null; sel = null;
    root = el("div", "az");
    market = svg("az-market");
    board = svg("az-board");
    msgEl = el("div", "az-msg ui-scale");
    root.append(market, board, msgEl);
    stage.append(root);
    market.addEventListener("click", e => {
      const t = e.target.closest("[data-from]");
      if (!t || !myTurn()) return;
      const from = +t.dataset.from, c = +t.dataset.c;
      sel = sel && sel.from === from && sel.c === c ? null : { from, c };
      draw();
    });
    board.addEventListener("click", e => {
      const t = e.target.closest("[data-line]");
      if (!t || !sel || !myTurn()) return;
      const line = +t.dataset.line;
      if (line < N && !fits(G.boards[G.turn], line, sel.c)) return;
      const action = { t: "take", from: sel.from, c: sel.c, line };
      sel = null;
      ctx.act(action);
    });
  },
  render(g, c) {
    ctx = c;
    if (!G || g.moves !== G.moves || g.round !== G.round) sel = null;
    G = g;
    draw();
  },
};

function draw() {
  drawMarket();
  const seat = sel ? G.turn : ctx.viewing ?? (G.done ? 0 : G.turn);
  drawBoard(seat);
  msgEl.textContent = message();
}

// The plates in a ring, the centre's tiles grouped by colour with their count, and the marker.
function drawMarket() {
  const F = G.factories.length, R = 74, r = Math.min(27, R * Math.sin(Math.PI / F) * .92), s = r * .6;
  let out = "";
  G.factories.forEach((f, k) => {
    const a = -Math.PI / 2 + 2 * Math.PI * k / F, cx = R * Math.cos(a), cy = R * Math.sin(a);
    out += plate(cx, cy, r);
    const list = f.flatMap((n, c) => Array(n).fill(c));
    list.forEach((c, j) => {
      const x = cx + (j % 2 ? .04 : -1.04) * s, y = cy + (j < 2 ? -1.04 : .04) * s;
      out += pick(k, c, x, y, s);
    });
  });
  // The centre: one tile per colour present, its count beside it, in a small grid.
  const groups = G.centre.map((n, c) => [c, n]).filter(([, n]) => n);
  const cs = 15, cols = Math.min(3, Math.max(1, groups.length)), rows = Math.ceil((groups.length + (G.marker ? 1 : 0)) / cols) || 1;
  const cell = i => [(i % cols - (cols - 1) / 2) * 24 - cs / 2 - 3, (Math.floor(i / cols) - (rows - 1) / 2) * 22 - cs / 2];
  groups.forEach(([c, n], i) => {
    const [x, y] = cell(i);
    out += pick(-1, c, x, y, cs) + `<text class="az-n" x="${x + cs + 1.5}" y="${y + cs - 2}">${n}</text>`;
  });
  if (G.marker) { const [x, y] = cell(groups.length); out += tile(FIRST, x, y, cs); }
  if (!groups.length && !G.marker) out += `<text class="az-empty" x="0" y="4">${tx("centre")}</text>`;
  market.setAttribute("viewBox", "-104 -104 208 208");
  market.innerHTML = out;
  market.classList.toggle("live", myTurn());
}

// A tile you can take: tapping it picks up its colour from that plate (or the centre).
function pick(from, c, x, y, s) {
  const on = sel && sel.from === from && sel.c === c;
  return `<g data-from="${from}" data-c="${c}" class="az-pick${on ? " on" : ""}">${tile(c, x, y, s)}${on ? `<rect class="az-ring" x="${x - 1.2}" y="${y - 1.2}" width="${s + 2.4}" height="${s + 2.4}" rx="2"/>` : ""}</g>`;
}

function drawBoard(seat) {
  const b = G.boards[seat], p = G.players[seat], placed = lastPlaced(seat);
  const can = sel && seat === G.turn && myTurn();
  let out = `<rect x="-6" y="-24" width="${WALL_X + 5 * STEP + 8}" height="${FLOOR_Y + S + 40}" rx="6" fill="${COLORS.board}" stroke="${COLORS.boardEdge}"/>`;
  out += `<text class="az-head" x="0" y="-8">${esc(p.out ? tx("{name} (left)", { name: p.name }) : who(p.name))}</text><text class="az-head az-score" x="${WALL_X + 5 * STEP - 2}" y="-8">${b.score}</text>`;
  for (let row = 0; row < N; row++) {
    const l = b.lines[row], y = row * STEP, ok = can && fits(b, row, sel.c);
    let line = "";
    for (let k = 0; k <= row; k++) {
      const x = WALL_X - 8 - (k + 1) * STEP + 2;
      line += k < l.n ? tile(l.c, x, y, S) : slot(-1, x, y, S);
    }
    if (ok) line += `<rect class="az-target" x="${WALL_X - 8 - (row + 1) * STEP + 1}" y="${y - 1}" width="${(row + 1) * STEP}" height="${S + 2}" rx="3"/>`;
    out += `<g ${can ? `data-line="${row}"` : ""} class="${ok ? "az-ok" : can ? "az-no" : ""}">${line}</g>`;
    for (let col = 0; col < N; col++) {
      const x = WALL_X + col * STEP, c = colourAt(row, col);
      out += b.wall[row][col] ? tile(c, x, y, S) + (placed.has(row * N + col) ? `<rect class="az-new" x="${x - 1}" y="${y - 1}" width="${S + 2}" height="${S + 2}" rx="2"/>` : "") : slot(c, x, y, S);
    }
  }
  // The floor: seven spaces with their penalties.
  let floor = "";
  FLOOR.forEach((pen, k) => {
    const x = k * STEP;
    floor += k < b.floor.length ? tile(b.floor[k], x, FLOOR_Y, S) : slot(-1, x, FLOOR_Y, S);
    floor += `<text class="az-pen" x="${x + S / 2}" y="${FLOOR_Y + S + 10}">${pen}</text>`;
  });
  if (can) floor += `<rect class="az-target" x="-1" y="${FLOOR_Y - 1}" width="${FLOOR.length * STEP}" height="${S + 2}" rx="3"/>`;
  out += `<g ${can ? `data-line="${TO_FLOOR}"` : ""} class="${can ? "az-ok" : ""}">${floor}</g>`;
  out += `<text class="az-pen" x="${FLOOR.length * STEP + 22}" y="${FLOOR_Y + 14}">${tx("floor")}</text>`;
  board.setAttribute("viewBox", `-8 -26 ${WALL_X + 5 * STEP + 12} ${FLOOR_Y + S + 44}`);
  board.innerHTML = out;
}

// Wall spaces filled at the end of the round just played, to mark them.
function lastPlaced(seat) {
  const rep = G.last && G.last.report && G.last.report[seat];
  return new Set(rep ? rep.placed.map(([r, c]) => r * N + c) : []);
}

function message() {
  if (sel) { const n = count(sel.from, sel.c); return tx("{tiles} picked up: tap a line to put {n|it|them} on, or the floor.", { tiles: TILES[sel.c].of(n), n }); }
  const L = G.last;
  if (!L) return myTurn() ? tx("Tap a tile on a plate or in the centre to take every tile of its colour there.") : "";
  const v = { name: G.players[L.seat].name, tiles: TILES[L.c].of(L.n), plate: L.from + 1, line: L.line + 1 };
  let text = L.from === -1
    ? (L.line === TO_FLOOR ? tx("{name} took {tiles} from the centre to the floor.", v) : tx("{name} took {tiles} from the centre to line {line}.", v))
    : (L.line === TO_FLOOR ? tx("{name} took {tiles} from plate {plate} to the floor.", v) : tx("{name} took {tiles} from plate {plate} to line {line}.", v));
  if (L.report) text += " " + tx("Round {n}: {gains}", { n: L.round, gains: L.report.map((r, i) => {
    const x = { name: G.players[i].name, v: sign(r.gained + r.lost), b: r.bonus };
    return r.bonus ? tx("{name} {v}, bonus +{b}", x) : who(x.name) + " " + x.v;
  }).join(" · ") });
  return text;
}
const sign = v => v > 0 ? "+" + v : v < 0 ? "−" + -v : "±0";
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
