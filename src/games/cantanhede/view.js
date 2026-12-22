// Cantanhede's board: the eleven columns, 2 to 12, standing on a common middle (art.js colours each by
// how likely its sum is), with every player's markers, the turn's runners and the claimed columns'
// pennants. Under it (beside it on a wide screen) a panel with the four dice and either Roll / Stop or
// a button for each way to use the roll; pointing at one shows where the runners would go and rings
// the dice that make each pair.
// Each new state is replayed from the one on screen: the dice tumble, and a bust shows the lost
// runners a moment before they go home.
import { COLS, HEIGHTS, PAIRINGS, options } from "./rules.js";
import { SHAPES, pic, die, colColor } from "./art.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("cantanhede");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ROLL_MS = 650, BUST_MS = 1100;
const TALL = HEIGHTS[7];
// Where the k-th marker sits in a cell (fractions of a cell), up to four players.
const SLOTS = [[.28, .28], [.72, .28], [.28, .72], [.72, .72]];

let root, board, panel, diceEl, buttons, hint, ctx, shown = null, queue = [], busy = false, hinted = null, preview = null;

export const view = {
  mount(stage) {
    shown = null; queue = []; busy = false; hinted = null; preview = null;
    root = el("div", "ch");
    board = el("div", "ch-board");
    panel = el("div", "ch-panel ui-scale");
    diceEl = el("div", "ch-dice");
    buttons = el("div", "ch-buttons");
    hint = el("div", "ch-hint note");
    panel.append(diceEl, buttons, hint);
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
      if (shown && g.seq === shown.seq + 1 && l && (l.type === "roll" || l.type === "bust")) {
        animated = true;
        draw(shown, { dice: l.dice, rolling: true });
        await sleep(fast ? 0 : ROLL_MS);
        if (mount !== board) return;
        if (l.type === "bust") {
          draw(shown, { dice: l.dice, bust: true });
          await sleep(fast ? 0 : BUST_MS);
          if (mount !== board) return;
        }
      }
      const before = shown;
      shown = g;
      draw(g, { fresh: before && g.seq === before.seq + 1 ? before.runners : null });
    }
  } catch (e) { console.error("cantanhede view", e); }
  busy = false;
  if (animated) ctx.redraw();
}

const cellAt = (c, h) => ({ col: c - 2, row: (TALL - HEIGHTS[c]) / 2 + HEIGHTS[c] - h });
const setRC = (e, row, col) => { e.style.setProperty("--r", row); e.style.setProperty("--c", col); };

// The board, redrawn whole: it's small. `ghost` is a choice being pointed at (its runners dashed).
function drawBoard(g, { fresh, bust, ghost }) {
  const turnColor = g.players[g.turn].color, items = [];
  for (const c of COLS) {
    const H = HEIGHTS[c], owner = g.claimed[c];
    for (let h = 1; h <= H; h++) {
      const cell = el("div", "ch-cell");
      setRC(cell, cellAt(c, h).row, c - 2);
      cell.style.setProperty("--cc", owner >= 0 ? g.players[owner].color : colColor(c));
      cell.classList.toggle("won", owner >= 0);
      items.push(cell);
    }
    const label = el("div", "ch-label", String(c));
    setRC(label, cellAt(c, 0).row, c - 2);
    label.style.setProperty("--cc", colColor(c));
    items.push(label);
    if (owner >= 0) items.push(piece(SHAPES.flag(g.players[owner].color), "ch-flag", cellAt(c, H + 1).row, c - 2));
    // Markers on the column, everyone's in their own corner of the cell.
    g.players.forEach((p, seat) => {
      const h = g.pos[seat][c];
      if (!h || p.out || owner >= 0) return;
      const m = piece(SHAPES.marker(p.color), "ch-marker", cellAt(c, h).row, c - 2);
      const [dx, dy] = SLOTS[seat % SLOTS.length];
      m.style.setProperty("--dx", dx); m.style.setProperty("--dy", dy);
      items.push(m);
    });
  }
  const runners = { ...g.runners };
  for (const [c, h] of Object.entries(runners)) {
    const r = piece(SHAPES.runner(turnColor), "ch-runner", cellAt(Number(c), h).row, c - 2);
    if (fresh && fresh[c] !== h) r.classList.add("new");
    if (bust) r.classList.add("bust");
    items.push(r);
  }
  if (ghost) {
    const after = { ...runners };
    for (const c of ghost) after[c] = (after[c] ?? g.pos[g.turn][c]) + 1;
    for (const [c, h] of Object.entries(after)) if (runners[c] !== h) items.push(piece(SHAPES.runner(turnColor), "ch-runner ghost", cellAt(Number(c), h).row, c - 2));
  }
  board.replaceChildren(...items);
  board.style.setProperty("--turn", g.done ? "transparent" : turnColor);
}
function piece(svg, cls, row, col) {
  const e = el("div", cls);
  e.innerHTML = pic(svg);
  setRC(e, row, col);
  return e;
}

function draw(g, { dice, rolling, bust, fresh }) {
  const settled = !rolling && !bust && !queue.length;
  const live = settled && !g.done && ctx.mine.includes(g.turn);
  drawBoard(g, { fresh, bust, ghost: preview && live && g.dice ? preview : null });
  board.classList.toggle("mine", live);
  panel.style.setProperty("--pc", g.done ? "var(--line)" : g.players[g.turn].color);

  const shownDice = dice || g.dice || (g.last && g.last.dice) || null;
  drawDice(shownDice, rolling, !g.dice && !rolling && !bust);
  const btns = [];
  if (live && g.dice) {
    options(g, g.dice).forEach((sums, i) => {
      const b = el("button", "ch-pick");
      b.innerHTML = sums.map(c => `<span class="ch-sum" style="--cc:${colColor(c)}">${c}</span>`).join(`<span class="ch-and">${tx("and")}</span>`);
      b.setAttribute("aria-label", sums.length > 1 ? tx("Move up {a} and {b}", { a: sums[0], b: sums[1] }) : tx("Move up {a}", { a: sums[0] }));
      b.classList.toggle("hinted", !!hinted && hinted.type === "pick" && hinted.i === i);
      b.addEventListener("click", () => { preview = null; ctx.act({ type: "pick", i }); });
      const show = on => { preview = on ? sums : null; drawBoard(g, { ghost: preview }); ringDice(g.dice, on ? sums : null); };
      b.onmouseenter = b.onfocus = () => show(true);
      b.onmouseleave = b.onblur = () => show(false);
      btns.push(b);
    });
  } else if (live) {
    const roll = el("button", "ch-roll primary");
    roll.innerHTML = `<span class="ch-roll-dice">${die(4).repeat(2)}</span>${tx("Roll")}`;
    roll.addEventListener("click", () => ctx.act({ type: "roll" }));
    btns.push(roll);
    if (Object.keys(g.runners).length) {
      const stop = el("button", "ch-stop", tx("Stop"));
      stop.addEventListener("click", () => ctx.act({ type: "stop" }));
      btns.push(stop);
    }
    for (const b of btns) b.classList.toggle("hinted", !!hinted && hinted.type === (b === roll ? "roll" : "stop"));
  }
  buttons.replaceChildren(...btns);
  buttons.hidden = !btns.length;
  const n = Object.keys(g.runners).length;
  hint.textContent = bust ? tx("Bust! No pair fits: the runners go home.") :
    !live ? "" : g.dice ? tx("Pick how to pair the dice") :
    n ? tx("{n} of 3 runners out. Roll on, or stop to keep the climb", { n }) : tx("Roll four dice");
  hint.classList.toggle("bad", !!bust);
}

// The four dice; a rolled set waiting for nothing is dimmed.
function drawDice(values, rolling, spent) {
  if (diceEl.childElementCount !== 4) diceEl.replaceChildren(...Array.from({ length: 4 }, () => el("div", "ch-die")));
  [...diceEl.children].forEach((d, k) => {
    const v = values ? values[k] : null;
    d.innerHTML = die(v);
    d.classList.toggle("spent", spent && v !== null);
    d.classList.remove("rolling");
    if (rolling) { void d.offsetWidth; d.style.setProperty("--k", k); d.classList.add("rolling"); }
  });
  diceEl.setAttribute("aria-label", values ? tx("Dice: {dice}", { dice: values.join(", ") }) : tx("Dice not rolled"));
}
// Rings the dice that make each of these sums in the sum's colour (the first pairing that does).
function ringDice(values, sums) {
  let pairs = [];
  if (sums) for (const pairing of PAIRINGS) {
    const s = pairing.map(([a, b]) => values[a] + values[b]);
    const hit = sums.length === 2 ? (s[0] === sums[0] && s[1] === sums[1]) || (s[0] === sums[1] && s[1] === sums[0]) : s.includes(sums[0]);
    if (hit) { pairs = pairing.filter((_, k) => sums.includes(s[k])).map((p, k) => [p, colColor(p.reduce((x, i) => x + values[i], 0))]); break; }
  }
  [...diceEl.children].forEach((d, k) => {
    const pair = pairs.find(([p]) => p.includes(k));
    d.innerHTML = die(values[k], pair ? pair[1] : undefined);
    d.classList.toggle("paired", !!pair);
  });
}
