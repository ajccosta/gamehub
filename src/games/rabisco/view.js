// Rabisco's table: the time and the word (or its letters so far), the paper and the drawer's tools
// (paper.js) or the guessers' field, and the guesses. The field sits above the paper so a phone's
// keyboard never covers it, and the rest shrinks to fit.
import { hint, hasGot, isGuesser, teamOf, GUESS_MAX } from "./rules.js";
import { makePaper, BEAT_MS, PEN } from "./paper.js";
import { el } from "../../utils.js";
import { scope, language, who as shown } from "../../i18n.js";

const { t } = scope("rabisco");

const KEYBOARD = 120;                 // px the visible page loses when it's a keyboard that opened

let root, ui, ctx, G, paper, timer = 0;
let drawnFor;  // what the paper's note and the guesses were last drawn for

const me = () => ctx.mine.length ? ctx.mine[0] : -1;
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export const view = {
  keep: true,   // the drawer's stroke and the guess being typed outlive a change of language: render changes the texts
  mount(stage, c) {
    ctx = c; G = null; drawnFor = {};
    paper = makePaper(g => g.phase === "reveal" || g.done ? g.word : "");
    root = el("div", "rb");
    ui = { top: el("div", "rb-top ui-scale"), time: el("b", "rb-time"), word: el("div", "rb-word"), round: el("span", "rb-round"), texts: [] };
    ui.top.append(ui.time, ui.word, ui.round);
    buildForm();
    ui.note = el("div", "rb-note ui-scale");
    paper.sheet.append(ui.note);
    ui.log = el("ul", "rb-log ui-scale");
    root.append(ui.top, ui.form, paper.el, paper.tools, ui.log);
    stage.append(root);
    if (window.visualViewport) for (const type of ["resize", "scroll"]) visualViewport.addEventListener(type, fit);  // the same fit: added once
    clearInterval(timer);
    timer = setInterval(beat, BEAT_MS);
  },

  render(g, c) {
    ctx = c; G = g;
    if (drawnFor.lang !== language()) {
      drawnFor = { focus: drawnFor.focus, word: drawnFor.word, lang: language() };
      for (const say of ui.texts) say();
      paper.say();
    }
    if (paper.render(g, ctx)) ui.input.value = "";
    const seat = me(), guesser = !g.done && isGuesser(g, seat);
    ui.form.hidden = !guesser;
    if (!guesser) fit();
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

  live: (seat, d) => paper.live(seat, d),
  pad: { point: PEN },
};

function beat() {
  if (!root.isConnected) { clearInterval(timer); return; }
  if (!G) return;
  drawTop();
  paper.beat();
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

// With a phone's keyboard open the page keeps its size and the keyboard covers the bottom of it: fit the
// game into what's left, and (style.css) put the hub's header away meanwhile.
function fit() {
  if (!root || !root.isConnected || !window.visualViewport) return;
  const v = visualViewport, typing = !ui.form.hidden && document.activeElement === ui.input && innerHeight - v.height * v.scale > KEYBOARD;
  root.classList.toggle("typing", typing);
  root.style.height = typing ? `${Math.max(160, v.offsetTop + v.height - root.getBoundingClientRect().top - 6)}px` : "";
}
