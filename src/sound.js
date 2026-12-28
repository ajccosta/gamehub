// The games' sounds, made as they're needed: no files. A game keeps a table of its own (Minhocas'
// sounds.js), each entry a function that is given this kit:
//   tone({at, len, f, type, gain, attack})            f: a pitch in Hz, or [[0..1 of len, Hz], …] to slide through
//   noise({at, len, filter, f, q, gain, attack})      a hiss through a filter, f as above
// with `at` and `len` in seconds. ready() says a game on screen may want sound; play() makes one, unless
// it's turned down in the ⚙ sheet or the browser hasn't allowed any yet (it waits for a tap or a key).
import { LIMIT, limitTrim } from "./voice-volume.js";

let ac = null, out = null, hiss = null, volume = 1, wanted = false;

export function setSoundVolume(v) { volume = v; if (out) out.gain.value = v; }

function wake() {
  if (!wanted || typeof AudioContext === "undefined") return;
  if (!ac) {
    ac = new AudioContext();
    out = ac.createGain(); out.gain.value = volume;
    const limit = ac.createDynamicsCompressor(), trim = ac.createGain();
    for (const k in LIMIT) limit[k].value = LIMIT[k];
    trim.gain.value = limitTrim(LIMIT);
    out.connect(limit).connect(trim).connect(ac.destination);
    hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state !== "running") ac.resume().catch(() => {});
}
export function ready() {
  if (wanted) return;
  wanted = true;
  if (typeof document === "undefined") return;
  for (const k of ["pointerup", "keydown"]) document.addEventListener(k, wake, true);
  if (navigator.userActivation && navigator.userActivation.hasBeenActive) wake();
}

// Where longer sound joins in (music.js, a game that plays music of its own): the audio context, and where to
// connect so the volume and the limiter apply. Null while there can't be any.
export const channel = () => ac && ac.state === "running" ? { ac, out } : null;

const slide = (param, f, t, len) => {
  if (!Array.isArray(f)) { param.value = f; return; }
  param.setValueAtTime(f[0][1], t);
  for (const [k, hz] of f.slice(1)) param.exponentialRampToValueAtTime(hz, t + k * len);
};
// Up to `gain` in `attack` seconds, kept there until `hold`, then down to nothing at the end.
function voice(source, node, t0, { at = 0, len, gain = .3, attack = .005, hold = 0 }) {
  const g = ac.createGain(), t = t0 + at;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  if (hold > attack) g.gain.setValueAtTime(gain, t + hold);
  g.gain.exponentialRampToValueAtTime(.0005, t + len);
  node.connect(g).connect(out);
  source.start(t); source.stop(t + len + .02);
}

let felt = null;
export const onPlay = f => { felt = f; };   // told of every sound, silent ones too (a controller shakes: src/pad/rumble.js)
export function play(sound, ...args) {
  if (felt) felt(sound);
  if (!ac || ac.state !== "running" || !volume) return false;
  const t0 = ac.currentTime + .01;
  sound({
    tone(o) {
      const s = ac.createOscillator();
      s.type = o.type || "sine";
      slide(s.frequency, o.f, t0 + (o.at || 0), o.len);
      voice(s, s, t0, o);
    },
    noise(o) {
      const s = ac.createBufferSource(), b = ac.createBiquadFilter();
      s.buffer = hiss; s.loop = true; s.loopStart = Math.random();
      b.type = o.filter || "bandpass"; b.Q.value = o.q || .7;
      slide(b.frequency, o.f, t0 + (o.at || 0), o.len);
      s.connect(b);
      voice(s, b, t0, o);
    },
  }, ...args);
  return true;
}
