// Cinfães's table: the score sheet, a column per player, and under it (beside it on a wide screen) a
// panel with the five dice and the Roll button. Tapping a die locks it; the open boxes of the player
// on turn show what the dice would score there, and tapping one writes it in. On a keyboard, 1 to 5
// lock the dice and R rolls, and everything can be reached with Tab.
// The dice, buttons and sheet are made once a game and updated in place, so the keyboard's focus stays
// where it was. Each new roll is replayed from the state on screen: the dice not kept tumble.
import { DICE, MAX_ROLLS, UPPER_GOAL, boxesOf, choices, upperSum, upperBonus, total } from "./rules.js";
import { die, pic, SHAPES, boxPic } from "./art.js";
import { el } from "../../utils.js";
import { scope, who } from "../../i18n.js";

const { t, tr: show } = scope("cinfaes");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ROLL_MS = 650;

let root, sheet, panel, dice, roll, hint, ctx, shown = null, queue = [], busy = false, listening = false;
let rows = [], heads = [], made = "";   // the sheet's rows ({draw}) and headings, and the game they were made for

export const view = {
  mount(stage) {
    shown = null; queue = []; busy = false; made = "";
    root = el("div", "cf");
    sheet = el("div", "cf-sheet");
    panel = el("div", "cf-panel ui-scale");
    const tray = el("div", "cf-dice");
    dice = Array.from({ length: DICE }, (_, i) => {
      const b = el("button", "cf-die");
      b.addEventListener("click", () => ctx.act({ type: "keep", dice: [i] }));
      return b;
    });
    tray.append(...dice);
    roll = el("button", "cf-roll");
    roll.addEventListener("click", () => ctx.act({ type: "roll" }));
    hint = el("div", "cf-hint note");
    panel.append(tray, roll, hint);
    root.append(sheet, panel);
    stage.append(root);
    if (!listening) { listening = true; document.addEventListener("keydown", key); }
  },
  render(g, c) { ctx = c; queue.push(g); pump(); },
  busy: () => busy || queue.length > 0,
};

// The keys press the buttons, so they do only what a tap could.
function key(e) {
  if (!root.isConnected || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  const b = e.key.toLowerCase() === "r" ? roll : dice[Number(e.key) - 1];
  if (b && !b.disabled) { e.preventDefault(); b.click(); }
}

async function pump() {
  if (busy) return;
  busy = true;
  const mount = root;
  let animated = false;
  try {
    while (queue.length) {
      const g = queue.shift(), l = g.last;
      const next = shown && g.seq === shown.seq + 1;
      if (next && l && l.type === "roll") {
        animated = true;
        draw(g, { rolling: true });
        await sleep(reduced() ? 0 : ROLL_MS);
        if (mount !== root) return;
      }
      shown = g;
      draw(g, { fresh: next && l && l.type === "score" ? l : null });
    }
  } catch (e) { console.error("cinfaes view", e); }
  busy = false;
  if (animated) ctx.redraw();
}

function draw(g, { rolling, fresh }) {
  const live = !rolling && !queue.length && !g.done && ctx.mine.includes(g.turn);
  root.style.setProperty("--pc", g.done ? "var(--line)" : g.players[g.turn].color);
  drawDice(g, live, rolling);
  drawSheet(g, live, rolling, fresh);
}

// Between turns the last player's dice stay on the table, dimmed.
function drawDice(g, live, rolling) {
  const old = !g.dice && g.last && g.last.dice, values = g.dice || old || null;
  const left = MAX_ROLLS - g.rolls, canKeep = live && !!g.dice && left > 0;
  dice.forEach((b, i) => {
    const v = values ? values[i] : null, kept = !!g.dice && g.kept[i];
    const face = die(v, kept ? g.players[g.turn].color : undefined) + (kept ? `<span class="cf-lock">${pic(SHAPES.lock(g.players[g.turn].color))}</span>` : "");
    if (b.dataset.face !== face) { b.innerHTML = face; b.dataset.face = face; }
    b.disabled = !canKeep;
    b.classList.toggle("kept", kept);
    b.classList.toggle("spent", !!old);
    b.classList.toggle("rolling", !!rolling && !kept);
    b.style.setProperty("--k", i);
    b.setAttribute("aria-pressed", kept);
    b.setAttribute("aria-label", !v ? t("Die {n}, not rolled", { n: i + 1 }) : kept ? t("Die {n}: {v}, kept", { n: i + 1, v }) : t("Die {n}: {v}", { n: i + 1, v }));
  });
  const all = g.kept.every(k => k);
  roll.disabled = !live || !left || all;
  roll.textContent = !g.dice ? t("Roll") : left ? t("Roll again · {n} left", { n: left }) : t("No rolls left");
  roll.classList.toggle("waiting", !live && !rolling);
  hint.textContent = !live ? "" : !g.dice ? t("Roll all five dice") : all ? t("Unlock a die to roll, or pick a box") : left ? t("Tap dice to keep them, or pick a box") : t("Pick a box");
}

// The sheet's rows: a heading, the boxes, and the sums between them.
function makeSheet(g) {
  const table = el("table"), head = el("tr"), boxes = boxesOf(g), hasUpper = boxes.some(b => b.face);
  rows = [];
  head.append(el("th", "cf-corner"));
  heads = g.players.map(p => {
    const th = el("th", "cf-name", who(p.name));
    th.scope = "col"; th.title = who(p.name);
    th.style.setProperty("--cc", p.color);
    return th;
  });
  head.append(...heads);
  table.append(head);
  const line = (cls, icon, name, cell) => {
    const tr = el("tr", cls), th = el("th", "cf-box");
    th.scope = "row";
    th.innerHTML = icon;
    th.append(el("span", null, name));
    const cells = g.players.map((p, seat) => { const td = el("td"); td.style.setProperty("--cc", p.color); const e = cell(seat); td.append(e); return e; });
    tr.append(th, ...cells.map(c => c.parentNode));
    table.append(tr);
    return cells;
  };
  const sums = (cls, name, text) => {
    const cells = line(cls, "", name, () => el("span"));
    rows.push({ draw: g => cells.forEach((c, seat) => { c.textContent = text(g, seat); }) });
  };
  const box = b => {
    const cells = line("", boxPic(b), show(b.name), () => {
      const c = el("button", "cf-cell");
      c.addEventListener("click", () => ctx.act({ type: "score", box: b.id }));
      return c;
    });
    rows.push({ draw: (g, live, can, fresh) => cells.forEach((c, seat) => {
      const pts = g.sheets[seat][b.id], offer = seat === g.turn && pts === undefined ? can.get(b.id) : undefined;
      const value = pts ?? (offer ? offer.pts + offer.extra : "");
      c.textContent = value;
      c.disabled = !live || !offer;
      c.classList.toggle("offer", !!offer);
      c.classList.toggle("zero", value === 0);
      c.classList.toggle("new", !!fresh && fresh.seat === seat && fresh.box === b.id);
      c.setAttribute("aria-label", pts !== undefined ? t("{box}, {name}: {n}", { box: b.name, name: g.players[seat].name, n: pts })
        : offer ? t("{box}, {name}: score {n}", { box: b.name, name: g.players[seat].name, n: value })
        : t("{box}, {name}: open", { box: b.name, name: g.players[seat].name }));
    }) });
  };
  boxes.filter(b => b.face).forEach(box);
  if (hasUpper) sums("cf-sum", t("Bonus at {n}", { n: UPPER_GOAL }), (g, s) => upperBonus(g, s) ? `+${upperBonus(g, s)}` : `${upperSum(g, s)}/${UPPER_GOAL}`);
  boxes.filter(b => !b.face).forEach(box);
  if (g.joker) sums("cf-sum", t("Jokers"), (g, s) => g.extra[s] ? `+${g.extra[s]}` : "");
  sums("cf-total", t("Total"), (g, s) => total(g, s));
  sheet.style.setProperty("--rows", rows.length + 1);
  sheet.style.setProperty("--n", g.players.length);
  sheet.replaceChildren(table);
}

function drawSheet(g, live, rolling, fresh) {
  const key = JSON.stringify([g.boxes, g.joker, g.players.map(p => [p.name, p.color])]);
  if (key !== made) { makeSheet(g); made = key; }
  const can = new Map(rolling ? [] : choices(g).map(c => [c.id, c]));
  heads.forEach((h, seat) => {
    h.classList.toggle("turn", !g.done && seat === g.turn);
    h.classList.toggle("out", g.players[seat].out);
  });
  for (const r of rows) r.draw(g, live, can, fresh);
}
