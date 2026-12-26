// A film of the player, from the big screen's own camera, to lay beside what their phone recorded. Only when
// asked for on this screen, without sound, with a sign while it runs. Done, it joins the recordings (files.js).
//
// Under each picture is a strip with the letters of the phone that plays (`id` in its file) and the time by
// the host's clock, in ms. The phone's file has both clocks (`clock: { page, host }`), so a reading's moment on
// the film is where the strip says t - clock.page + clock.host.
import { addFile } from "./files.js";
import { saves } from "../../save.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("tabletennis");
const WIDE = 640, STRIP = 32, FPS = 30, BITS = 800000;
export const MOST = 60e6;        // bytes, one file: WhatsApp takes videos up to 64 MB. A longer film goes on in another
export const FILES = 4;          // so many, some forty minutes: a film nobody stops
const LEFT_MS = 10000;           // how long it goes on without a table on the screen

// What browsers can film as, best first: mp4 opens everywhere.
const KINDS = [
  ["mp4", "video/mp4;codecs=avc1.42E01F"], ["mp4", "video/mp4;codecs=avc1.4D401F"], ["mp4", "video/mp4;codecs=avc3.42E01F"], ["mp4", "video/mp4"],
  ["webm", "video/webm;codecs=vp8"], ["webm", "video/webm"],
];
export const kindFor = can => KINDS.find(([, type]) => can(type)) || null;

const REFUSED = msg("The camera isn't allowed here. Allow it in the browser's settings and try again.");
const NONE = msg("This screen has no camera to film with.");
const PROBLEMS = {
  NotAllowedError: REFUSED, SecurityError: REFUSED, NotFoundError: NONE, OverconstrainedError: NONE,
  NotReadableError: msg("Another app is using the camera. Close it and try again."),
};
const FULL = msg("The film stopped by itself: it had become as long as it can be. All of it is kept.");
const OTHER = msg("The camera didn't start.");

// The size of the film for a camera's picture: even numbers, which the encoders need.
export function sizeOf(w, h) {
  const k = Math.min(1, WIDE / Math.max(w, h)), even = v => Math.max(2, Math.round(v * k / 2) * 2);
  return { w: even(w), h: even(h) };
}
// When the picture was taken, by the host's clock: some browsers say how long ago that was.
export const takenAt = (host, page, info) => {
  const ago = info && Number.isFinite(info.captureTime) ? page - info.captureTime : 0;
  return Math.round(host - (ago > 0 && ago < 1000 ? ago : 0));
};

// One film at a time, kept here so that it outlives the table it was begun on.
const OFF = { stage: "off", stop: null, canvas: null, since: 0, problem: "" };
let film = { ...OFF }, ids = ["", ""], clock = Date.now, left = 0, changed = () => {};
const set = more => { film = { ...film, ...more }; changed(); };
const phones = () => ids.filter(Boolean);

async function begin() {
  const video = el("video"), canvas = el("canvas");
  let stream = null;
  set({ stage: "asking", problem: "" });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: FPS, max: FPS } } });
    if (film.stage !== "asking") { for (const k of stream.getTracks()) k.stop(); return; }
    video.muted = video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    if (film.stage !== "asking") { for (const k of stream.getTracks()) k.stop(); return; }
    roll(video, canvas, stream);
  } catch (e) {
    if (stream) for (const k of stream.getTracks()) k.stop();
    set({ stage: "ask", problem: PROBLEMS[e && e.name] || OTHER });
  }
}

function roll(video, canvas, stream) {
  const { w, h } = sizeOf(video.videoWidth, video.videoHeight), pen = canvas.getContext("2d");
  canvas.width = w; canvas.height = h + STRIP;
  let over = false, rec = null, going = 0, full = false;
  const files = [], frames = video.requestVideoFrameCallback ? f => video.requestVideoFrameCallback(f) : f => requestAnimationFrame(f);
  const paint = (_, info) => {
    if (over) return;
    pen.drawImage(video, 0, 0, w, h);
    pen.fillStyle = "#000"; pen.fillRect(0, h, w, STRIP);
    pen.fillStyle = "#fff"; pen.font = "bold 22px monospace"; pen.textBaseline = "middle";
    pen.fillText(phones().join(" "), 8, h + STRIP / 2);
    pen.textAlign = "right"; pen.fillText(String(takenAt(clock(), performance.now(), info)), w - 8, h + STRIP / 2); pen.textAlign = "left";
    frames(paint);
  };
  paint();
  const [kind, type] = kindFor(k => MediaRecorder.isTypeSupported(k));
  const picture = canvas.captureStream(FPS);
  const end = () => {
    if (over) return;
    over = true;
    for (const k of stream.getTracks()) k.stop();
    if (rec.state !== "inactive") rec.stop();
  };
  // One file of the film. The next begins before this one stops, so that nothing is missed in between.
  function file() {
    const mine = rec = new MediaRecorder(picture, { mimeType: type, videoBitsPerSecond: BITS }), at = files.push(null) - 1, parts = [];
    let bytes = 0, next = false;
    going++;
    mine.ondataavailable = e => {
      if (e.data.size) parts.push(e.data);
      if ((bytes += e.data.size) < MOST || next || over) return;
      next = true;
      if (files.length < FILES) { file(); mine.stop(); } else { full = true; end(); }
    };
    mine.onerror = end;
    mine.onstop = () => {
      if (!next) end();
      if (bytes) files[at] = new Blob(parts, { type: type.split(";")[0] });
      if (--going) return;
      // Handed over together: packing one in the middle of a match would be felt.
      const all = files.filter(Boolean);
      for (const f of all) addFile(f, "table-tennis-film", phones(), kind);
      set(all.length && !full ? { ...OFF } : { ...OFF, stage: "ask", problem: full ? FULL : OTHER });
    };
    mine.start(1000);
  }
  // The camera unplugged, or taken away in the browser's own controls.
  stream.getVideoTracks()[0].addEventListener("ended", end);
  file();
  set({ stage: "on", stop: end, canvas, since: performance.now() });
}

const canFilm = () => saves("mp4") && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== "undefined"
  && !!HTMLCanvasElement.prototype.captureStream && !!kindFor(k => MediaRecorder.isTypeSupported(k));

// What the corner shows at each stage: its lines, and its buttons as [text, what it does, main].
const STAGES = {
  off: () => ({ buttons: [[t("Film the player"), () => set({ stage: "ask" })]] }),
  ask: () => ({
    lines: [film.problem && tr(film.problem), t("This screen's camera films you while you play, to go with what your phone records. Stand where it sees you and the phone. No sound. The film stays on this device until you share it.")],
    buttons: [[t("Start filming"), begin, true], [t("Not now"), () => set({ ...OFF })]],
  }),
  asking: () => ({ lines: [t("Starting the camera…")], buttons: [[t("Not now"), () => set({ ...OFF })]] }),
  on: () => ({ live: true, buttons: [[t("Stop filming"), () => film.stop(), true]] }),
};

// Its part of the corner of a table's screen. now(): the host's clock. told(): `busy` may have changed.
// ended(since): what it was begun for is over, so it can stop by itself.
export function makeFilm(corner, now, told, ended = () => false) {
  const root = el("div", "tt-film");
  let time = null, ticking = 0;
  clearTimeout(left);
  clock = now;
  if (film.stage === "off") ids = ["", ""];
  const tick = () => { if (time) { const s = Math.floor((performance.now() - film.since) / 1000); time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; } };
  function draw() {
    const { lines = [], buttons, live } = STAGES[film.stage]();
    root.dataset.stage = film.stage;
    time = null;
    const row = el("div", "tt-row"), sign = live && el("div", "tt-live");
    if (sign) { time = el("span"); sign.append(el("i"), el("span", "", t("Filming")), time); tick(); }
    row.append(...buttons.map(([text, act, main]) => { const b = el("button", main ? "small" : "ghost small", text); b.addEventListener("click", act); return b; }));
    root.replaceChildren(...[sign, film.canvas, ...lines.filter(Boolean).map(x => el("p", "", x)), row].filter(Boolean));
  }
  if (canFilm()) { changed = () => { draw(); told(); }; draw(); corner.append(root); ticking = setInterval(() => { tick(); if (film.stage === "on" && ended(film.since)) film.stop(); }, 500); }
  return {
    heard(seat, id) { ids[seat] = id; },
    busy: () => film.stage === "on" || film.stage === "asking",
    // Another table may take over at once. If none does, nobody can see that it films.
    leave() {
      clearInterval(ticking); changed = () => {};
      if (film.stage === "asking" || film.stage === "ask") film = { ...OFF };
      left = setTimeout(() => { if (film.stop) film.stop(); }, LEFT_MS);
    },
  };
}
