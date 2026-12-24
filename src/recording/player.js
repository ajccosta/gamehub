// Watching a recorded game (the overlay #player-view), and making it into a video or a file. The game itself plays
// in a page of its own (replay.html, stage.js); here are only the buttons around it.
import { gameById } from "../games/index.js";
import { $, el } from "../utils.js";
import { t, num, locale, language } from "../i18n.js";
import { saveFile, saves } from "../save.js";
import { shelf } from "./recorder.js";
import { pack, playable, KIND } from "./file.js";
import { film, shape, canFilm } from "./video.js";

const SPEEDS = [0.5, 1, 2, 4], VIDEO_SPEEDS = [1, 2, 4], SKIP = 5000;
const svg = body => `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">${body}</svg>`;
const ICONS = { play: svg('<path d="M7 4l13 8-13 8z"/>'), pause: svg('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>') };
let open = null;   // {card, game, parts, frame, stage, playing, speed, making, video, videoSpeed}

export const watching = () => !!open;
export const clockText = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export const sizeText = bytes => bytes < 1e6 ? t("{n} kB", { n: num(Math.max(1, Math.round(bytes / 1000))) }) : t("{n} MB", { n: num(Math.round(bytes / 1e5) / 10, 1) });
export const dayText = at => new Date(at).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });

// `rec`: {card} of one on this device, or {card, parts} out of a file. `save`: go straight to saving it.
export async function openPlayer(rec, { save = false } = {}) {
  closePlayer();
  const { card } = rec, game = card && gameById(card.gameId);
  const mine = open = { card, game, speed: 1, videoSpeed: 1, playing: false };
  $("player-title").textContent = game ? game.name : t("Recorded game");
  $("player-when").textContent = card && card.at ? dayText(card.at) : "";
  $("player-view").hidden = false;
  $("player-view").focus();
  ready(false);
  try {
    if (!card) return say(t("This game couldn't be kept on this device."));
    if (!playable(card)) return say(t("This recording was made by another version of the hub, so it can't be played here."));
    say(t("Opening…"));
    mine.parts = rec.parts || await shelf.parts(card);
    if (open !== mine) return;
    mine.stage = await perform(mine, $("player-stage"));
    if (open !== mine) return;
    mine.stage.onmove = (pos, playing) => { mine.playing = playing; draw(); };
    mine.stage.onfail = fail;
    say("");
    ready(true);
    if (save) showSave(true); else play();
  } catch (e) { if (open === mine) fail(e); }
}
function fail(e) {
  console.warn("recording:", e);
  if (!open) return;
  open.playing = false;
  ready(false);
  showSave(false);
  say(t("This recording can't be played: the game may have changed since."));
}

// The recording set up in a page of its own inside `box`: its window.stage, at the beginning.
async function perform(rec, box, size) {
  const frame = rec.frame = el("iframe");
  frame.tabIndex = -1;
  frame.title = t("Recorded game");
  if (size) Object.assign(frame, { width: size.w, height: size.h });
  await new Promise((done, failed) => {
    const timer = setTimeout(() => end(new Error("the replay page didn't open")), 30000);
    const heard = e => { if (e.source === frame.contentWindow && e.data === "stage") end(); };
    const end = e => { clearTimeout(timer); removeEventListener("message", heard); e ? failed(e) : done(); };
    addEventListener("message", heard);
    frame.src = "replay.html";
    box.replaceChildren(frame);
  });
  const root = document.documentElement, stage = frame.contentWindow.stage;
  await stage.load({ gameId: rec.card.gameId, parts: rec.parts, look: { language: language(), theme: root.dataset.theme, ui: size ? "" : root.style.getPropertyValue("--ui") } });
  return stage;
}

export function closePlayer() {
  if (!open) return;
  if (open.making) open.making.abort();
  if (open.stage) open.stage.pause();
  open = null;
  $("player-stage").replaceChildren();
  showSave(false);
  $("player-view").hidden = true;
}

const say = text => { $("player-note").textContent = text; $("player-note").hidden = !text; };
function ready(on) {
  for (const b of $("player-bar").querySelectorAll("button, input")) b.disabled = !on;
  draw();
}
function draw() {
  const { stage, playing, speed } = open, pos = stage ? stage.pos : 0, play = $("player-play");
  if (play.dataset.on !== String(playing)) {
    play.dataset.on = playing;
    play.innerHTML = playing ? ICONS.pause : ICONS.play;
    play.setAttribute("aria-label", playing ? t("Pause") : t("Play"));
  }
  if (stage) $("player-seek").max = stage.length;   // it may grow while the last move plays out
  $("player-seek").value = pos;
  $("player-seek").setAttribute("aria-valuetext", clockText(pos));
  $("player-time").textContent = stage ? `${clockText(pos)} / ${clockText(stage.length)}` : "";
  $("player-speed").textContent = num(speed) + "×";
}

function play() {
  const { stage } = open;
  if (stage.pos >= stage.length) stage.seek(0).catch(fail);
  stage.play(open.speed);
  open.playing = true;
  draw();
}
function pause() { open.stage.pause(); open.playing = false; draw(); }
const toggle = () => { if (open && open.stage && !$("player-play").disabled) open.playing ? pause() : play(); };
const skip = ms => open.stage.seek(Math.max(0, Math.min(open.stage.length, open.stage.pos + ms))).catch(fail);

/* ---------- saving ---------- */

// What the panel offers: a video where the browser can make one and the device can take it, a file
// where it can't, or for playing it on in the hub.
async function showSave(on) {
  const box = $("player-save");
  box.hidden = !on;
  $("player-save-open").setAttribute("aria-expanded", on);
  if (!on) return box.replaceChildren();
  pause();
  const rec = open, films = saves("mp4") && await canFilm();
  if (open === rec && !box.hidden && !rec.making) offer(films);
}
function offer(films) {
  const rec = open, box = $("player-save"), out = [];
  if (films) {
    const speeds = el("div", "seg"), length = el("p", "note"), make = el("button", null, t("Make the video"));
    const pick = v => {
      rec.videoSpeed = v;
      [...speeds.children].forEach((b, i) => { const mine = VIDEO_SPEEDS[i] === v; b.classList.toggle("on", mine); b.setAttribute("aria-pressed", mine); });
      length.textContent = t("The video will last {time}, without sound. It's made here on your device and sent nowhere.", { time: clockText(rec.stage.length / v) });
    };
    speeds.setAttribute("role", "group");
    speeds.setAttribute("aria-label", t("Speed"));
    speeds.append(...VIDEO_SPEEDS.map(v => button(num(v) + "×", () => pick(v))));
    pick(rec.videoSpeed);
    make.type = "button";
    make.addEventListener("click", makeVideo);
    out.push(speeds, length, make);
  } else out.push(el("p", "note", saves("mp4") ? t("This browser can't make videos.") : t("The Android app can't save videos yet, but you can watch the game here.")));
  if (rec.card.over && saves(KIND)) {
    out.push(button(t("Save a file instead"), async e => { const { parts, card } = rec; await keep(await pack(card, parts), KIND, e.target); }),
      el("p", "note", t("A small file that opens in the hub, under Recorded games. It holds the whole game, everybody's cards included.")));
  }
  box.replaceChildren(...out);
}
function button(text, f) {
  const b = el("button", "ghost small", text);
  b.type = "button";
  b.addEventListener("click", f);
  return b;
}

async function makeVideo() {
  const rec = open, box = $("player-save"), stop = rec.making = new AbortController();
  const bar = el("progress"), at = el("p", "note"), backstage = el("div", "player-backstage"), size = shape(innerWidth, innerHeight);
  bar.setAttribute("aria-label", t("Making the video"));
  const progress = p => { bar.value = p; at.textContent = t("Making the video: {n}%. Keep this page open.", { n: Math.floor(p * 100) }); };
  progress(0);
  box.replaceChildren(bar, at, button(t("Cancel"), () => stop.abort()));
  box.append(backstage);
  let lock = null, blob = null, error = null;
  try {
    lock = await navigator.wakeLock?.request("screen").catch(() => null);
    const job = { card: rec.card, parts: rec.parts };
    await perform(job, backstage, size);
    blob = await film(job.frame, { shape: size, speed: rec.videoSpeed, signal: stop.signal, onprogress: progress });
  } catch (e) { error = e; console.warn("video:", e); }
  lock?.release().catch(() => {});
  backstage.remove();
  rec.making = null;
  if (open !== rec || box.hidden) return;
  if (!blob) {
    offer(true);
    if (error) box.prepend(el("p", "note", t("The video couldn't be made.")));
    return;
  }
  // A button of its own: a phone only opens its share sheet right after a tap.
  const save = el("button", null, t("Save the video"));
  save.type = "button";
  save.addEventListener("click", () => keep(blob, "mp4", save));
  box.replaceChildren(el("p", "note", t("The video is ready: {size}.", { size: sizeText(blob.size) })), save, button(t("Make another"), () => offer(true)));
  save.focus();
}

async function keep(blob, kind, btn) {
  const { card, game } = open, day = new Date(card.at || Date.now()), pad = n => String(n).padStart(2, "0");
  const title = `${game.name} ${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())} ${pad(day.getHours())}${pad(day.getMinutes())}`;
  const done = await saveFile(blob, title, kind, blob.type);
  if (done !== null) btn.textContent = done ? t("Saved") : t("Couldn't save it");
}

/* ---------- its buttons ---------- */

$("player-close").addEventListener("click", closePlayer);
$("player-play").addEventListener("click", toggle);
$("player-stage").addEventListener("click", toggle);
$("player-seek").addEventListener("input", e => open.stage.seek(Number(e.target.value)).catch(fail));
$("player-speed").addEventListener("click", () => {
  open.speed = SPEEDS[(SPEEDS.indexOf(open.speed) + 1) % SPEEDS.length];
  if (open.playing) open.stage.play(open.speed);
  draw();
});
$("player-save-open").addEventListener("click", () => showSave($("player-save").hidden));
const KEYS = { " ": toggle, k: toggle, ArrowLeft: () => skip(-SKIP), ArrowRight: () => skip(SKIP), Escape: closePlayer };
// Before anything behind it hears the key: a game may still be on the screen underneath.
addEventListener("keydown", e => {
  if (!open || e.ctrlKey || e.metaKey || e.altKey) return;
  e.stopImmediatePropagation();
  if (e.key !== "Escape" && (/^(BUTTON|INPUT)$/.test(e.target.tagName) || !open.stage || $("player-play").disabled)) return;
  if (KEYS[e.key]) { e.preventDefault(); KEYS[e.key](); }
}, true);
