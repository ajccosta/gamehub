// Snakes and Ladders' board: the winding grid with its snakes and ladders (art.js), a start strip
// underneath, the counters, and a panel with the dice and a button for each number of dice to roll.
// After a roll, each counter that can move shows where it would end up: tap that (or the counter).
// Each new state is replayed from the one on screen: the dice tumble, the counter hops square by
// square (forward, or back on doubles, bouncing off the end), climbs or slides, then each duel's dice
// tumble in the two players' colours and the loser goes down the snake behind it.
import { cellOf, boardOf, choices, landing, counts, deltaOf } from "./rules.js";
import { snake, ladder, die, SQUARES, SNAKE_COLORS } from "./art.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("snakes");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ROLL_MS = 600, HOP_MS = 150, SLIDE_MS = 520, SETTLE_MS = 300, DUEL_MS = 900;
const STRIP = 0.7;   // the start strip's height, in squares

// Where counters sharing a square sit (offsets in squares).
const CLUSTER = [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2], [0, 0], [0, -.28], [0, .28], [-.28, 0], [.28, 0]];

let root, board, art, panel, dice, rollBtns, hint, pieceEls = [], ctx, shown = null, queue = [], busy = false;
let builtFor = "", hinted = null;

export const diceText = list => list.length === 2 ? tx("{a} and {b}", { a: list[0], b: list[1] }) : list.join();

export const view = {
  mount(stage) {
    shown = null; queue = []; busy = false; builtFor = ""; hinted = null;
    root = el("div", "sl");
    board = el("div", "sl-board");
    panel = el("div", "sl-panel ui-scale");
    dice = el("div", "sl-dice");
    rollBtns = el("div", "sl-rolls");
    hint = el("div", "sl-hint note");
    panel.append(dice, rollBtns, hint);
    root.append(board, panel);
    stage.append(root);
  },
  render(g, c) { ctx = c; queue.push(g); pump(); },
  busy: () => busy || queue.length > 0,
  hint(action) { hinted = action; if (shown && !busy) draw(shown, {}); },
};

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
        if (shown.dice === null) {   // a roll, or a roll that moved by itself
          draw(shown, { dice: l.dice, rolling: true });
          await sleep(fast ? 0 : ROLL_MS);
          if (mount !== board) return;
        }
        if (l.type === "move") {
          draw(shown, { dice: l.dice, moving: true });
          const pe = pieceEls[l.seat][l.token], N = g.size * g.size;
          const path = [];
          if (l.delta < 0) for (let s = l.from - 1; s >= l.land; s--) path.push(s);
          else for (let s = l.from + 1; s <= Math.min(l.from + l.delta, N); s++) path.push(s);
          for (let s = N - 1; l.bounced && s >= l.land; s--) path.push(s);
          for (const s of path) {
            place(pe, g.size, s, 0, 1);
            await sleep(fast ? 0 : HOP_MS);
            if (mount !== board) return;
          }
          if (l.jump) {
            pe.classList.add("slide");
            place(pe, g.size, l.to, 0, 1);
            await sleep(fast ? 0 : SLIDE_MS);
            pe.classList.remove("slide");
          }
          // Each duel: the two players' dice (rerolled on a tie), then the loser goes back.
          for (const d of l.duels) {
            const colors = [g.players[l.seat].color, g.players[d.foe[0]].color];
            for (const r of d.rolls) {
              drawDice(r, true, false, colors);
              await sleep(fast ? 0 : DUEL_MS);
              if (mount !== board) return;
            }
            const le = pieceEls[d.loser[0]][d.loser[1]];
            le.classList.add("slide");
            if (d.head) { place(le, g.size, d.head, 0, 1); await sleep(fast ? 0 : SLIDE_MS); }
            place(le, g.size, d.to, 0, 1);
            await sleep(fast ? 0 : SLIDE_MS);
            le.classList.remove("slide");
            if (mount !== board) return;
          }
          draw(g, { dice: l.dice, moving: true });
          await sleep(fast ? 0 : SETTLE_MS);
        }
        if (mount !== board) return;
      }
      shown = g;
      draw(g, {});
    }
  } catch (e) { console.error("snakes view", e); }
  busy = false;
  if (animated) ctx.redraw();
}

// Display position of square s: row from the top (the start strip is row n), column from the left.
function spot(n, s) {
  if (s === 0) return { r: n + (STRIP - 1) / 2, c: 0 };
  const { row, col } = cellOf(n, s);
  return { r: n - 1 - row, c: col };
}
const setRC = (e, r, c) => { e.style.setProperty("--r", r); e.style.setProperty("--c", c); };

// Puts a counter on square s, the k-th of `of` counters there.
function place(pe, n, s, k, of) {
  const { r, c } = spot(n, s);
  let [dx, dy] = of > 1 ? CLUSTER[k % CLUSTER.length] : [0, 0];
  if (s === 0) { dx = k * Math.min(0.64, (n - 1.6) / of); dy = 0; }   // the start strip: in a row
  pe.style.setProperty("--dx", dx);
  pe.style.setProperty("--dy", dy);
  setRC(pe, r, c);
  pe.classList.toggle("small", of > 1 && s !== 0);
}

function build(g) {
  const n = g.size, N = n * n;
  root.style.setProperty("--n", n);
  board.replaceChildren();
  for (let s = 1; s <= N; s++) {
    const { r, c } = spot(n, s), { row, col } = cellOf(n, s);
    const sq = el("div", "sl-sq" + (s === N ? " end" : ""));
    sq.style.background = SQUARES[(row + col) % 2];
    setRC(sq, r, c);
    sq.append(el("span", "sl-num", String(s)));
    board.append(sq);
  }
  const strip = el("div", "sl-strip");
  strip.append(el("span", null, tx("Start##square")));
  board.append(strip);
  // Ladders under snakes, both between square centres.
  const at = s => { const { r, c } = spot(n, s); return [c + 0.5, r + 0.5]; };
  let snakes = 0, svg = "";
  for (const [a, b] of g.jumps) if (b > a) svg += ladder(...at(a), ...at(b));
  for (const [a, b] of g.jumps) if (b < a) svg += snake(...at(a), ...at(b), SNAKE_COLORS[snakes++ % SNAKE_COLORS.length]);
  art = el("div", "sl-art");
  art.innerHTML = `<svg viewBox="0 0 ${n} ${n + STRIP}" aria-hidden="true">${svg}</svg>`;
  board.append(art);
  pieceEls = g.players.map((pl, seat) => g.tokens[seat].map((_, t) => {
    const pe = el("button", "sl-pc");
    pe.style.setProperty("--pc", pl.color);
    pe.addEventListener("click", () => tapCounter(seat, t));
    board.append(pe);
    return pe;
  }));
  builtFor = JSON.stringify([g.size, g.jumps, g.players.length]);
}

// Tapping a counter that can move moves it (or the first counter on its square, which is alike).
function tapCounter(seat, t) {
  const g = shown;
  if (!g || busy || seat !== g.turn || !ctx.mine.includes(seat) || g.dice === null) return;
  const mine = g.tokens[seat], first = mine.indexOf(mine[t]);
  if (choices(boardOf(g), mine).includes(first)) ctx.act({ type: "move", token: first });
}

function draw(g, { dice: rollingDice, rolling, moving }) {
  if (JSON.stringify([g.size, g.jumps, g.players.length]) !== builtFor) build(g);
  const n = g.size, B = boardOf(g);
  board.querySelectorAll(".sl-target, .sl-mark").forEach(t => t.remove());

  // Counters, grouped by square (the start strip lines everyone up).
  const groups = new Map();
  g.tokens.forEach((ts, seat) => ts.forEach((s, t) => {
    if (g.players[seat].out && s !== B.N) return;
    const k = s === 0 ? -1 : s;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push([seat, t]);
  }));
  pieceEls.forEach((row, seat) => row.forEach(pe => { pe.hidden = g.players[seat].out; }));
  for (const [k, list] of groups) list.forEach(([seat, t], i) => place(pieceEls[seat][t], n, Math.max(0, k), i, list.length));

  const settled = !rolling && !moving && !queue.length;
  const live = settled && !g.done && ctx.mine.includes(g.turn);
  const offer = live && g.dice ? choices(B, g.tokens[g.turn]) : [], delta = g.dice && deltaOf(g.dice);
  pieceEls.forEach((row, seat) => row.forEach((pe, t) => {
    const s = g.tokens[seat][t], can = seat === g.turn && offer.some(c => g.tokens[seat][c] === s);
    pe.classList.toggle("can", can);
    pe.classList.remove("hot");
    pe.tabIndex = can ? 0 : -1;
    const v = { name: g.players[seat].name, s };
    pe.setAttribute("aria-label", s === 0 ? tx("{name}'s counter, at the start", v) : s === B.N ? tx("{name}'s counter, home", v) : tx("{name}'s counter, on {s}", v));
  }));

  // Where each counter would end up, marked with the move; moves ending on one square side by side.
  const bySquare = new Map();
  for (const c of offer) {
    const { to } = landing(B, g.tokens[g.turn][c], delta);
    if (!bySquare.has(to)) bySquare.set(to, []);
    bySquare.get(to).push(c);
  }
  for (const [to, list] of bySquare) list.forEach((c, i) => {
    const { r, c: col } = spot(n, to), t = el("button", "sl-target", delta < 0 ? `−${-delta}` : `+${delta}`);
    t.style.setProperty("--pc", g.players[g.turn].color);
    t.style.setProperty("--dx", list.length > 1 ? (i - (list.length - 1) / 2) * 0.42 : 0);
    t.classList.toggle("small", list.length > 1);
    setRC(t, r, col);
    t.setAttribute("aria-label", delta < 0 ? tx("Move back {n} to square {to}", { n: -delta, to }) : tx("Move {n} to square {to}", { n: delta, to }));
    t.addEventListener("click", () => ctx.act({ type: "move", token: c }));
    const pe = pieceEls[g.turn][c], hot = on => { t.classList.toggle("hot", on); pe.classList.toggle("hot", on); };
    t.onmouseenter = () => hot(true); t.onmouseleave = () => hot(false);
    board.append(t);
  });
  // The review's suggested move.
  if (hinted && hinted.type === "move" && settled && g.dice && !g.done) {
    const { to } = landing(B, g.tokens[g.turn][hinted.token], delta), { r, c } = spot(n, to);
    const m = el("div", "sl-mark");
    setRC(m, r, c);
    board.append(m);
  }
  board.style.setProperty("--turn", g.done ? "transparent" : g.players[g.turn].color);
  board.classList.toggle("mine", live);

  drawDice(rolling || moving ? rollingDice : g.dice ?? (g.last && g.last.dice), rolling, g.dice === null);
  drawRolls(counts(B), live && g.dice === null);
  hint.textContent = !live || !g.dice ? "" : tx("Pick a counter: tap it, or where it ends up");
  panel.style.setProperty("--pc", g.done ? "var(--line)" : g.players[g.turn].color);
}

// A button for each number of dice the player may roll, with that many dice on it.
function drawRolls(list, on) {
  const key = list.join();
  if (rollBtns.dataset.key !== key) {
    rollBtns.dataset.key = key;
    rollBtns.replaceChildren(...list.map(count => {
      const b = el("button", "sl-roll");
      b.innerHTML = `<span class="sl-roll-dice">${die(count === 1 ? 1 : 5).repeat(count)}</span>${count === 1 ? tx("Roll one die") : tx("Roll two dice")}`;
      b.addEventListener("click", () => ctx.act({ type: "roll", count }));
      return b;
    }));
  }
  rollBtns.hidden = !on;
}

// The dice: the last roll (one or two), or a duel's two dice ringed in the players' colours.
function drawDice(values, rolling, spent, colors) {
  const count = values ? values.length : 1;
  if (dice.childElementCount !== count) dice.replaceChildren(...Array.from({ length: count }, () => el("div", "sl-die")));
  [...dice.children].forEach((d, k) => {
    const v = values ? values[k] : null;
    if (d.dataset.v !== String(v)) { d.innerHTML = die(v); d.dataset.v = String(v); }
    d.classList.toggle("spent", spent && v !== null);
    d.classList.toggle("duel", !!colors);
    if (colors) d.style.setProperty("--pc", colors[k]); else d.style.removeProperty("--pc");
    d.classList.remove("rolling");
    if (rolling) { void d.offsetWidth; d.style.setProperty("--k", k); d.classList.add("rolling"); }
  });
  dice.setAttribute("aria-label", values ? tx("Dice: {dice}", { dice: diceText(values) }) : tx("Dice not rolled"));
}
