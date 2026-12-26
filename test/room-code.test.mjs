// What a scanned code is allowed to mean (src/room-code.js), and the camera that reads it (src/qr/camera.js).
import test from "node:test";
import assert from "node:assert/strict";
import { encode } from "../src/qr/encode.js";

const HERE = "http://localhost:8765/";
globalThis.location ??= { href: HERE, hash: "", search: "" };
const { readRoom, inviteLink } = await import("../src/room-code.js");
const { watchCodes } = await import("../src/qr/camera.js");
const { tr } = await import("../src/i18n.js");

test("a room's code is read from a bare code, this page's links, the site's and the app's", () => {
  for (const text of ["K7PQ2", "k7pq2", " K7PQ2\n", inviteLink("K7PQ2", HERE), HERE + "index.html#k7pq2", HERE + "?net=pipe#K7PQ2",
    "https://ajccosta.github.io/gamehub/#K7PQ2", "HTTPS://AJCCOSTA.GITHUB.IO/gamehub/#K7PQ2",
    "gamehub://open?go=" + encodeURIComponent("K7PQ2")])
    assert.deepEqual(readRoom(text, HERE), { code: "K7PQ2", ticket: null }, text);
});
test("anything else in a QR code is refused", () => {
  for (const text of ["", null, undefined, "K7PQ", "K7PQ23", "K7 Q2", "https://example.com/#K7PQ2", "https://ajccosta.github.io.example.com/gamehub/#K7PQ2",
    "https://ajccosta.github.io/other/#K7PQ2", "http://ajccosta.github.io/gamehub/#K7PQ2", "https://ajccosta.github.io@example.com/gamehub/#K7PQ2",
    "javascript:alert(1)#K7PQ2", "data:text/html,<b>x</b>#K7PQ2", "gamehub://open?signin=K7PQ2", "gamehub://else?go=K7PQ2", HERE, HERE + "#", HERE + "#<img src=x>",
    HERE + "#K7PQ2/../x", "WIFI:S:home;T:WPA;P:secret;;", "K7PQ2 ".repeat(500)])
    assert.equal(readRoom(text, HERE), null, String(text).slice(0, 60));
});

// A browser with a camera that shows `text` as a QR code.
function browser({ text = "K7PQ2", refuse = null, secure = true, media = true, Detector } = {}) {
  const log = { stopped: 0, asked: 0 };
  const track = { stop: () => { log.stopped++; } };
  const code = encode(text), cell = 8, size = (code.size + 8) * cell;
  const video = { readyState: 4, videoWidth: size + 200, videoHeight: size, srcObject: null, play: async () => {} };
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set("isSecureContext", secure);
  set("navigator", { language: "en", languages: ["en"], mediaDevices: media ? { getUserMedia: async asked => {
    log.asked++; log.wanted = asked;
    if (refuse) throw Object.assign(new Error("no"), { name: refuse });
    await new Promise(done => setTimeout(done, 5));
    return { getTracks: () => [track] };
  } } : undefined });
  set("BarcodeDetector", Detector);
  set("document", { createElement: () => ({ getContext: () => ({
    drawImage: (...a) => { log.crop = a.slice(1, 5); },
    getImageData: (x, y, w, h) => {
      const data = new Uint8ClampedArray(w * h * 4).fill(255);
      for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
        const c = Math.floor(px * size / w / cell) - 4, r = Math.floor(py * size / h / cell) - 4;
        if (r >= 0 && c >= 0 && r < code.size && c < code.size && code.dark[r * code.size + c]) data.fill(0, (py * w + px) * 4, (py * w + px) * 4 + 3);
      }
      return { data, width: w, height: h };
    } }) }) });
  return { log, video };
}
const settle = ms => new Promise(done => setTimeout(done, ms));
const outcome = video => new Promise(done => watchCodes(video, text => { done(text); return true; }, { problem: done }));

test("our own reader finds the code in the camera's picture, and the camera goes off at once", async () => {
  const { log, video } = browser();
  assert.equal(await outcome(video), "K7PQ2");
  await settle(1);
  assert.equal(log.stopped, 1);
  assert.equal(video.srcObject, null);
  assert.equal(log.wanted.audio, false);
  assert.equal(log.crop[0], 100);   // the middle square of a wide picture
});
test("a code nobody wants keeps the camera looking, until it is closed", async () => {
  const { log, video } = browser({ text: "https://example.com/" });
  const seen = [];
  const stop = watchCodes(video, text => { seen.push(text); return false; });
  while (seen.length < 2) await settle(20);
  assert.equal(log.stopped, 0);
  stop();
  const n = seen.length;
  await settle(250);
  assert.equal(log.stopped, 1);
  assert.equal(seen.length, n);
});
test("closed while the browser asks about the camera: it never stays on", async () => {
  const { log, video } = browser();
  watchCodes(video, () => assert.fail("read a code after closing"))();
  await settle(40);
  assert.equal(log.asked, 1);
  assert.equal(log.stopped, 1);
  assert.equal(video.srcObject, null);
});
test("the browser's reader is used when it reads QR codes, and ours when it can't or fails", async () => {
  const detector = (formats, detect) => class { static async getSupportedFormats() { return formats; } detect() { return detect(); } };
  assert.equal(await outcome(browser({ Detector: detector(["qr_code"], async () => [{ rawValue: "theirs" }]) }).video), "theirs");
  assert.equal(await outcome(browser({ Detector: detector(["ean_13"], async () => [{ rawValue: "theirs" }]) }).video), "K7PQ2");
  assert.equal(await outcome(browser({ Detector: detector(["qr_code"], async () => { throw new Error("no service"); }) }).video), "K7PQ2");
});
test("each reason there's no camera has its own line, all of them saying to type the code", async () => {
  const lines = [];
  for (const how of [{ refuse: "NotAllowedError" }, { refuse: "NotFoundError" }, { refuse: "NotReadableError" }, { refuse: "Odd" }, { media: false, secure: false }])
    lines.push(tr(await outcome(browser(how).video)));
  assert.equal(new Set(lines).size, 5);
  for (const line of lines) assert.match(line, /type the code instead/i);
});
