// Corroios' track. Every frame it runs the game on from the last state to the host's clock (the same
// simulation the rules use). This device's flips are taken in at once; the others' arrive on the live
// channel, and when one changes what was already drawn, that runner glides to its new place
// (../../smooth.js). Everybody sees the same length of track, whatever the screen's shape.
import { net, DT, VIEW_W, VIEW_H, LINE, READY_MS, solo, seedOf, metres } from "./rules.js";
import { T, trackOf, colAt } from "./tracks.js";
import { W, H } from "./run.js";
import { LOOKS, TOWN } from "./art.js";
import { el, store } from "../../utils.js";
import { scope, who } from "../../i18n.js";
import { Fade } from "../../smooth.js";
import { Timeline } from "../../shared.js";
import { frames } from "../noisy.js";
import { SOUNDS, heard } from "./sounds.js";
import { MUSIC } from "./music.js";

const { t, msg } = scope("corroios");

// The key of each player at this device, first to last; one alone may use any of ALONE.
const KEYS = [["Space", () => t("Space")], ["KeyP", () => "P"], ["KeyQ", () => "Q"], ["KeyM", () => "M"], ["KeyC", () => "C"], ["Enter", () => t("Enter")]];
const ALONE = ["Space", "Enter", "ArrowUp", "ArrowDown", "KeyW", "KeyS", "KeyX"];
const AGAIN_MS = 70, TIMES = 3;    // a flip is told this often, for messages that get lost
const TURN_MS = 110;               // turning over, in the drawing
const GONE_MS = 450;               // a runner who's out fades away
const NAMES_MS = 3000;             // the others' names show this long into a round; then they'd only get in the way
const STRIDE = 34;                 // px a leg's step takes
const LAYERS = [["far", .15], ["near", .35]];   // the town, and how fast it goes by
const LOOK = "gh-corroios-look";   // which of LOOKS this device shows; the others in the room pick their own
const NS = "http://www.w3.org/2000/svg";

const ears = frames(SOUNDS, heard);
let look, root, svg, back, lookBtn, town, world, tiles, droneEl, men, bar, keys, msgEl, ctx, G, raf, line, slip, face, told, cols, was, droneY, shown;

const group = (parent, inner = "", cls) => { const g = document.createElementNS(NS, "g"); if (cls) g.setAttribute("class", cls); g.innerHTML = inner; parent.append(g); return g; };
const move = (node, x, y, more = "") => node.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})${more}`);
const kept = () => LOOKS[store.get(LOOK)] ? store.get(LOOK) : Object.keys(LOOKS)[0];
const text = (node, s) => { if (node.textContent !== s) node.textContent = s; };
const colour = i => G.players[i].color || "#888";
const mySeats = () => G ? ctx.mine.filter(i => G.players[i] && !G.robot[i] && !G.gone[i]) : [];

export const view = {
  latest: true,
  mount(stage, c) {
    ctx = c; G = null; raf = 0; shown = null;
    root = el("div", "cr");
    root.tabIndex = 0;
    bar = el("div", "cr-bar ui-scale");
    const wrap = el("div", "cr-wrap");
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${VIEW_W} ${VIEW_H}`);
    svg.classList.add("cr-track");
    back = group(svg);
    town = LAYERS.map(() => group(svg));
    world = group(svg);
    tiles = group(world); tiles.setAttribute("shape-rendering", "crispEdges");
    msgEl = el("div", "cr-msg");
    keys = el("div", "cr-keys ui-scale pad-swap");
    wrap.append(svg, msgEl);
    // Previews, reviews and recordings show the look picked here, without the button and who made the music.
    lookBtn = c.quiet ? null : el("button", "ghost small cr-look");
    if (lookBtn) {
      lookBtn.type = "button";
      lookBtn.addEventListener("pointerdown", e => e.stopPropagation());    // not a flip
      lookBtn.addEventListener("click", nextLook);
      wrap.append(lookBtn, el("div", "cr-credit", t("Music: {name}", { name: MUSIC.artist })));
    }
    root.append(bar, wrap, keys);
    men = droneEl = null;
    dress(kept());
    stage.append(root);
    root.addEventListener("pointerdown", press);
    root.addEventListener("keydown", key);
  },
  render(g, c) {
    ctx = c;
    const fresh = !G || g.seed !== G.seed;
    G = g;
    if (fresh) begin();
    line.rebase(g, ctx.now());
    showKeys();
    if (mySeats().length && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    if (!raf) raf = requestAnimationFrame(frame);
  },
  live(seat, data) {
    if (G && G.players[seat] && !G.robot[seat]) for (const a of net.acts(data)) line.add(net.hit(seat, a), ctx.now());
  },
};

// Puts everything in one of LOOKS, also in the middle of a run.
function dress(id) {
  look = LOOKS[id];
  root.dataset.look = id;
  back.innerHTML = `<rect width="${VIEW_W}" height="${VIEW_H}" fill="${look.sky}"/>${look.stars}`;
  LAYERS.forEach(([k], i) => { town[i].innerHTML = [0, 1, 2].map(n => `<g transform="translate(${n * TOWN} 0)">${look[k]}</g>`).join(""); });
  if (men) men.forEach(({ body }, i) => { body.innerHTML = manOf(i); });
  if (droneEl) droneEl.innerHTML = look.drone;
  clear();
  if (lookBtn) lookBtn.textContent = t("Look: {name}", { name: look.name });
}
function nextLook() {
  const ids = Object.keys(LOOKS), id = ids[(ids.indexOf(root.dataset.look) + 1) % ids.length];
  store.set(LOOK, id);
  dress(id);
  if (mySeats().length) root.focus({ preventScroll: true });   // or the space bar would press it again
}
const manOf = i => `<g class="cr-fast">${look.streaks}</g>${look.runner(colour(i))}`;

// A game just begun: its runners and a clean track.
function begin() {
  line = new Timeline(net, glide);
  ears.reset();
  slip = G.players.map(() => new Fade(160));
  face = G.players.map(() => 1);
  told = {};
  was = 0; droneY = VIEW_H / 2; shown = null;
  if (men) for (const m of men) m.g.remove();
  if (droneEl) droneEl.remove();
  men = G.players.map((p, i) => {
    const g = group(world, "", "cr-man"), body = group(g, manOf(i));
    const tag = document.createElementNS(NS, "text");
    tag.setAttribute("class", "cr-tag");
    tag.setAttribute("fill", colour(i));
    g.append(tag);
    return { g, body, tag };
  });
  droneEl = group(world, look.drone);
  clear();
}
function clear() { tiles.textContent = ""; cols = new Map(); }

// The keys of this device's players, shown under the track.
const keyOf = seat => KEYS[mySeats().indexOf(seat)];
function showKeys() {
  const mine = mySeats(), many = mine.length > 1;
  const html = mine.map(i => `<span><i style="background:${colour(i)}"></i><kbd>${keyOf(i)?.[1]() || ""}</kbd></span>`).join("");
  const hint = !mine.length ? "" : `<span class="cr-byKey">${html}${many ? "" : t("or a click: turn over")}</span><span class="cr-byTap">${many ? t("Tap your part of the screen to turn over, left to right:") + mine.map(i => `<i style="background:${colour(i)}"></i>`).join("") : t("Tap anywhere to turn over")}</span>`;
  if (keys.dataset.is !== hint) { keys.dataset.is = hint; keys.innerHTML = hint; }
}

function key(e) {
  const mine = mySeats();
  if (!mine.length || e.metaKey || e.ctrlKey || e.altKey) return;
  const seat = mine.length === 1 ? (ALONE.includes(e.code) ? mine[0] : undefined) : mine[KEYS.findIndex(k => k[0] === e.code)];
  if (seat === undefined) return;
  e.preventDefault();
  if (!e.repeat) flip(seat);
}
// A tap anywhere; players sharing the screen each have a part of its width.
function press(e) {
  const mine = mySeats();
  if (!mine.length || e.button > 0) return;
  e.preventDefault();
  root.focus({ preventScroll: true });
  const r = root.getBoundingClientRect(), k = Math.floor((e.clientX - r.left) / r.width * mine.length);
  flip(mine[Math.max(0, Math.min(mine.length - 1, k))]);
}
function flip(seat) {
  const now = ctx.now();
  line.open(net.snap(now), now);
  const h = line.hit(seat, { at: now }, now);
  if (!h) return;
  told[seat] = { n: 0, at: -Infinity };
  tell(seat, now);
  ctx.act({ t: "hit", at: h.at }, seat);
}
function tell(seat, now) {
  const o = told[seat];
  if (!o || o.n >= TIMES || now - o.at < AGAIN_MS) return;
  o.n++; o.at = now;
  ctx.live({ h: net.pack(line.recent(seat, now)) }, seat);
}

// News put runners somewhere else than where they were drawn: hide the jump.
function glide(a, b) {
  if (a.round !== b.round) return;
  const now = ctx.now();
  b.p.forEach((p, i) => {
    const dx = a.p[i].x - p.x, dy = a.p[i].y - p.y;
    if (Math.abs(dx) + Math.abs(dy) > .5) slip[i].jump(dx, dy, now);
  });
}

function frame() {
  raf = 0;
  if (!root.isConnected || !G) return;
  const now = ctx.now();
  line.open(line.shown.t, now);
  const s = line.show(now, 0);
  for (const i of mySeats()) tell(i, now);
  ears.hear(ctx, s);
  draw(s, now);
  raf = requestAnimationFrame(frame);
}

function draw(s, now) {
  // Between two steps of the rules, so it runs evenly at any frame rate.
  const next = net.advance(s, s.t + DT), k = next.round === s.round ? Math.max(0, Math.min(1, (now - s.t) / DT)) : 0;
  const mix = (a, b) => a + (b - a) * k, ms = Math.max(0, Math.min(100, now - was)), mine = mySeats();
  was = now;
  const cam = mix(s.cam, next.cam);
  if (shown !== s.round) { shown = s.round; clear(); for (const f of slip) f.clear(); s.p.forEach((p, i) => face[i] = p.g); }
  move(world, -cam, 0);
  town.forEach((g, i) => move(g, -(cam * LAYERS[i][1] % TOWN), 0));
  const tr = trackOf(seedOf(s)), a = Math.floor(cam / T) - 1, b = Math.ceil((cam + VIEW_W) / T) + 1;
  for (const [i, node] of cols) if (i < a || i > b) { node.remove(); cols.delete(i); }
  for (let i = a; i <= b; i++) if (!cols.has(i)) cols.set(i, group(tiles, look.column(colAt(tr, i), i * T)));

  let last = null;
  men.forEach(({ g, body, tag }, i) => {
    const p = s.p[i], q = next.p[i], off = slip[i].at(now), left = p.out ? 1 - (s.t - p.out) / GONE_MS : 1;
    g.style.display = left > 0 ? "" : "none";
    if (left <= 0) return;
    g.style.opacity = left;
    const x = mix(p.x, q.x) + off.x, y = mix(p.y, q.y) + off.y;
    const step = ms / TURN_MS * 2;
    face[i] += Math.max(-step, Math.min(step, p.g - face[i]));
    move(g, x + W / 2, y + H / 2);
    body.setAttribute("transform", `scale(1 ${face[i].toFixed(2)})`);
    const legs = !p.on ? "air" : Math.floor(x / STRIDE) % 2 ? "a" : "b", cls = `cr-man cr-is-${legs}${p.fast > s.t && !p.out ? " cr-boosted" : ""}`;
    if (g.getAttribute("class") !== cls) g.setAttribute("class", cls);
    text(tag, mine.length > 1 && mine.includes(i) ? keyOf(i)?.[1]() || "" : solo(s) || !mine.includes(i) && now > s.startAt + NAMES_MS ? "" : who(G.players[i].name));
    tag.setAttribute("y", p.g > 0 ? -H / 2 - 6 : H / 2 + 16);
    if (!p.out && (!last || x < last.x)) last = { x, y };
  });
  // The drone keeps an eye on whoever is last.
  if (last) droneY += (Math.max(40, Math.min(VIEW_H - 40, last.y + H / 2)) - droneY) * Math.min(1, ms / 250);
  move(droneEl, cam + 6, droneY + 4 * Math.sin(now / 180));

  drawBar(s, mine);
  text(msgEl, word(s, now, mine));
}

function word(s, now, mine) {
  const left = s.startAt - now;
  if (left > 0) return left > READY_MS - 800 && s.round > 1 ? t("Round {n}", { n: s.round }) : String(Math.max(1, Math.min(3, Math.ceil(left / 600))));
  if (left > -500) return t("Run!");
  if (!s.end) return "";
  if (solo(s)) return t("{n} metres", { n: metres(s.p[0]) });
  const w = s.end.winner;
  return mine.length === 1 && w === mine[0] ? t("You win the round!") : t("{name} wins the round", { name: s.players[w].name });
}

// Everybody's rounds won, over the track; alone, how far.
function drawBar(s, mine) {
  const key = JSON.stringify([s.wins, s.p.map(p => !!p.out), s.gone, solo(s) ? metres(s.p[0]) : 0, mine]);
  if (bar.dataset.is === key) return;
  bar.dataset.is = key;
  bar.replaceChildren(...s.players.map((p, i) => {
    const box = el("span", `cr-who${s.p[i].out ? " out" : ""}${mine.includes(i) ? " mine" : ""}`), dot = el("i"), name = el("b", null, who(p.name));
    dot.style.background = colour(i);
    box.append(dot, name);
    if (solo(s)) box.append(el("span", null, t("{n} m", { n: metres(s.p[i]) })));
    else { const pips = el("span", "cr-pips"); for (let n = 0; n < s.target; n++) pips.append(el("i", n < s.wins[i] ? "on" : "")); box.append(pips); }
    return box;
  }));
}

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = {
  seats: () => mySeats(),
  controls: [{ on: ["a", "b", "x", "y", "r1", "r2"], show: ["a"], name: msg("Turn over"), do: (seat, on) => on && flip(seat) }],
  rumble: { out: [1, .6, 350], boost: [.3, .6, 180] },
};
