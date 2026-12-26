// Looks for QR codes with the camera. The pictures never leave the device: they go from the camera to the
// `video` element and to a reader on this page, and are gone with the next one.
//
// The browser's own reader (BarcodeDetector) is used where there is one, which is mostly Chrome on Android;
// iPhones and Firefox get ours (decode.js).
import { readImage } from "./decode.js";
import { msg } from "../i18n.js";

const EVERY = 90;     // ms between looks, which leaves a slow phone time for the picture
const LOOK = 640;     // pixels a side that our own reader looks at

// Why there's no camera, by the name of the browser's error.
const REFUSED = msg("The camera isn't allowed here. Allow it in the browser's settings for this page, or type the code instead.");
const NONE = msg("There's no camera to use on this device. Type the code instead.");
const PROBLEMS = {
  NotAllowedError: REFUSED, SecurityError: REFUSED,
  NotFoundError: NONE, OverconstrainedError: NONE,
  NotReadableError: msg("Another app is using the camera. Close it and try again, or type the code instead."),
};
const INSECURE = msg("Browsers only lend the camera to pages opened over https. Type the code instead.");
const OTHER = msg("The camera didn't start. Type the code instead.");
export const problemOf = e => PROBLEMS[e && e.name] || OTHER;

// Opens the camera into `video` and hands `found` the text of each code it sees, until `found` returns true or
// the returned function is called; both turn the camera off at once. `on.ready` is called when the camera is
// open, `on.problem` with a line to show when it can't be.
export function watchCodes(video, found, on = {}) {
  let stream = null, timer = null, over = false;
  const stop = () => {
    over = true;
    clearTimeout(timer);
    if (stream) for (const track of stream.getTracks()) track.stop();
    stream = null;
    video.srcObject = null;
  };
  (async () => {
    const media = navigator.mediaDevices;
    if (!media || !media.getUserMedia) throw { line: globalThis.isSecureContext === false ? INSECURE : NONE };
    stream = await media.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (over) { stop(); return; }   // closed while the browser was asking
    video.srcObject = stream;
    video.play().catch(() => {});
    if (on.ready) on.ready();
    const read = await reader();
    const look = async () => {
      if (over) return;
      const texts = video.readyState >= 2 ? await read(video) : [];
      if (over) return;
      if (texts.some(text => found(text) === true)) stop();
      else timer = setTimeout(look, EVERY);
    };
    await look();
  })().catch(e => { if (over) return; stop(); if (on.problem) on.problem(e && e.line || problemOf(e)); });
  return stop;
}

// The browser's reader if it has one that works, else ours: video -> the texts it sees.
async function reader() {
  const own = ownReader();
  const Detector = globalThis.BarcodeDetector;
  if (!Detector) return own;
  try {
    // Some Androids without Google's services never answer.
    const formats = await Promise.race([Detector.getSupportedFormats(), new Promise(done => setTimeout(done, 1000, []))]);
    if (!formats.includes("qr_code")) return own;
    const detector = new Detector({ formats: ["qr_code"] });
    let broken = false;
    return async video => {
      if (!broken) try { return (await detector.detect(video)).map(c => c.rawValue); } catch { broken = true; }
      return own(video);
    };
  } catch { return own; }
}
function ownReader() {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true });
  return async video => {
    // The middle square, which is what the scanner shows.
    const side = Math.min(video.videoWidth, video.videoHeight), size = Math.min(side, LOOK);
    if (!size) return [];
    canvas.width = canvas.height = size;
    g.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, size, size);
    const text = readImage(g.getImageData(0, 0, size, size));
    return text === null ? [] : [text];
  };
}
