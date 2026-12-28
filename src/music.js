// Plays a game's music: a song cut into parts that follow the game, changing on the beat. The game has one
// table (its module's `music`, kept in its music.js) and this does the rest:
//   file     the address of the one sound file with all the parts, packed by tools/music.mjs
//   artist   who made it, for the game to say on its screen
//   bpm, beats   the song's speed, and the beats in a bar (4)
//   phrase   the bars after which its chords come round again: a part takes over from another at the same place
//   first    the part it begins with
//   parts    in the file's order, id -> { bars, gain,
//              every?     gives way to another part only after each so many bars (1)
//              by? }      the part that leads from this one to any other
//   want(g, { mine, now })   the part that suits the game at this moment; asked several times a second
// The hub (hear.js) calls music() whenever the game on screen is drawn and hush() when it goes. It plays
// through the games' volume, under their sounds, once the browser allows any. The file is fetched only when
// its game opens, and nothing waits for it: without it the game is just quiet.
import { ready, channel } from "./sound.js";
import { MARK, RING, layout, after, endOf } from "./music-score.js";

const LEVEL = .16;      // easy to hear with the games' sounds still on top: a main part peaks about as high as an ordinary one of them
const AHEAD = .6;       // seconds a change is set up in advance, so a busy moment can't make it late
const SOON = .06, EVERY = 120, FADE = .5, EDGE = .002;

let on = true, game = null, scene = null, timer = 0;
let song = null;        // the file of the game on screen: { m, bytes, buffer, zero, begun }
let bus = null, now = null, next = null, begun = false;

const visible = () => typeof document === "undefined" || !document.hidden;

export function setMusic(v) { on = v; if (!on) quiet(); else if (game) open(); }

export function music(g, state, seen) {
  if (!g.music) return hush();
  if (game !== g) { hush(); game = g; }
  scene = { g: state, ...seen };
  if (on) open();
}
export function hush() {
  if (!game) return;
  quiet();
  game = scene = song = null;
  begun = false;
}

function open() {
  if (timer || typeof AudioContext === "undefined") return;
  ready();
  if (!song) song = fetched(game.music);
  timer = setInterval(tick, EVERY);
}
// Fades out and stops. Coming back (another tab, the choice turned on again) picks up what suits by then.
function quiet() {
  clearInterval(timer);
  timer = 0;
  silence();
}
function silence() {
  if (!bus) return;
  const c = channel(), old = bus, sources = [now, next];
  bus = now = next = null;
  if (!c) { old.disconnect(); return; }
  const t = c.ac.currentTime;
  old.gain.setValueAtTime(old.gain.value, t);
  old.gain.linearRampToValueAtTime(0, t + FADE);
  for (const s of sources) if (s) s.source.stop(t + FADE);
  setTimeout(() => old.disconnect(), FADE * 1000 + 200);
}

function fetched(m) {
  const s = { m, bytes: null, buffer: null, zero: 0 };
  fetch(m.file).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))
    .then(b => { s.bytes = b; }, e => console.warn("no music", e));
  return s;
}
// Unpacks the file once sound is allowed, and finds the knock at its start: the loudest moment there.
function unpack(s, ac) {
  const bytes = s.bytes;
  s.bytes = null;
  ac.decodeAudioData(bytes).then(b => { s.zero = startOf(b); s.buffer = b; }, e => console.warn("no music", e));
}
export function startOf(buffer) {
  const d = buffer.getChannelData(0), n = Math.min(d.length, Math.round(.2 * buffer.sampleRate));
  let best = 0;
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[best])) best = i;
  return best / buffer.sampleRate - MARK;
}

function tick() {
  if (!visible()) { silence(); return; }
  const c = channel();
  if (!c || !song) return;
  if (!song.buffer) { if (song.bytes) unpack(song, c.ac); return; }
  const m = song.m, t = c.ac.currentTime, want = m.want(scene.g, { mine: scene.mine, now: scene.clock() });
  if (!bus) {
    bus = c.ac.createGain();
    bus.gain.value = LEVEL;
    bus.connect(c.out);
    now = sound(c.ac, bus, song, { part: begun ? want : m.first, bar: 0, at: t + SOON });
    begun = true;
  }
  if (next && next.at <= t) { now = next; next = null; }
  // The computer slept or was too busy to set up the next part in time: start over from what suits.
  if (!next && endOf(m, now) < t) { silence(); return; }
  if (!next) {
    const n = after(m, now, want, t + SOON);
    if (n.at - t < AHEAD) next = follow(c.ac, bus, song, now, n);
  }
}

// Starts one play of a part at its exact time. `parts` are the parts' places in the file.
export function sound(ac, bus, { m, buffer, zero }, { part, bar, at }) {
  const place = layout(m)[part], from = bar * place.len / m.parts[part].bars;
  const source = ac.createBufferSource(), level = ac.createGain(), gain = m.parts[part].gain;
  source.buffer = buffer;
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(gain, at + EDGE);
  source.connect(level).connect(bus);
  source.start(at, zero + place.at + from, place.len - from + RING);
  return { part, bar, at, source, level };
}
// Sets up `n` to take over from `was`. A part played to its end has its last moment ringing on in the file;
// one left halfway fades over the same time.
export function follow(ac, bus, song, was, n) {
  if (n.at < endOf(song.m, was) - 1e-6) {
    const gain = song.m.parts[was.part].gain;
    was.level.gain.setValueAtTime(gain, n.at);
    was.level.gain.linearRampToValueAtTime(0, n.at + RING);
    was.source.stop(n.at + RING);
  }
  return sound(ac, bus, song, n);
}
