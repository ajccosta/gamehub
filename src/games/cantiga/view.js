// Cantigas de Amigo's table. While writing: the part's rule cards, the song's other parts as thin lanes, and the
// grid of squares. While listening and at the end: the whole song in lanes, with who wrote each.
// Built once for each stage or tab (KEY), and only touched up in between, so no tap is lost to a redraw.
import { PARTS, STAGES, BAND, SECTIONS, STYLES, STYLE_IDS, TITLES, STEPS, BAR, CHORUS, DRUMS, BASS_ROWS, withRow, rowsIn, lasts, chordAt, chordOn, minorChord, fits, noteName, tuneNote, noteOf, slotsOf, songLen, stepLen, TEMPO, inTempo, tempoOf, styleTempo } from "./music.js";
import { CARDS, kept } from "./cards.js";
import { canWrite, writesIn, jobOf, clappable, clapsFor, pointsFor, waitingFor, songEnds } from "./rules.js";
import { art } from "./art.js";
import * as player from "./player.js";
import { songFile } from "./wav.js";
import { el } from "../../utils.js";
import { readyFile, offerFile } from "../../save.js";
import { scope, language, who } from "../../i18n.js";

const { t, tr } = scope("cantiga");

const BEAT_MS = 50, HOPE_MS = 2500, NARROW = 560;   // how long a square stays as tapped while the host hasn't said so; px
const BANDSET = new Set(BAND);

let root, ui, ctx, G, timer = 0, sizes;
let key, look;          // what the screen was built for; what this device is looking at
let hopes, cleared;     // squares tapped and not confirmed yet; what Clear took away
let pace = null;        // a tempo chosen and not confirmed yet
let tuned = "", muted = false;

const me = () => ctx.mine.length ? ctx.mine[0] : -1;
const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
const songTitle = song => tr(TITLES[song.title]);
const button = (cls, text, f, pic) => {
  const b = el("button", cls);
  b.type = "button";
  if (pic) b.innerHTML = art(pic);
  if (text) b.append(el("span", "", text));
  b.addEventListener("click", f);
  return b;
};
// The words on a button that change as the game goes on.
const caption = (b, text) => setText(b.querySelector("span") || b.appendChild(el("span")), text);
const picture = (id, cls = "") => { const s = el("span", "cg-pic " + cls); s.innerHTML = art(id); return s; };

export const view = {
  keep: true,
  mount(stage, c) {
    ctx = c; G = null; key = ""; hopes = new Map(); cleared = pace = null;
    player.stop(); tuned = "";
    look = { sec: 0, bar: 0, part: "drums", seat: 0, song: 0, loop: false, from: null };
    root = el("div", "cg");
    stage.append(root);
    if (sizes) sizes.disconnect();
    sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => { if (G && root.isConnected) draw(); });
    if (sizes) sizes.observe(root);
    clearInterval(timer);
    timer = setInterval(beat, BEAT_MS);
  },
  render(g, c) {
    ctx = c;
    const was = G;
    G = g;
    if (!was || was.turn !== g.turn) arrive(was);
    else if (me() < 0 && g.phase === "write" && !g.jam) follow(was);
    draw();
  },
};

// A new stage, song or the end.
function arrive(was) {
  hopes.clear(); cleared = pace = null;
  if (G.phase === "listen") look.song = G.song;
  if (G.phase === "write" && !G.jam) look.sec = look.bar = 0;
  if (G.done && was) { look.song = 0; look.from = null; }
  if (G.phase !== "write") look.loop = false;
}
// Somebody watching sees the section being written.
function follow(was) {
  const { song, part } = at(), a = was.songs[song].grid[part], b = G.songs[song].grid[part];
  b.forEach((cols, sec) => cols.forEach((m, col) => { if (m !== a[sec][col]) { look.sec = sec; look.bar = Math.floor(col / BAR); } }));
}

// The song and part on screen while writing.
function at() {
  if (G.jam) return { song: 0, part: look.part };
  return jobOf(G, me() >= 0 ? me() : Math.min(look.seat, G.players.length - 1));
}
// A song with this device's own taps in it, before the host has confirmed them.
function songNow(i) {
  const song = G.songs[i], now = Date.now();
  let grid = song.grid;
  for (const [k, h] of hopes) {
    if (now > h.until || song.grid[h.part][h.sec][h.col] === h.mask) { hopes.delete(k); continue; }
    if (h.song === i) grid = { ...grid, [h.part]: grid[h.part].map((cols, s) => s === h.sec ? cols.map((m, c) => c === h.col ? h.mask : m) : cols) };
  }
  if (pace && (now > pace.until || tempoOf(song) === pace.bpm && pace.song === i)) pace = null;
  const bpm = pace && pace.song === i ? pace.bpm : song.bpm;
  return grid === song.grid && bpm === song.bpm ? song : { ...song, grid, bpm };
}

function draw() {
  const narrow = root.clientWidth > 0 && root.clientWidth < NARROW, screen = G.phase === "write" ? "write" : G.done ? "done" : "listen", a = screen === "write" ? at() : {};
  const next = [screen, G.turn, language(), narrow, a.song, a.part, screen === "write" ? "" : look.song].join("|");
  if (next !== key) {
    key = next;
    root.className = `cg cg-${screen}${narrow ? " cg-narrow" : ""}`;
    ui = { narrow };
    root.replaceChildren(...(screen === "write" ? buildWrite(a) : buildSong()));
    // the chosen one of a long row of names, in view
    const on = ui.chips && ui.chips[screen === "write" ? look.seat : look.song];
    if (on) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.offsetLeft - 24;
  }
  (screen === "write" ? touchWrite : touchSong)();
  tune();
  beat();
}

// ---- Writing ----
function buildWrite({ song: i, part }) {
  const song = G.songs[i], P = PARTS[part], top = el("div", "cg-top ui-scale");
  const name = el("div", "cg-name");
  name.append(el("b", "", G.jam ? songTitle(song) : t("{n}/{total} · {part}", { n: G.stage + 1, total: STAGES.length, part: tr(P.name) })));
  if (G.jam) name.append(stylePicker(song));
  else name.append(el("span", "", t("“{title}”, {style}", { title: songTitle(song), style: tr(STYLES[song.style].name) })));
  ui.time = el("b", "cg-time");
  top.append(...(G.jam ? [] : [picture(part, "big")]), name, tempoButtons(i), ui.time);

  const out = [top];
  if (me() < 0 && !G.jam && G.players.length > 1) out.push(chips(G.players.map(p => who(p.name)), look.seat, n => { look.seat = n; draw(); }));
  if (G.jam) {
    ui.parts = STAGES.map(p => {
      const b = button("cg-part", tr(PARTS[p].name), () => { look.part = p; cleared = null; draw(); }, p);
      b.style.setProperty("--c", PARTS[p].color);
      b.setAttribute("aria-pressed", p === part);
      return b;
    });
    const row = el("div", "cg-parts ui-scale");
    row.append(...ui.parts);
    out.push(row);
  }
  ui.cards = song.cards[part].map(id => {
    const c = el("div", "cg-card"), tick = picture("tick", "cg-tick");
    c.append(tick, el("span", "", tr(CARDS[id].text)), el("b", "", t("{n} {n|point|points}", { n: CARDS[id].points })));
    return { id, el: c };
  });
  if (ui.cards.length) { const row = el("div", "cg-cards ui-scale"); row.append(...ui.cards.map(c => c.el)); out.push(row); }

  // which section, and on a narrow screen which of its bars
  ui.tabs = [];
  const bar = el("div", "cg-tabs ui-scale");
  if (P.secs > 1) for (const [sec, s] of SECTIONS.entries()) for (let b = 0; b < (ui.narrow ? 2 : 1); b++) {
    const tab = button("cg-tab", ui.narrow ? t("{section} {n}", { section: tr(s.name), n: b + 1 }) : tr(s.name), () => { look.sec = sec; look.bar = b; cleared = null; draw(); });
    ui.tabs.push({ sec, bar: b, el: tab });
    bar.append(tab);
  }
  if (P.secs > 1) out.push(bar);
  ui.lanes = part === "plan" ? [] : BAND.filter(p => p !== part).map(p => ({ part: p, el: el("div", "cg-lane") }));
  const lanes = el("div", "cg-lanes");
  for (const l of ui.lanes) { l.pic = el("div", "cg-mini"); l.el.append(picture(l.part), l.pic); lanes.append(l.el); }
  if (ui.lanes.length) out.push(lanes);
  out.push(buildGrid(part));

  const foot = el("div", "cg-foot ui-scale");
  ui.play = button("cg-play", "", () => { look.loop = !look.loop; draw(); }, "play");
  ui.copy = P.secs > 1 ? button("ghost small", "", copyOver) : null;
  ui.clear = button("ghost small", "", clearOrBack);
  ui.done = button("cg-done", "", () => ctx.act({ t: "ready", on: !G.ready[me()], turn: G.turn }, me()));
  foot.append(ui.play, ...(me() < 0 ? [] : [...(ui.copy ? [ui.copy] : []), ui.clear, ui.done]));
  ui.wait = el("p", "cg-wait ui-scale");
  out.push(ui.wait, foot);
  return out;
}
function stylePicker(song) {
  const s = el("select", "cg-style");
  s.setAttribute("aria-label", t("Style"));
  for (const id of STYLE_IDS) { const o = el("option", "", tr(STYLES[id].name)); o.value = id; s.append(o); }
  s.value = song.style;
  s.disabled = me() < 0;
  s.addEventListener("change", () => { ctx.act({ t: "style", style: s.value, turn: G.turn }, me()); });
  return ui.style = s;
}
// Slower, the tempo itself (a press goes back to the style's own), faster.
function tempoButtons(i) {
  const row = el("div", "cg-tempo"), set = bpm => {
    bpm = inTempo(bpm);
    if (!writesIn(G, me(), i) || bpm === tempoOf(songNow(i))) return;
    pace = { song: i, bpm, until: Date.now() + HOPE_MS };
    ctx.act({ t: "tempo", song: i, bpm, turn: G.turn }, me());
    draw();
  };
  const by = (n, name, pic) => { const b = button("ghost", "", () => set(tempoOf(songNow(i)) + n), pic); b.title = name; b.setAttribute("aria-label", name); return b; };
  ui.tempo = { slower: by(-TEMPO.step, t("Slower"), "slower"), now: button("cg-bpm ghost", "", () => set(styleTempo(songNow(i)))), faster: by(TEMPO.step, t("Faster"), "faster") };
  row.setAttribute("role", "group"); row.setAttribute("aria-label", t("Tempo"));
  row.append(...Object.values(ui.tempo));
  return row;
}
function touchTempo(song, can) {
  const { slower, now, faster } = ui.tempo, bpm = tempoOf(song), own = styleTempo(song), pic = bpm === own ? "tempo" : "back";
  if (now.dataset.pic !== pic) { now.dataset.pic = pic; now.innerHTML = art(pic); }
  caption(now, String(bpm));
  const say = t("Tempo: {n} beats a minute", { n: bpm }) + (bpm === own ? "" : ". " + t("Back to the style's own, {n}", { n: own }));
  if (now.title !== say) { now.title = say; now.setAttribute("aria-label", say); }
  for (const b of Object.values(ui.tempo)) b.disabled = !can;
  // only dimmed at the ends: a button switched off would drop the keyboard's place, and the controller's
  slower.classList.toggle("end", bpm <= TEMPO.min); faster.classList.toggle("end", bpm >= TEMPO.max);
}
function chips(names, on, pick) {
  const row = el("div", "cg-chips ui-scale");
  names.forEach((n, i) => { const b = button("cg-chip", n, () => pick(i)); b.setAttribute("aria-pressed", i === on); row.append(b); });
  ui.chips = [...row.children];
  return row;
}

// What a row is called, and its picture if it has one.
const LABELS = {
  drums: (song, r) => { const id = STYLES[song.style].kit[r]; return { pic: id, text: tr(DRUMS[id]) }; },
  chords: (song, r) => ({ text: tr(noteName(STYLES[song.style].root + chordOn(song, r)[0])), small: minorChord(song, r) ? "m" : "" }),
  bass: (song, r) => ({ text: tr(BASS_ROWS[r]) }),
  melody: (song, r) => ({ text: tr(noteName(tuneNote(song, r))) }),
  plan: (song, r) => r === CHORUS ? { pic: "chorus", text: tr(SECTIONS[1].name) } : { pic: BAND[r], text: tr(PARTS[BAND[r]].name) },
};
const label = (song, part, r) => LABELS[part](song, r);

function buildGrid(part) {
  const P = PARTS[part], cols = ui.narrow && P.cols > BAR ? BAR : P.cols, grid = el("div", "cg-grid");
  grid.style.setProperty("--cols", cols); grid.style.setProperty("--rows", P.rows); grid.style.setProperty("--c", P.color);
  grid.dataset.part = part;
  ui.cols = cols; ui.cells = []; ui.names = [];
  for (let row = P.rows - 1; row >= 0; row--) {
    const n = el("div", "cg-row");
    ui.names[row] = n;
    grid.append(n);
    for (let c = 0; c < cols; c++) {
      const b = el("button", "cg-cell" + (c % BAR === 0 ? " bar" : c % 2 === 0 ? " beat" : ""));
      b.type = "button"; b.tabIndex = row === 0 && c === 0 ? 0 : -1;
      b.dataset.row = row; b.dataset.c = c;
      (ui.cells[c] ||= [])[row] = b;
      grid.append(b);
    }
  }
  let stroke = null;
  const cellAt = e => { const n = document.elementFromPoint(e.clientX, e.clientY); return n && n.closest && grid.contains(n) ? n.closest(".cg-cell") : null; };
  grid.addEventListener("pointerdown", e => {
    const n = e.target.closest(".cg-cell");
    if (!n || e.button) return;
    if (grid.hasPointerCapture) try { grid.setPointerCapture(e.pointerId); } catch { /* a pointer already gone */ }
    stroke = { id: e.pointerId, on: n.getAttribute("aria-pressed") !== "true", col: +n.dataset.c, row: +n.dataset.row };
    put(n, stroke.on);
  });
  grid.addEventListener("pointermove", e => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const n = cellAt(e);
    if (!n) return;
    // every square on the way there: a quick finger is only seen in a few places
    const { on, col, row } = stroke, toCol = +n.dataset.c, toRow = P.drag ? +n.dataset.row : row, steps = Math.max(Math.abs(toCol - col), Math.abs(toRow - row));
    for (let i = 1; i <= steps; i++) {
      const b = ui.cells[Math.round(col + (toCol - col) * i / steps)][Math.round(row + (toRow - row) * i / steps)];
      if ((b.getAttribute("aria-pressed") === "true") !== on) put(b, on);
    }
    stroke.col = toCol; stroke.row = toRow;
  });
  for (const type of ["pointerup", "pointercancel"]) grid.addEventListener(type, () => { stroke = null; });
  // the keyboard: arrows walk the squares, Enter or Space taps one (a click without a pointer)
  grid.addEventListener("click", e => { const n = e.target.closest(".cg-cell"); if (n && e.detail === 0) put(n, n.getAttribute("aria-pressed") !== "true"); });
  grid.addEventListener("keydown", e => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], n = e.target.closest(".cg-cell");
    if (!step || !n) return;
    e.preventDefault();
    const to = (ui.cells[+n.dataset.c + step[0]] || [])[+n.dataset.row + step[1]];
    if (to) { n.tabIndex = -1; to.tabIndex = 0; to.focus(); }
  });
  return ui.grid = grid;
}
const place = part => PARTS[part].secs > 1 ? { sec: look.sec, first: ui.cols < PARTS[part].cols ? look.bar * BAR : 0 } : { sec: 0, first: 0 };

function put(n, on) {
  const { song: i, part } = at(), seat = me();
  if (seat < 0 || !canWrite(G, seat, i, part)) return;
  const { sec, first } = place(part), row = +n.dataset.row, col = first + +n.dataset.c, song = songNow(i), mask = withRow(part, song.grid[part][sec][col], row, on);
  hopes.set([part, sec, col].join(), { song: i, part, sec, col, mask, until: Date.now() + HOPE_MS });
  cleared = null;
  if (on && !(look.loop && player.playing()) && !muted) player.ping(noteOf(song, part, sec, col, row));
  ctx.act({ t: "cell", song: i, part, sec, col, row, on, turn: G.turn }, seat);
  draw();
}
function fill(cols, sec) {
  const { song, part } = at();
  hopes.clear();
  ctx.act({ t: "fill", song, part, sec, from: 0, cols, turn: G.turn }, me());
}
const copyOver = () => { const { song, part } = at(); const { sec } = place(part); cleared = null; fill(songNow(song).grid[part][1 - sec].slice(), sec); };
function clearOrBack() {
  const { song, part } = at(), { sec } = place(part);
  if (cleared) { const back = cleared; cleared = null; fill(back, sec); return; }
  cleared = songNow(song).grid[part][sec].slice();
  fill(cleared.map(() => 0), sec);
  draw();
}

function touchWrite() {
  const { song: i, part } = at(), song = songNow(i), P = PARTS[part], { sec, first } = place(part), cols = song.grid[part][sec], seat = me(), can = seat >= 0 && canWrite(G, seat, i, part);
  root.classList.toggle("cg-locked", !can);
  touchTempo(song, seat >= 0 && writesIn(G, seat, i));
  for (const c of ui.cards) { const ok = kept(song, c.id); c.el.classList.toggle("ok", ok); c.el.title = ok ? t("Kept") : t("Not kept yet"); }
  for (const x of ui.tabs) x.el.setAttribute("aria-pressed", x.sec === sec && (!ui.narrow || x.bar === look.bar));
  if (ui.chips) ui.chips.forEach((b, n) => b.setAttribute("aria-pressed", n === look.seat));
  if (ui.style && ui.style.value !== song.style && document.activeElement !== ui.style) ui.style.value = song.style;
  for (let r = 0; r < P.rows; r++) {
    const l = label(song, part, r), said = l.text + (l.small || "");
    if (ui.names[r].dataset.said !== said + l.pic) {
      ui.names[r].dataset.said = said + l.pic;
      ui.names[r].replaceChildren(...(l.pic ? [picture(l.pic)] : []), el("span", "", said));
      ui.names[r].title = said;
    }
  }
  ui.cells.forEach((list, c) => {
    const col = first + c, mask = cols[col], chord = part === "melody" ? chordAt(song, sec, col) : -1;
    let held = 0;
    if (part !== "drums" && part !== "plan" && !mask) for (let k = 1; col - k >= 0; k++) if (cols[col - k]) { if (lasts(part, cols, col - k) > k) held = cols[col - k]; break; }
    list.forEach((b, r) => {
      const on = mask >> r & 1;
      if (b.getAttribute("aria-pressed") !== String(!!on)) b.setAttribute("aria-pressed", !!on);
      b.classList.toggle("held", !!(held >> r & 1));
      b.classList.toggle("fit", chord >= 0 && fits(song, r, chord));
      const name = t("{row}, step {n}", { row: ui.names[r].title, n: col + 1 });
      if (b.getAttribute("aria-label") !== name) b.setAttribute("aria-label", name);
    });
  });
  for (const l of ui.lanes) {
    const some = song.grid[l.part].flat().some(Boolean);
    l.el.hidden = !some;
    drawMini(l.pic, song, l.part, sec, first, ui.cols);
  }
  const mine = cols.some(Boolean);
  ui.play.innerHTML = art(look.loop ? "stop" : "play");
  ui.play.append(el("span", "", look.loop ? t("Stop") : part === "plan" ? t("Play the song") : t("Play")));
  if (seat >= 0) {
    if (ui.copy) { caption(ui.copy, sec ? t("Copy the verse") : t("Copy the chorus")); ui.copy.disabled = !can || !song.grid[part][1 - sec].some(Boolean); }
    caption(ui.clear, cleared ? t("Put it back") : t("Clear")); ui.clear.disabled = !can || !(mine || cleared);
    caption(ui.done, G.ready[seat] ? t("Keep writing") : t("Done"));
    ui.done.disabled = !!G.players[seat].out;
    ui.done.classList.toggle("ghost", !!G.ready[seat]);
  }
  const wait = waitingFor(G).filter(s => s !== seat);
  setText(ui.wait, seat >= 0 && G.ready[seat] && wait.length ? t("Still writing: {names}", { names: wait.map(s => who(G.players[s].name)).join(", ") }) : tr(P.hint));
}

// A part of a section as a small drawing, notes as long as they sound.
function drawMini(node, song, part, sec, first = 0, n = STEPS) {
  const cols = song.grid[part][sec], sig = [part, sec, first, n, ...cols].join();
  if (node.dataset.sig === sig) return;
  node.dataset.sig = sig;
  const { rows, color } = PARTS[part];
  let out = "";
  for (let b = 0; b < n; b += 2) out += `<rect x="${b}" y="0" width="1" height="${rows}" fill="currentColor" opacity=".05"/>`;
  cols.forEach((m, c) => {
    if (c < first || c >= first + n) return;
    const len = Math.min(lasts(part, cols, c), first + n - c);
    for (const r of rowsIn(m)) out += `<rect x="${c - first + .06}" y="${rows - 1 - r + .08}" width="${len - .12}" height=".84" fill="${color}"/>`;
  });
  node.innerHTML = `<svg viewBox="0 0 ${n} ${rows}" preserveAspectRatio="none" aria-hidden="true">${out}</svg><i class="cg-head" hidden></i>`;
}

// ---- Listening, and the songs at the end ----
function buildSong() {
  const song = G.songs[look.song], out = [], top = el("div", "cg-top ui-scale"), name = el("div", "cg-name");
  if (G.done && G.songs.length > 1) out.push(chips(G.songs.map(songTitle), look.song, i => { look.song = i; look.from = null; draw(); }));
  name.append(el("b", "", songTitle(song)), el("span", "", G.done || G.jam || G.songs.length < 2 ? tr(STYLES[song.style].name) : t("Song {n} of {total}, {style}", { n: G.song + 1, total: G.songs.length, style: tr(STYLES[song.style].name) })));
  ui.mute = G.done ? null : button("ghost small", "", () => { muted = !muted; draw(); }, "sound");
  ui.time = el("b", "cg-time");
  top.append(name, ui.time, ...(ui.mute ? [ui.mute] : []));
  out.push(top);

  // the slots, then a lane for each part
  const table = el("div", "cg-song"), slots = slotsOf(song);
  ui.slots = [];
  const lane = part => {
    const row = el("div", "cg-voice"), side = el("div", "cg-side ui-scale"), body = el("div", "cg-body"), by = song.by[part];
    row.style.setProperty("--c", PARTS[part].color);
    const words = el("div", "cg-by");
    words.append(el("b", "", tr(PARTS[part].name)), el("span", "", by.length ? by.map(s => who(G.players[s].name)).join(", ") : ""));
    side.append(picture(part), words);
    const marks = el("div", "cg-marks ui-scale");
    for (const id of song.cards[part]) {
      const ok = kept(song, id), m = picture("tick", "cg-tick" + (ok ? " ok" : ""));
      m.title = tr(CARDS[id].text);
      m.setAttribute("role", "img"); m.setAttribute("aria-label", ok ? t("Kept: {card}", { card: tr(CARDS[id].text) }) : t("Not kept: {card}", { card: tr(CARDS[id].text) }));
      marks.append(m);
    }
    const claps = el("span", "cg-claps"), points = el("b", "cg-points");
    let clap = null;
    if (!G.jam) {
      marks.append(claps, points);
      if (!G.done && me() >= 0 && clappable(G, me(), song).includes(part)) {
        clap = button("cg-clap", "", () => ctx.act({ t: "clap", part, turn: G.turn }, me()), "clap");
        clap.setAttribute("aria-label", t("Clap for: {part}", { part: tr(PARTS[part].name) }));
        clap.title = t("Clap##applaud");
      }
    }
    // the room of a clap button in every lane, so the lanes line up
    row.append(side, body, marks, ...(clap ? [clap] : G.done || G.jam ? [] : [el("span", "cg-noclap")]));
    table.append(row);
    return { part, row, body, claps, points, clap };
  };
  ui.voices = STAGES.slice().reverse().map(lane);
  const plan = ui.voices.find(v => v.part === "plan"), strip = el("div", "cg-slots");
  slots.forEach(({ sec, parts }) => {
    const s = el("div", "cg-slot" + (sec ? " chorus" : ""));
    s.title = tr(SECTIONS[sec].name);
    for (const p of BAND.slice().reverse()) { const i = el("i"); if (parts.has(p)) i.style.background = PARTS[p].color; s.append(i); }
    s.prepend(el("span", "", tr(SECTIONS[sec].name)));
    ui.slots.push(s); strip.append(s);
  });
  plan.body.append(strip);
  for (const v of ui.voices) if (v.part !== "plan") { v.mini = el("div", "cg-mini"); v.body.append(v.mini); }
  out.push(table);

  const foot = el("div", "cg-foot ui-scale");
  if (G.done) {
    ui.play = button("cg-play", "", () => { look.from = look.from === null ? performance.now() + 150 : null; draw(); }, "play");
    ui.file = el("div", "cg-file");
    const make = button("ghost", t("Sound file"), async () => {
      make.disabled = true;
      caption(make, t("Making the file…"));
      const box = ui.file;
      try { box.replaceChildren(offerFile(readyFile(await songFile(song), songTitle(song), "wav", "audio/wav"), undefined, { first: "save" })); }
      catch { make.disabled = false; caption(make, t("That didn't work. Try again.")); }
    });
    ui.file.append(make);
    foot.append(ui.play, ui.file);
    if (!slots.length) ui.play.disabled = make.disabled = true;
  } else {
    ui.wait = el("p", "cg-wait");
    foot.append(ui.wait);
    if (me() >= 0) foot.append(ui.next = button("ghost", "", () => ctx.act({ t: "ready", on: true, turn: G.turn }, me())));
  }
  out.push(foot);
  return out;
}
function touchSong() {
  const song = G.songs[look.song], seat = me(), over = G.done || G.phase !== "listen";
  for (const v of ui.voices) {
    if (G.jam) continue;
    const n = clapsFor(song, v.part), sig = String(n);
    if (v.claps.dataset.n !== sig) { v.claps.dataset.n = sig; v.claps.innerHTML = n ? art("clap") : ""; if (n) v.claps.append(el("span", "", String(n))); v.claps.title = t("{n} {n|clap|claps}", { n }); }
    setText(v.points, over ? `+${pointsFor(song, v.part)}` : "");
    if (v.clap) v.clap.setAttribute("aria-pressed", song.claps[seat] === v.part);
  }
  if (ui.mute) {
    const pic = muted ? "mute" : "sound", say = muted ? t("Sound on") : t("Sound off");
    if (ui.mute.dataset.pic !== pic) { ui.mute.dataset.pic = pic; ui.mute.innerHTML = art(pic); }
    ui.mute.title = say; ui.mute.setAttribute("aria-label", say);
  }
  if (G.done) { ui.play.innerHTML = art(look.from === null ? "play" : "stop"); ui.play.append(el("span", "", look.from === null ? t("Play the song") : t("Stop"))); }
  else {
    const can = seat >= 0 && clappable(G, seat).length > 0;
    setText(ui.wait, can ? song.claps[seat] ? t("You can still change your mind.") : t("Clap for the part you like best.") : "");
    if (ui.next) { ui.next.disabled = !!G.ready[seat] || !!G.players[seat].out; caption(ui.next, G.ready[seat] ? t("Waiting for the others…") : t("Move on")); }
  }
}

// ---- Time ----
// Seconds into the song being played from start to end, or null.
const songClock = () => G.phase === "listen" ? (ctx.now() - G.at) / 1000 : G.done && look.from !== null ? (performance.now() - look.from) / 1000 : null;

// What this device should be playing now; a change of it stops the one and starts the other.
function tune() {
  const loop = G.phase === "write" && look.loop, whole = songClock() !== null && !(muted && !G.done);
  const want = ctx.quiet ? "" : loop ? `loop ${G.turn} ${at().song} ${at().part === "plan"}` : whole ? `song ${G.turn} ${look.song} ${look.from}` : "";
  if (want === tuned) return;
  tuned = want;
  if (!want) { player.stop(); return; }
  if (loop) player.start(() => { const { song: i, part } = at(), song = songNow(i); return { song, slots: part === "plan" ? slotsOf(song) : [{ sec: look.sec, parts: BANDSET }] }; });
  else { const i = look.song; player.start(() => ({ song: G.songs[i], slots: slotsOf(G.songs[i]) }), songClock); }
}

function beat() {
  if (!root || !root.isConnected) { clearInterval(timer); player.stop(); tuned = ""; return; }
  if (!G || !ui) return;
  if (G.phase === "write") beatWrite(); else beatSong();
}
function beatWrite() {
  const left = Math.max(0, Math.ceil((G.ends - ctx.now()) / 1000));
  setText(ui.time, G.ends ? String(left) : "");
  ui.time.classList.toggle("low", !!G.ends && left <= 10);
  const h = look.loop ? player.heard() : null, { part } = at(), { sec, first } = place(part), plan = part === "plan";
  const col = !h ? -1 : plan ? h.slot : h.sec === sec ? h.col - first : -1;
  if (ui.col === col) return;
  for (const c of [ui.col, col]) for (const b of ui.cells[c] || []) b.classList.toggle("now", c === col);
  ui.col = col;
  for (const l of ui.lanes) heads(l.pic, col >= 0 && col < ui.cols ? (col + .5) / ui.cols : null);
}
function heads(node, x) {
  const i = node.querySelector(".cg-head");
  if (!i) return;
  i.hidden = x === null;
  if (x !== null) i.style.left = `${x * 100}%`;
}
function beatSong() {
  const song = G.songs[look.song], sec = songClock(), len = songLen(song), slots = slotsOf(song);
  if (G.done && sec !== null && sec > len + 1.5) { look.from = null; draw(); return; }
  if (!G.done) {
    const left = sec < 0 ? -sec : sec < len ? len - sec : Math.max(0, (G.ends - ctx.now()) / 1000);
    setText(ui.time, String(Math.ceil(left)));
    ui.time.classList.toggle("low", sec > songEnds(G) / 1000 - G.at / 1000);
  }
  const on = sec !== null && sec >= 0 && sec < len, step = on ? sec / stepLen(song) : 0, slot = on ? Math.floor(step / STEPS) : -1, now = slots[slot] || slots[0];
  ui.slots.forEach((s, i) => s.classList.toggle("now", i === slot));
  for (const v of ui.voices) {
    if (!v.mini || !now) continue;
    drawMini(v.mini, song, v.part, now.sec);
    v.row.classList.toggle("rest", on && !now.parts.has(v.part));
    heads(v.mini, on ? step % STEPS / STEPS : null);
  }
}
