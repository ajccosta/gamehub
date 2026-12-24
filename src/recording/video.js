// A recording as a video file, made here on the device: the replay page is taken through the game frame
// by frame, as fast as it will go, each frame drawn (picture.js), encoded by the browser and put in an
// MP4 (mp4.js). There is no sound.
import { Picture } from "./picture.js";
import { mp4 } from "./mp4.js";

const FPS = 30;
const STILL = 1000;        // a picture that doesn't change is still sent this often (ms)
const KEY = 5000;          // and a whole one this often, for jumping around
const BITRATE = 3_000_000; // at most, roughly: a still board takes far less
const CODECS = ["avc1.64001f", "avc1.4d001f", "avc1.42001f", "vp09.00.31.08"];

// The page a video is drawn from, and how much bigger the video is: wide or tall, like the screen.
export const shape = (w, h) => w >= h ? { w: 1280, h: 720, scale: 1 } : { w: 432, h: 768, scale: 5 / 3 };

const size = ({ w, h, scale }) => ({ width: Math.round(w * scale), height: Math.round(h * scale) });
async function encoding(shape) {
  if (typeof VideoEncoder === "undefined") return null;
  for (const codec of CODECS) {
    const config = { codec, ...size(shape), bitrate: BITRATE, framerate: FPS, ...(codec.startsWith("avc1") ? { avc: { format: "avc" } } : {}) };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch {}
  }
  return null;
}
// Whether this browser can make one at all.
export const canFilm = async () => !!await encoding(shape(innerWidth, innerHeight));

// Lets the page breathe; unlike a timer, just as fast when it's in the background.
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

// `frame`: the replay page, loaded, at the size of `shape`. `speed`: of the game in the video. Resolves
// to a Blob, or null when `signal` stopped it. `onprogress(0…1)`.
export async function film(frame, { shape, speed = 1, signal, onprogress = () => {} }) {
  const { stage } = frame.contentWindow, config = await encoding(shape), picture = new Picture(frame);
  if (!config) throw new Error("this browser can't make videos");
  const canvas = Object.assign(document.createElement("canvas"), size(shape)), g = canvas.getContext("2d", { alpha: false });
  const frames = [];
  let description, failed = null;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      if (meta && meta.decoderConfig && meta.decoderConfig.description) description = meta.decoderConfig.description;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, at: chunk.timestamp / 1000, key: chunk.type === "key" });
    },
    error(e) { failed = e; },
  });
  try {
    encoder.configure(config);
    await stage.seek(0);
    await picture.prepare();
    await picture.shoot(g, { scale: shape.scale });   // the first may come before its fonts are ready
    picture.stale = true;
    const step = 1000 / FPS, count = Math.ceil(stage.length / speed / step);   // or more, when moves outlast a wait that was cut
    let n = 0, sent = -Infinity, key = -Infinity, breath = performance.now();
    for (; n < count || stage.pos < stage.length; n++) {
      if (signal && signal.aborted) return null;
      if (failed) throw failed;
      const at = n * step, moving = n ? await stage.step(step * speed) : true;
      const fresh = await picture.shoot(g, { moving, scale: shape.scale });
      if (fresh || at - sent >= STILL) {
        const shot = new VideoFrame(canvas, { timestamp: Math.round(at * 1000), duration: Math.round(step * 1000) }), whole = at - key >= KEY;
        encoder.encode(shot, { keyFrame: whole });
        shot.close();
        sent = at;
        if (whole) key = at;
      }
      while (encoder.encodeQueueSize > 6 && !failed) await breathe();
      if (performance.now() - breath > 30) { onprogress(stage.pos / stage.length); await breathe(); breath = performance.now(); }
    }
    await encoder.flush();
    if (failed) throw failed;
    return new Blob(mp4({ codec: config.codec, description, ...size(shape), frames, length: n * step }), { type: "video/mp4" });
  } finally {
    picture.close();
    if (encoder.state !== "closed") encoder.close();
  }
}
