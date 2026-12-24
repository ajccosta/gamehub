// Cocó Wars' board. Each new state is replayed from the one on screen, wave by wave, so everyone
// watches the chain reaction; states arriving meanwhile wait in a queue.
import { play, canPlay, waveDelays, ring, openersFor, dropsFor } from "./rules.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";
import { noisy } from "../noisy.js";
import { SOUNDS } from "./sounds.js";
const { t: tx, tr } = scope("chainpop");
const sound = noisy(SOUNDS);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let board, openers, shown, ctx, queue = [], busy = false, hinted = -1;

export const view = {
  mount(stage) {
    shown = null; queue = []; busy = false; hinted = -1;
    board = el("div", "cp-board");
    const wrap = el("div", "cp");
    openers = el("div", "cp-openers ui-scale");
    wrap.append(board, openers);
    stage.append(wrap);
  },
  render(g, c) { ctx = c; queue.push(g); pump(); },
  busy: () => busy || queue.length > 0,
  // The game review marks a move it suggests (an action, or null for none).
  hint(a) {
    hinted = a ? a.cell : -1;
    if (board) [...board.children].forEach((c, i) => c.classList.toggle("hint", i === hinted));
  },
};

async function pump() {
  if (busy) return;
  busy = true;
  let animated = false;
  while (queue.length) {
    const g = queue.shift(), mount = board;
    if (shown && shown.winner === -1 && g.seq === shown.seq + 1 && g.last >= 0) {
      const r = play(shown, g.last);
      if (r) {
        animated = true;
        const delays = waveDelays(r.waves, reduced());
        for (let k = 0; k < r.waves.length; k++) {
          const w = r.waves[k];
          if (!k) sound(ctx, "drop");
          if (w.burst.length) sound(ctx, "pop", k);
          if (w.boom && w.boom.length) sound(ctx, "boom");
          draw(shown, r.waves[k].cells, r.waves[k], r.waves[k].mark ?? g.last, false);
          await sleep(delays[k]);
          if (mount !== board) return; // a new game was mounted meanwhile
        }
      }
    }
    if (shown && g.players.some((p, i) => p.out && shown.players[i] && !shown.players[i].out)) sound(ctx, "out");
    shown = g;
    draw(g, g.cells, {}, g.mark ?? g.last, true);
  }
  busy = false;
  if (animated) ctx.redraw(); // lets the hub show the result now that the board has settled
}

// Terrain from the modifiers (rules.js MODS): what each kind looks like. Hidden bombs look plain.
const TERRAIN = { rock: "🪨", bomb: "💣", gold: "👑" };
const terrainOf = (g, x) => x.t === "bomb" && g.mods && g.mods.bombs === 2 ? "" : x.t || "";

// The ring that falls within a round, with the Shrinking board.
const doomedRing = g => g.mods && g.mods.shrink && g.size - 2 * (g.ring + 1) >= 2
  && g.shrinkAt - g.moves <= g.players.filter(p => !p.out).length ? g.ring : -1;

function draw(g, cells, wave, last, settled) {
  const burst = wave.burst || [];
  const n = wave.size || g.size;
  if (board.childElementCount !== n * n) {
    // The board shrank: grow the squares that stay into the room left.
    const before = Math.sqrt(board.childElementCount);
    board.classList.toggle("refit", before > n);
    if (before > n) board.style.setProperty("--from", n / before);
    board.style.setProperty("--n", n);
    board.replaceChildren(...cells.map((_, i) => {
      const b = el("button", "cell");
      b.addEventListener("click", () => { if (b.classList.contains("can")) ctx.act({ type: "pop", cell: i }); });
      return b;
    }));
  }
  const interactive = settled && !queue.length && g.winner === -1 && ctx.mine.includes(g.turn);
  const cur = g.players[g.turn];
  // The opening rules the player on turn may use instead of tapping a square (rules.js OPENERS).
  const extra = interactive ? openersFor(g) : [];
  if (openers.dataset.k !== extra.map(r => r.type).join()) {
    openers.dataset.k = extra.map(r => r.type).join();
    openers.replaceChildren(...extra.map(r => {
      const b = el("button", "ghost", tr(r.label));
      b.title = tr(r.hint);
      b.addEventListener("click", () => ctx.act({ type: r.type }));
      return b;
    }));
  }
  const dropper = g.players[dropsFor(g)];   // (the pie rule: the first player drops the other's blob too)
  board.style.setProperty("--c", dropper ? dropper.color : "transparent");
  board.classList.toggle("mine", interactive);
  const burstSet = new Set(burst), boomSet = new Set(wave.boom || []), goneSet = new Set(wave.gone || []), fallSet = new Set(wave.fall || []);
  const doomed = settled ? doomedRing(g) : -1;
  cells.forEach((x, i) => {
    const cell = board.children[i], t = terrainOf(g, x);
    cell.classList.toggle("rock", t === "rock");
    cell.classList.toggle("gold", t === "gold");
    cell.classList.toggle("doomed", doomed >= 0 && t !== "rock" && ring(g.size, i) === doomed);
    if (goneSet.has(i)) { cell.classList.remove("crumble"); void cell.offsetWidth; cell.classList.add("crumble"); }
    cell.classList.toggle("fall", fallSet.has(i));
    cell.classList.toggle("can", interactive && canPlay(g, i));
    cell.classList.toggle("last", i === last);
    cell.classList.toggle("hint", i === hinted);
    const blob = x.o >= 0 && { name: g.players[x.o].name, n: x.n };
    cell.setAttribute("aria-label", !blob ? (t === "rock" ? tx("rock") : t === "bomb" ? tx("bomb") : t === "gold" ? tx("golden square") : tx("empty"))
      : t === "bomb" ? tx("{name}, {n} {n|dot|dots}, on a bomb", blob)
      : t === "gold" ? tx("{name}, {n} {n|dot|dots}, on a golden square", blob)
      : tx("{name}, {n} {n|dot|dots}", blob));
    const k = Math.min(x.n, g.popAt);
    const key = (x.o < 0 ? "" : x.o + ":" + k) + "/" + t;
    if (cell.dataset.k !== key) {
      cell.dataset.k = key;
      cell.replaceChildren();
      if (t) cell.append(el("span", "terrain", TERRAIN[t]));
      if (x.o >= 0 && x.n > 0) {
        const bl = el("div", "blob" + (k === g.popAt - 1 ? " ready" : ""));
        bl.style.setProperty("--c", g.players[x.o].color);
        bl.style.setProperty("--d", k <= 4 ? "18%" : k <= 6 ? "15%" : "13%");
        for (const [left, top] of dotLayout(k)) {
          const dot = el("i", "dot");
          dot.style.left = left + "%"; dot.style.top = top + "%";
          bl.append(dot);
        }
        cell.append(bl);
      }
    }
    if (burstSet.has(i) || boomSet.has(i)) {
      const fx = el("div", boomSet.has(i) ? "burst boom" : "burst");
      fx.style.setProperty("--c", g.players[g.turn].color);
      fx.addEventListener("animationend", () => fx.remove());
      cell.append(fx);
    }
  });
}

// Dot positions (percent of the blob) for 1–8 dots: dice faces up to 5, then a ring around a centre dot.
function dotLayout(k) {
  const fixed = { 1: [[50, 50]], 2: [[33, 50], [67, 50]], 3: [[50, 32], [32, 64], [68, 64]],
    4: [[33, 33], [67, 33], [33, 67], [67, 67]], 5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]] };
  if (fixed[k]) return fixed[k];
  const ring = Array.from({ length: k - 1 }, (_, j) => {
    const a = -Math.PI / 2 + j * 2 * Math.PI / (k - 1);
    return [50 + 27 * Math.cos(a), 50 + 27 * Math.sin(a)];
  });
  return [[50, 50], ...ring];
}
