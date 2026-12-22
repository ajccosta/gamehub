// The Royal Game of Ur's board: the 3×8 board with its gap (lying down on a wide stage, standing up
// on a tall one), the pieces, and a panel with the four dice. Each new state is replayed from the
// one on screen: the dice tumble, a moving piece hops square by square, a taken piece slides home.
// States arriving meanwhile wait in a queue.
import { cellOf, movable, target, PIECES, HOME, OFF, ROSETTES } from "./rules.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("ur");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ROLL_MS = 650, HOP_MS = 170, SETTLE_MS = 320;

// Where the waiting and finished pieces sit inside their gap square (offsets in squares).
const CLUSTER = [[0, 0], [-.27, -.27], [.27, -.27], [-.27, .27], [.27, .27], [0, -.3], [0, .3]];

let root, board, panel, dice, rolled, rollBtn, hint, pieceEls = [], ctx, shown = null, queue = [], busy = false;

export const view = {
  mount(stage) {
    shown = null; queue = []; busy = false;
    root = el("div", "ur");
    board = el("div", "ur-board");
    panel = el("div", "ur-panel ui-scale");
    dice = el("div", "ur-dice");
    rolled = el("div", "ur-rolled");
    rollBtn = el("button", null, tx("Roll"));
    rollBtn.addEventListener("click", () => ctx.act({ type: "roll" }));
    hint = el("div", "ur-hint note");
    panel.append(dice, rolled, rollBtn, hint);
    root.append(board, panel);
    stage.append(root);
    pieceEls = [];
  },
  render(g, c) { ctx = c; queue.push(g); pump(); },
  busy: () => busy || queue.length > 0,
};

// Replays queued states. Only animations wait, so a state with nothing to animate settles at once
// and busy() is already false when the hub asks right after render().
async function pump() {
  if (busy) return;
  busy = true;
  const mount = board, fast = reduced();
  let animated = false;
  try {
    while (queue.length) {
      const g = queue.shift(), l = g.last;
      if (shown && g.seq === shown.seq + 1 && l) {
        animated = true;
        if (l.type === "roll") {
          draw(shown, { dice: g.dice, rolling: true });
          await sleep(fast ? 0 : ROLL_MS);
        } else if (l.type === "move") {
          draw(shown, { moving: true });
          const pe = pieceEls[l.seat][l.piece];
          for (let p = l.from + 1; p <= Math.min(l.to, OFF - 1); p++) {
            place(pe, l.seat, p, 0);
            await sleep(fast ? 0 : HOP_MS);
            if (mount !== board) return;
          }
          draw(g, { moving: true });
          await sleep(fast ? 0 : SETTLE_MS);
        }
        if (mount !== board) return; // a new game was mounted meanwhile: it has its own queue
      }
      shown = g;
      draw(g, {});
    }
  } catch (e) { console.error("ur view", e); }
  busy = false;
  if (animated) ctx.redraw(); // lets the hub show the result now that the board has settled
}

// Display rows: the near side (row 2) is this device's player when it has just one, else seat 0.
const nearSeat = () => ctx.mine.length === 1 ? ctx.mine[0] : 0;
const rowOf = (seat, row) => row === 1 ? 1 : seat === nearSeat() ? 2 : 0;
const setRC = (e, r, c) => { e.style.setProperty("--r", r); e.style.setProperty("--c", c); };

// Puts a piece on path square p; `k` is its place in the cluster when it waits at home or is off.
function place(pe, seat, p, k) {
  const { row, col } = cellOf(p), small = p === HOME || p === OFF;
  setRC(pe, rowOf(seat, row), col);
  const [dx, dy] = small ? CLUSTER[k] : [0, 0];
  pe.style.setProperty("--dx", dx);
  pe.style.setProperty("--dy", dy);
  pe.classList.toggle("small", small);
}

function build(g) {
  board.replaceChildren();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
    const gap = r !== 1 && (c === 4 || c === 5);
    const sq = el("div", "ur-sq" + (gap ? " tray" : ""));
    setRC(sq, r, c);
    if (gap) sq.append(el("span", "tray-label", c === 4 ? tx("start") : tx("off")));
    board.append(sq);
  }
  // Rosettes: path squares 4 and 14 on both outer rows, 8 in the middle.
  for (const seat of [0, 1]) for (const p of ROSETTES) {
    const { row, col } = cellOf(p);
    if (row === 1 && seat) continue;
    const ros = el("div", "ur-rosette" + (row === 1 ? " safe" : ""));
    ros.dataset.seat = seat; ros.dataset.p = p;
    board.append(ros);
  }
  pieceEls = g.players.map((pl, seat) => Array.from({ length: PIECES }, (_, i) => {
    const pe = el("button", "ur-pc");
    pe.style.setProperty("--pc", pl.color);
    pe.addEventListener("click", () => { if (pe.classList.contains("can")) ctx.act({ type: "move", piece: i }); });
    board.append(pe);
    return pe;
  }));
}

function draw(g, { dice: rollingDice, rolling, moving }) {
  if (pieceEls.length !== g.players.length) build(g);
  board.querySelectorAll(".ur-rosette").forEach(r => {
    const { row, col } = cellOf(Number(r.dataset.p));
    setRC(r, rowOf(Number(r.dataset.seat), row), col);
  });
  board.querySelectorAll(".ur-target").forEach(t => t.remove());

  const settled = !rolling && !moving && !queue.length;
  const live = settled && !g.done && ctx.mine.includes(g.turn);
  const moves = live && g.roll !== null ? movable(g) : [];
  g.pieces.forEach((ps, seat) => {
    let home = 0, off = 0;
    ps.forEach((p, i) => {
      const pe = pieceEls[seat][i];
      place(pe, seat, p, p === HOME ? home++ : p === OFF ? off++ : 0);
      const can = seat === g.turn && moves.includes(i);
      pe.classList.toggle("can", can);
      pe.classList.remove("hot");
      pe.tabIndex = can ? 0 : -1;
      pe.setAttribute("aria-label", p === HOME ? tx("{name}'s piece, waiting", { name: g.players[seat].name })
        : p === OFF ? tx("{name}'s piece, borne off", { name: g.players[seat].name })
        : tx("{name}'s piece, square {n}", { name: g.players[seat].name, n: p }));
    });
  });
  // Where each movable piece would land: tap the piece or its target.
  for (const i of moves) {
    const to = target(g, g.turn, i), { row, col } = cellOf(to);
    const t = el("button", "ur-target" + (to === OFF ? " off" : ""));
    t.style.setProperty("--pc", g.players[g.turn].color);
    t.setAttribute("aria-label", to === OFF ? tx("Bear off") : tx("Move to square {n}", { n: to }));
    setRC(t, rowOf(g.turn, row), col);
    t.addEventListener("click", () => ctx.act({ type: "move", piece: i }));
    const pe = pieceEls[g.turn][i];
    const hot = on => { t.classList.toggle("hot", on); pe.classList.toggle("hot", on); };
    for (const e of [t, pe]) { e.onmouseenter = () => hot(true); e.onmouseleave = () => hot(false); }
    board.append(t);
  }
  board.style.setProperty("--turn", g.done ? "transparent" : g.players[g.turn].color);
  board.classList.toggle("mine", live);

  drawDice(rolling ? rollingDice : g.dice, rolling, g.roll === null && !(g.last && g.last.type === "roll"));
  const shownRoll = rolling ? null : g.roll ?? (g.last && g.last.type === "roll" ? g.last.roll : null);
  rolled.textContent = shownRoll === null ? "" : String(shownRoll);
  rolled.classList.toggle("zero", shownRoll === 0);
  rollBtn.hidden = !(live && g.roll === null);
  hint.textContent = rolling ? "" : g.last && g.last.type === "roll" && g.last.pass ? tx("{name}: no move", { name: g.players[g.last.seat].name }) : "";
  panel.style.setProperty("--pc", g.done ? "var(--line)" : g.players[g.turn].color);
}

// Four tetrahedral dice seen from above: a marked tip is white.
function drawDice(values, rolling, spent) {
  if (dice.childElementCount !== 4) dice.replaceChildren(...Array.from({ length: 4 }, () => {
    const d = el("div", "ur-die");
    d.innerHTML = `<svg viewBox="0 0 40 36" aria-hidden="true"><path class="face" d="M20 2 38 33H2z"/>
      <path class="edge" d="M20 2v20M2 33l18-11 18 11"/><circle class="tip" cx="20" cy="22" r="4"/></svg>`;
    return d;
  }));
  [...dice.children].forEach((d, k) => {
    const v = values ? values[k] : null;
    d.classList.toggle("up", v === 1);
    d.classList.toggle("blank", v === null);
    d.classList.toggle("spent", spent && v !== null);
    d.classList.remove("rolling");
    if (rolling) { void d.offsetWidth; d.style.setProperty("--k", k); d.classList.add("rolling"); }
  });
  dice.setAttribute("aria-label", values ? tx("Dice: {n} marked", { n: values.filter(Boolean).length }) : tx("Dice not rolled"));
}
