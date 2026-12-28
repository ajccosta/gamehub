// Desenrasca's table: the paper (Rabisco's), beside or under it a panel (the drawer's tools and buttons,
// or between turns the last word, the score and who draws next), and over it all the look-away screens.
// The word is put on the page only by secret() and, once a turn is over, by the panel between turns.
import { teamOf, mates, wordOf, canSwap } from "./rules.js";
import { pic, TEAM_COLORS } from "./art.js";
import { makePaper, BEAT_MS, PEN } from "../rabisco/paper.js";
import { el } from "../../utils.js";
import { scope, language, who as shown } from "../../i18n.js";

const { t } = scope("desenrasca");
const SETTLE_MS = 700;   // a screen that just came up ignores taps meant for the one before

let root, ui, ctx, G, paper, sound = null, timer = 0, drawn;

const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const name = i => shown(G.players[i].name);
const color = seat => TEAM_COLORS[teamOf(G, seat)];
const holding = () => ctx.mine.includes(G.drawer);                    // the drawer uses this device
const shared = () => holding() || !ctx.mine.length;                   // this shows what the shared screen does: an onlooker, the preview
const alone = () => ctx.mine.length === 1 && ctx.mine[0] === G.drawer;   // and nobody else does

export const view = {
  keep: true,   // the stroke being drawn outlives a change of language: render changes the texts
  mount(stage, c) {
    ctx = c; G = null; drawn = {};
    paper = makePaper(g => g.past ? g.past.word : g.done && g.turn >= 0 ? wordOf(g) : "");
    root = el("div", "dr");
    ui = { top: el("div", "dr-top ui-scale"), time: el("b", "dr-time"), mid: el("div", "dr-mid"), round: el("span", "dr-round"),
      side: el("div", "dr-side"), panel: el("div", "dr-panel ui-scale"), cover: el("div", "dr-cover"), count: el("b", "dr-count") };
    ui.top.append(ui.time, ui.mid, ui.round);
    ui.side.append(paper.tools, ui.panel);
    root.append(ui.top, paper.el, ui.side, ui.cover);
    stage.append(root);
    clearInterval(timer);
    timer = setInterval(beat, BEAT_MS);
  },
  render(g, c) {
    ctx = c; G = g;
    if (drawn.lang !== language()) { drawn = { lang: language(), chimed: drawn.chimed }; paper.say(); }
    paper.render(g, ctx);
    root.classList.toggle("start", g.turn < 0);   // no drawing to show yet
    root.classList.toggle("between", g.phase === "between");
    chime();
    draw();
  },
  live: (seat, d) => paper.live(seat, d),
  pad: { point: PEN },
};

function beat() {
  if (!root.isConnected) { clearInterval(timer); return; }
  if (!G) return;
  draw();
  paper.beat();
}

// Everything but the paper. Each part is made again only when what it shows changes, so a tap isn't lost.
function draw() {
  const left = G.done || !G.ends ? 0 : Math.max(0, Math.ceil((G.ends - ctx.now()) / 1000));
  setText(ui.time, G.phase === "draw" && !G.done ? String(left) : "");
  ui.time.classList.toggle("low", left <= 10);
  setText(ui.round, t("Round {n}/{total}", { n: G.round, total: G.set.rounds }));
  setText(ui.count, String(left));
  const word = secret(), key = [G.turn, G.phase, G.done, G.drawer, ctx.mine, word];
  part("mid", ui.mid, key, () => G.phase === "draw" ? [word ? el("b", null, word) : label("open", G.drawer, t("Team {n}, say what it is!", { n: teamOf(G, G.drawer) + 1 }))] : []);
  part("panel", ui.panel, [...key, G.past, G.scores, G.over, G.players.map(p => p.out)], () => G.done ? score() : G.phase === "between" ? between() : G.phase === "draw" && holding() ? calls() : []);
  part("cover", ui.cover, [...key, canSwap(G)], () => G.done ? [] : COVERS[G.phase] ? COVERS[G.phase](word) : []);
}
function part(id, node, about, make) {
  const key = JSON.stringify(about);
  if (drawn[id] === key) return;
  drawn[id] = key;
  node.replaceChildren(...make());
  node.hidden = !node.firstChild;
}

// The word, if this screen may show it now, else "": while the drawer reads it with the others looking
// away, and to a drawer who is alone at their device.
function secret() {
  if (G.done || !holding()) return "";
  if (G.phase === "word") return ctx.now() < G.ends && (!G.alone || alone()) ? wordOf(G) : "";
  return G.phase === "draw" && G.alone && alone() ? wordOf(G) : "";
}

function button(text, action, cls = "", picture = "") {
  const b = el("button", cls), { turn, phase, at } = G;
  b.type = "button";
  b.innerHTML = picture;
  b.append(el("span", null, text));
  b.onclick = () => {
    if (G.turn !== turn || G.phase !== phase || (phase !== "word" && ctx.now() - at < SETTLE_MS)) return;
    if (phase === "between") wake();
    paper.keep();   // the last strokes go in before the turn moves on
    ctx.act({ ...action, turn }, G.drawer);
  };
  return b;
}
function label(id, seat, text) {
  const p = el("span", "dr-label");
  p.innerHTML = pic(id, color(seat));
  p.append(el("b", null, text));
  return p;
}

// ---- the screens over the paper, by phase

const COVERS = {
  away: () => shared()
    ? cover("shut", t("{name}, you're drawing", { name: name(G.drawer) }), t("Everyone else, look away!"), ui.count, t("The word comes up when this reaches zero."))
    : waiting(),
  word: word => !shared() || (G.alone && !alone()) ? waiting()
    : cover(G.alone ? "open" : "shut", t("Only {name} looks", { name: name(G.drawer) }), word && el("b", "dr-word", word), ui.count, holding() && row(
      button(t("Hide it"), { t: "skip" }), canSwap(G) && button(t("Another word"), { t: "swap" }, "ghost"))),
  look: () => cover("open", t("Everyone can look!"), t("{name}, call the others and get ready to draw.", { name: name(G.drawer) }), ui.count, holding() && button(t("Start drawing"), { t: "skip" })),
};
const waiting = () => cover("open", t("{name} is reading the word", { name: name(G.drawer) }), t("Team {n} guesses", { n: teamOf(G, G.drawer) + 1 }));
// A row of heads, one for each player but the drawer, a title and the lines under it.
function cover(id, title, ...lines) {
  const heads = el("div", "dr-heads"), box = el("div", "dr-box ui-scale");
  heads.innerHTML = G.players.map((p, i) => p.out || i === G.drawer ? "" : pic(id, color(i))).join("");
  box.append(heads, el("h2", null, title), ...lines.filter(Boolean).map(l => typeof l === "string" ? el("p", null, l) : l));
  return [box];
}
function row(...list) { const r = el("div", "dr-row"); r.append(...list.filter(Boolean)); return r; }

// ---- the panel

const calls = () => [button(t("Guessed it"), { t: "got" }, "", pic("got")), button(t("Pass"), { t: "pass" }, "ghost", pic("pass")),
  !G.alone && button(t("See the word"), { t: "peek" }, "ghost", pic("peek"))].filter(Boolean);

function between() {
  const out = [], { past } = G;
  if (past) {
    const box = el("div", "dr-past");
    box.append(el("b", "dr-word", past.word), el("span", null, past.got ? t("Team {n} guessed it: +1", { n: teamOf(G, past.drawer) + 1 }) : t("Not guessed")));
    if (holding()) box.append(button(past.got ? t("Take the point back") : t("Give the point"), { t: "fix" }, "ghost small"));
    out.push(box);
  }
  if (G.over) out.push(holding() ? button(t("See the result"), { t: "finish" }) : el("p", null, t("That was the last drawing")));
  else {
    const next = el("div", "dr-next");
    next.append(label("open", G.drawer, t("{name} draws next", { name: name(G.drawer) })));
    next.append(holding() ? button(t("I'm {name}: start", { name: name(G.drawer) }), { t: "go", alone: alone() }) : el("p", null, t("Waiting for {name} to start", { name: name(G.drawer) })));
    out.push(next);
  }
  return [...out, ...score()];
}

function score() {
  const list = el("ul", "dr-score");
  list.append(...G.scores.map((n, k) => {
    const li = el("li");
    li.innerHTML = pic("open", TEAM_COLORS[k]);
    const who = el("span");
    who.append(el("b", null, t("Team {n}", { n: k + 1 })), ` ${mates(G, k).map(name).join(", ")}`);
    li.append(who, el("b", null, String(n)));
    return li;
  }));
  return [list];
}

// ---- a sound to call back those looking away, and one when the time is up

// Browsers let a page make sound only after a tap: the one that starts a turn.
function wake() {
  try { sound ??= new AudioContext(); sound.resume(); } catch { sound = null; }
}
const TUNES = { look: [660, 880], between: [440] };
function chime() {
  const key = `${G.turn} ${G.phase} ${G.at}`, first = drawn.chimed === undefined;
  if (drawn.chimed === key) return;
  drawn.chimed = key;
  const tune = TUNES[G.phase];
  if (first || !tune || !sound || !holding() && !ctx.mine.includes(G.past?.drawer)) return;
  tune.forEach((hz, i) => {
    const at = sound.currentTime + i * .16, tone = sound.createOscillator(), loud = sound.createGain();
    tone.frequency.value = hz;
    loud.gain.setValueAtTime(.2, at);
    loud.gain.exponentialRampToValueAtTime(.001, at + .3);
    tone.connect(loud).connect(sound.destination);
    tone.start(at);
    tone.stop(at + .3);
  });
}
