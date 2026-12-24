// Aldeia's table: the narrator, your own card face down, and the village. Nothing on a player's screen may
// say to a neighbour's glance what its card is, so:
//   - the card, and all that goes with it, shows only while it's held;
//   - at night every player can tap the others and sees the same mark, whether or not it does anything;
//   - everyone has the same "My power" button, and its panel opens only when asked for.
// What a device may not know isn't here at all: the host leaves it out (redact in rules.js).
import { nightTargets, canVote, powerOf, readyNeeded, readyCount, isNight, NOBODY } from "./rules.js";
import { ROLES, NIGHT, nightRole, roleAt } from "./roles.js";
import { t, tr, nameOf, alive, living, others } from "./village.js";
import { cardSVG, sceneSVG } from "./art.js";
import { SOUNDS } from "./sounds.js";
import { el } from "../../utils.js";
import { ready, play } from "../../sound.js";

let root, ui, ctx, G, timer = 0;
let held, open, target, mark, heard;   // the card is held; the power panel is open; whom the panel or the shot aims at; the night's tap; what was heard last

const me = () => ctx.mine.length ? ctx.mine[0] : -1;
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
// Builds `node`'s children again only when `key` changed, so a button isn't replaced under a finger.
function fill(node, key, build) {
  key = JSON.stringify(key);
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.replaceChildren(...build().filter(Boolean));
}
const button = (text, cls, onclick) => { const b = el("button", cls, text); b.type = "button"; b.onclick = onclick; return b; };
const picture = (card, cls = "al-pic") => { const s = el("span", cls); s.innerHTML = cardSVG(card); return s; };
const send = a => ctx.act(a, me());

export const view = {
  mount(stage, c) {
    ctx = c; G = null; held = open = false; target = mark = heard = null;
    if (!c.quiet) ready();
    root = el("div", "al");
    ui = { scene: el("div", "al-scene"), sky: el("div", "al-sky"), say: el("div", "al-say ui-scale"), when: el("span", "al-when"), clock: el("b", "al-clock"), line: el("p", "al-line"),
      news: el("ul", "al-news ui-scale"), mine: el("div", "al-mine ui-scale"), card: el("button", "al-card"), told: el("div", "al-told"),
      acts: el("div", "al-acts ui-scale"), panel: el("div", "al-panel ui-scale"), seats: el("div", "al-seats ui-scale"), log: el("details", "al-log ui-scale"), logHead: el("summary"), logList: el("ul"), tiles: [] };
    ui.line.setAttribute("aria-live", "polite");
    const top = el("div", "al-top");
    top.append(ui.when, ui.clock);
    ui.say.append(top, ui.line);
    ui.scene.append(ui.sky, ui.say);
    ui.card.type = "button";
    ui.mine.append(ui.card, ui.told);
    ui.log.append(ui.logHead, ui.logList);
    root.append(ui.scene, ui.news, ui.mine, ui.acts, ui.panel, ui.seats, ui.log);
    stage.append(root);
    holding(ui.card);
    clearInterval(timer);
    timer = setInterval(beat, 250);
  },
  render(g, c) {
    const night = `${g.round} ${g.phase} ${g.step}`;
    if (!G || `${G.round} ${G.phase} ${G.step}` !== night) target = mark = null;
    // Somebody aimed at may have died in the meantime.
    if (target !== null && !alive(g, target)) target = null;
    ctx = c; G = g;
    listen();
    draw();
  },
};

// The card shows only while a finger, the mouse or a key is down on it.
function holding(card) {
  const set = on => { if (held !== on && G) { held = on; draw(); } };
  const up = () => set(false);
  card.addEventListener("pointerdown", e => { if (e.button) return; card.setPointerCapture(e.pointerId); set(true); });
  for (const k of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) card.addEventListener(k, up);
  card.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); set(true); } });
  card.addEventListener("keyup", up);
  card.addEventListener("contextmenu", e => e.preventDefault());
  // The phone is put away, or another app comes up: face down. The listener goes with the view.
  const away = () => { if (!card.isConnected) document.removeEventListener("visibilitychange", away); else if (document.hidden) { open = false; held = false; if (G) draw(); } };
  document.addEventListener("visibilitychange", away);
}

function beat() {
  if (!root.isConnected) { clearInterval(timer); return; }
  if (G) drawClock();
}
function drawClock() {
  const s = G.done || G.until === null ? null : Math.max(0, Math.ceil(Math.min(G.len, G.until - ctx.now()) / 1000));
  setText(ui.clock, s === null ? "" : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : String(s));
  ui.clock.classList.toggle("soon", s !== null && s <= 5);
}

// The sounds of what changed since the last time; none for what had happened before this screen came.
function listen() {
  const now = { rattle: G.rattle ? G.rattle.n : 0, night: isNight(G), step: G.step, round: G.round, shown: G.phase === "shot" }, was = heard;
  heard = now;
  if (!was || ctx.quiet) return;
  if (now.rattle > was.rattle) {
    play(SOUNDS.rattle);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      root.animate([0, -7, 6, -5, 7, -6, 4, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 3 : -2}px)` })), { duration: 220, iterations: 6 });
  }
  if (now.shown && !was.shown) play(SOUNDS.shot);
  else if (now.night && !was.night) play(SOUNDS.night);
  else if (now.night && now.step !== was.step) play(SOUNDS.call);
  else if (!now.night && was.night) play(SOUNDS.dawn);
}

const NARRATOR = {
  deal: () => t("Look at your card, and don't let anybody see it."),
  night: g => g.step ? tr(ROLES[NIGHT[g.step - 1]].night.call) : t("Night falls. The village goes to sleep."),
  talk: () => t("The village wakes up. Who are the wolves?"),
  vote: () => t("Vote: who should be executed?"),
  doomed: g => g.spared ? t("{name} is saved.", { name: nameOf(g, g.doomed) }) : t("{name} is about to be executed. Does anybody step in?", { name: nameOf(g, g.doomed) }),
  dusk: () => t("The sun goes down."),
  shot: g => t("{name} was the Carabineer, and may take somebody along.", { name: nameOf(g, g.queue[0]) }),
};
const HOURS = { deal: () => t("Before the first night"), talk: g => t("Day {n}", { n: g.round }) };

function draw() {
  const g = G, seat = me(), night = !g.done && isNight(g);
  root.classList.toggle("night", night);
  root.classList.toggle("over", g.done);
  root.classList.toggle("watch", seat < 0 && !g.done);
  fill(ui.sky, night, () => { const s = el("div"); s.innerHTML = sceneSVG(night); return [s.firstChild]; });
  setText(ui.when, g.done ? t("The end") : g.phase === "deal" ? HOURS.deal() : night ? t("Night {n}", { n: g.round }) : HOURS.talk(g));
  setText(ui.line, g.done ? (g.winner === "wolves" ? t("The wolves win") : g.winner ? t("The village wins") : t("Nobody is left alive")) : NARRATOR[g.phase](g));
  drawClock();
  drawNews(g, night);
  drawMine(g, seat);
  drawActs(g, seat);
  drawPanel(g, seat);
  drawSeats(g, seat);
  drawLog(g);
}

const entry = (g, l) => {
  const li = el("li");
  if (l.s != null && g.shown[l.s] && l.s !== g.doomed) li.append(picture(g.shown[l.s]));
  li.append(el("span", null, tr(l.m)));
  return li;
};
// What the night or the vote has just brought. While the village sleeps only what happens meanwhile.
function drawNews(g, night) {
  const news = g.phase === "deal" ? [] : g.log.slice(g.news);
  ui.news.hidden = !news.length;
  fill(ui.news, [news, g.shown, g.done], () => news.map(l => entry(g, l)));
}

// --- your card ---
function secret(g, seat) {
  const key = roleAt(g, seat), role = ROLES[key];
  const lines = [["b", tr(role.name)], ["p", tr(role.does)]];
  const say = (text, cls) => lines.push(["p", text, cls]);
  if (g.inherited && g.inherited.seat === seat) say(t("You inherited this card from {name}.", { name: nameOf(g, g.inherited.from) }), "al-hint");
  if (g.pact && g.pact.seat === seat && !g.inherited) say(t("You inherit the card of {name}.", { name: nameOf(g, g.pact.to) }), "al-hint");
  const mates = role.night && role.night.mates ? others(g, seat).filter(i => roleAt(g, i) === key) : [];
  if (mates.length && !g.done) say(t("With you: {names}.", { names: { l: mates.map(i => nameOf(g, i)), s: ", ", e: ", " } }), "al-hint");
  if (alive(g, seat) && g.phase === "night") {
    if (g.night.blind === seat) say(t("You are blind tonight: no power until the next night."), "al-now");
    else if (nightRole(g) === key) {
      say(role.night.ask(g, seat), "al-now");
      const to = g.night.picks[seat];
      if (nightTargets(g, seat).length) say(to == null ? t("Chosen: nobody yet.") : t("Chosen: {name}. Tap again to undo.", { name: nameOf(g, to) }), "al-now");
    }
  }
  return lines;
}
function drawMine(g, seat) {
  ui.mine.hidden = seat < 0 || g.done;
  if (ui.mine.hidden) return;
  const card = held ? g.cards[seat] : null;
  fill(ui.card, [card], () => [picture(card, "al-face")]);
  ui.card.setAttribute("aria-label", t("Hold to see your card"));
  root.classList.toggle("peek", held);
  const lines = held ? secret(g, seat) : [["b", t("Your card")], ["p", alive(g, seat) ? t("Hold the card to see it. It hides when you let go.") : t("You are dead. Keep what you know to yourself.")]];
  fill(ui.told, lines, () => lines.map(([tag, text, cls]) => el(tag, cls, text)));
}

// --- what you can do ---
function drawActs(g, seat) {
  const acts = [];
  const add = (id, text, cls, onclick) => acts.push([id, text, cls, onclick]);
  let note = "";
  if (seat >= 0 && !g.done) {
    const here = alive(g, seat);
    if (here && (g.phase === "deal" || g.phase === "talk")) {
      const n = { n: readyCount(g), of: readyNeeded(g) };
      const on = !g.ready[seat];
      add("ready", g.phase === "deal" ? (on ? t("I've seen my card ({n}/{of})", n) : t("Waiting for the others ({n}/{of})", n)) : on ? t("Ready to vote ({n}/{of})", n) : t("Not ready yet ({n}/{of})", n), on ? "" : "ghost", () => send({ t: "ready", on }));
    }
    if (g.phase === "vote" && here) {
      if (!canVote(g, seat)) note = t("You are blind today and can't vote.");
      else {
        note = g.voted[seat] ? t("You can still change your vote.") : t("Tap a player to vote.");
        add("nobody", t("Nobody"), g.votes[seat] === NOBODY ? "" : "ghost", () => send({ t: "vote", to: NOBODY }));
      }
    }
    if (g.phase === "shot" && g.queue[0] === seat) {
      note = t("Tap who to take with you.");
      if (target !== null && !open) add("shoot", t("Take {name}", { name: nameOf(g, target) }), "", () => send({ t: "shoot", to: target }));
      add("spare", t("Nobody"), "ghost", () => send({ t: "shoot", to: null }));
    }
    if (g.phase === "night" && here) note = g.step ? t("Hold your card to see if it's your turn. Everyone may tap a player.") : t("Shh…");
    add("power", open ? t("Close") : t("My power"), "ghost", () => { open = !open; target = null; draw(); });
  } else if (seat < 0 && !ctx.quiet && !g.done) note = t("You are watching. The cards stay secret until the end.");
  ui.acts.hidden = !acts.length && !note;
  fill(ui.acts, [note, acts.map(a => a.slice(0, 3)), target], () => [note && el("p", "note", note), ...acts.map(([, text, cls, onclick]) => button(text, cls, onclick))]);
}
// The power panel: the same button opens it for everyone, and most find nothing there.
function drawPanel(g, seat) {
  ui.panel.hidden = !open || seat < 0 || g.done;
  if (ui.panel.hidden) { fill(ui.panel, null, () => []); return; }
  const p = powerOf(g, seat);
  const to = p && p.targets ? p.targets(g, seat) : null;
  fill(ui.panel, [p && [p.ask(g, seat), p.button], to, target], () => {
    if (!p) return [el("p", "note", t("Nothing to use now."))];
    const out = [el("p", "note", p.ask(g, seat))];
    if (to) {
      const row = el("div", "al-pick");
      row.append(...to.map(i => button(nameOf(g, i), i === target ? "small" : "small ghost", () => { target = i; draw(); })));
      out.push(row);
    }
    const go = button(to && target !== null ? `${tr(p.button)}: ${nameOf(g, target)}` : tr(p.button), "danger ghost", () => { send({ t: "power", to: target }); target = null; if (alive(g, seat)) open = false; draw(); });
    go.disabled = !!to && target === null;
    return [...out, go];
  });
}

// --- the village ---
function tap(i) {
  const g = G, seat = me();
  if (seat < 0 || g.done || !alive(g, i)) return;
  if (g.phase === "vote" && canVote(g, seat) && i !== seat) send({ t: "vote", to: i });
  else if (g.phase === "shot" && g.queue[0] === seat) { target = i; draw(); }
  else if (g.phase === "night" && g.step && alive(g, seat)) {
    // The same mark for everyone; only the role called sends something.
    mark = mark === i ? null : i;
    if (nightTargets(g, seat).includes(i)) send({ t: "pick", to: mark });
    draw();
  }
}
function stateOf(g, i) {
  if (g.players[i].left) return t("left");
  if (!alive(g, i)) return g.shown[i] ? tr(ROLES[roleAt(g, i)].name) : t("buried");
  if (g.done) return "";
  if (g.phase === "vote") return i === g.blinded ? t("blind") : g.voted[i] ? t("voted") : t("thinking…");
  if ((g.phase === "deal" || g.phase === "talk") && g.ready[i]) return t("ready");
  if (["doomed", "dusk", "shot"].includes(g.phase) && g.tally[i] !== undefined) return g.tally[i] === NOBODY ? t("voted for nobody") : t("voted for {name}", { name: nameOf(g, g.tally[i]) });
  return i === g.blinded ? t("blind") : "";
}
function drawSeats(g, seat) {
  while (ui.tiles.length > g.players.length) ui.tiles.pop().remove();
  while (ui.tiles.length < g.players.length) {
    const i = ui.tiles.length, b = button(null, "al-seat", () => tap(i));
    ui.tiles.push(b);
    ui.seats.append(b);
  }
  const voting = g.phase === "vote" && seat >= 0 && canVote(g, seat), aiming = g.phase === "shot" && g.queue[0] === seat, asleep = g.phase === "night" && g.step > 0 && seat >= 0 && alive(g, seat);
  ui.tiles.forEach((b, i) => {
    // Cards this device knows but the village doesn't (the other wolves) show only while the card is held.
    const card = g.shown[i] || (g.done || ctx.quiet || held) && g.cards[i] || null;
    const text = g.done ? tr(ROLES[roleAt(g, i)].name) : stateOf(g, i), out = !alive(g, i);
    const chosen = !out && (voting ? g.votes[seat] === i : aiming ? !open && target === i : asleep ? mark === i : g.phase === "doomed" && g.doomed === i);
    b.style.setProperty("--c", (ctx.seats[i] && ctx.seats[i].color) || g.players[i].color);
    b.className = "al-seat" + (out ? " out" : "") + (chosen ? " on" : "") + (i === seat ? " you" : "") + (g.phase === "doomed" && g.doomed === i ? " doomed" : "");
    b.disabled = out || !(voting && i !== seat || aiming || asleep);
    b.setAttribute("aria-pressed", chosen);
    fill(b, [card, g.players[i].name, text, i === seat], () => [picture(card), el("b", "al-name", g.players[i].name), el("small", null, text || (i === seat ? t("you") : ""))]);
  });
}

// --- the story so far; at the end with what happened in secret ---
function drawLog(g) {
  const lines = g.done ? [...g.diary.map(l => ({ ...l, secret: true })), ...g.log].map((l, k) => ({ ...l, k })).sort((a, b) => a.r - b.r || a.k - b.k) : g.log;
  ui.log.hidden = !lines.length || ctx.quiet;
  setText(ui.logHead, g.done ? t("The whole story") : t("The story so far"));
  fill(ui.logList, [lines, g.done], () => {
    const out = [];
    let r = 0;
    for (const l of lines) {
      if (l.r !== r) out.push(el("li", "al-round", t("Night and day {n}", { n: r = l.r })));
      out.push(el("li", l.secret ? "al-secret" : null, tr(l.m)));
    }
    return out;
  });
  if (g.done && !ui.log.dataset.over) { ui.log.dataset.over = "1"; ui.log.open = true; }
}
