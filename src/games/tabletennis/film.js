// A film of the player, from the big screen's own camera, to lay beside what their phone recorded. Only when
// asked for on this screen, without sound, with a sign while it runs; it stays here until it is shared.
//
// Under each picture is a strip with the letters of the phone that plays (`id` in its file) and the time by
// the host's clock, in ms. The phone's file has both clocks (`clock: { page, host }`), so a reading's moment on
// the film is where the strip says t - clock.page + clock.host.
import { named } from "./recorder.js";
import { offerFile, readyFile, saves } from "../../save.js";
import { el } from "../../utils.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("tabletennis");
const WIDE = 640, STRIP = 32, FPS = 30, BITS = 800000;
export const MOST = 60e6;        // bytes: WhatsApp takes videos up to 64 MB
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
const OFF = { stage: "off", stop: null, file: null, canvas: null, since: 0, problem: "", sure: false, safe: false };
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
  let over = false, bytes = 0;
  const parts = [], frames = video.requestVideoFrameCallback ? f => video.requestVideoFrameCallback(f) : f => requestAnimationFrame(f);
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
  const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: BITS });
  const end = () => {
    if (over) return;
    over = true;
    for (const k of stream.getTracks()) k.stop();
    if (rec.state !== "inactive") rec.stop();
  };
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); if ((bytes += e.data.size) > MOST) end(); };
  rec.onerror = end;
  rec.onstop = () => {
    end();
    if (bytes) set({ stage: "done", stop: null, canvas: null, file: readyFile(new Blob(parts), named("table-tennis-film", phones()), kind, type.split(";")[0]) });
    else set({ ...OFF, stage: "ask", problem: OTHER });
  };
  // The camera unplugged, or taken away in the browser's own controls.
  stream.getVideoTracks()[0].addEventListener("ended", end);
  rec.start(1000);
  set({ stage: "on", stop: end, canvas, since: performance.now() });
}

const canFilm = () => saves("mp4") && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== "undefined"
  && !!HTMLCanvasElement.prototype.captureStream && !!kindFor(k => MediaRecorder.isTypeSupported(k));

// What the corner shows at each stage: its lines, and its buttons as [text, what it does, main].
const throwAway = () => film.sure || film.safe ? set({ ...OFF }) : set({ sure: true });
const STAGES = {
  off: () => ({ buttons: [[t("Film the player"), () => set({ stage: "ask" })]] }),
  ask: () => ({
    lines: [film.problem && tr(film.problem), t("This screen's camera films you while you play, to go with what your phone records. Stand where it sees you and the phone. No sound. The film stays on this device until you share it.")],
    buttons: [[t("Start filming"), begin, true], [t("Not now"), () => set({ ...OFF })]],
  }),
  asking: () => ({ lines: [t("Starting the camera…")], buttons: [[t("Not now"), () => set({ ...OFF })]] }),
  on: () => ({ live: true, buttons: [[t("Stop filming"), () => film.stop(), true]] }),
  done: () => ({
    lines: [t("The film is ready: {mb} MB.", { mb: (film.file.size / 1e6).toFixed(1) }),
      phones().length ? t("Share the phone's recording too, from the phone. Files that go together have the same letters in their names: {id}.", { id: phones().join(", ") }) : t("Share the phone's recording too, from the phone.")],
    file: film.file,
    buttons: [[film.safe ? t("Back to the game") : film.sure ? t("Tap again to throw it away") : t("Throw it away"), throwAway]],
  }),
};

// The corner of a table's screen. now(): the host's clock. told(): `busy` may have changed.
export function makeFilm(table, now, told) {
  const root = el("div", "tt-film");
  let time = null, offer = null, ticking = 0;
  clearTimeout(left);
  clock = now;
  if (film.stage === "off") ids = ["", ""];
  const tick = () => { if (time) { const s = Math.floor((performance.now() - film.since) / 1000); time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; } };
  function draw() {
    const { lines = [], buttons, live, file } = STAGES[film.stage]();
    root.dataset.stage = film.stage;
    time = null;
    // Made once for each film, so that what came of a tap stays to be read.
    if (!file) offer = null;
    else if (!offer) offer = offerFile(file, what => { if (what !== "closed" && what !== "failed") set({ safe: true }); });
    const row = el("div", "tt-row"), sign = live && el("div", "tt-live");
    if (sign) { time = el("span"); sign.append(el("i"), el("span", "", t("Filming")), time); tick(); }
    row.append(...buttons.map(([text, act, main]) => { const b = el("button", main ? "small" : "ghost small", text); b.addEventListener("click", act); return b; }));
    root.replaceChildren(...[sign, film.canvas, ...lines.filter(Boolean).map(x => el("p", "", x)), offer, row].filter(Boolean));
  }
  if (canFilm()) { changed = () => { draw(); told(); }; draw(); table.append(root); ticking = setInterval(tick, 500); }
  return {
    heard(seat, id) { ids[seat] = id; },
    busy: () => film.stage === "on" || film.stage === "asking" || film.stage === "done" && !film.safe,
    // Another table may take over at once. If none does, nobody can see that it films.
    leave() {
      clearInterval(ticking); changed = () => {};
      if (film.stage === "asking" || film.stage === "ask") film = { ...OFF };
      left = setTimeout(() => { if (film.stop) film.stop(); }, LEFT_MS);
    },
  };
}
