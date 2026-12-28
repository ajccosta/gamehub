// The test page (soundlink.html): sends, listens and measures. The hub itself only pairs by sound (src/nearby/talk.js).
import { LONGEST, makeModem, WAYS } from "../src/nearby/sound/modem.js";
import { makeLink } from "./link.js";
import { openSound } from "../src/nearby/sound/sound.js";

const $ = id => document.getElementById(id), MOST_PHONES = 4, TIMES = 20;
const TEXT = 1, SAMPLE = 2, COUNT = 3;                       // a message's first byte: what it is
// The hub's kinds of message, by their usual size: one button each.
const SIZES = [["A code", 7], ["A move", 51], ["A ticket", 75], ["A full frame", LONGEST - 2]];
// What the table shows: [name, how it's worked out from `seen`]. A new figure is one more line.
const FIGURES = [
  ["Frames heard whole", s => s.whole],
  ["Frames heard but broken", s => s.broken],
  ["One way: heard of those sent", s => s.counted ? `${s.counted} of ${s.last} (${pct(1 - s.counted / s.last)} lost)` : "-"],
  ["Sent and answered", s => s.sent ? `${s.answered} of ${s.sent}` : "-"],
  ["Tries a message", s => s.sent ? (s.tries / s.sent).toFixed(1) : "-"],
  ["There and back, middle and longest", s => s.trips.length ? `${secs(middle(s.trips))}, ${secs(Math.max(...s.trips))}` : "-"],
  ["Bit rate, answers included", s => s.trips.length ? `${Math.round(8 * s.bytes / s.trips.reduce((a, b) => a + b, 0))} bit/s` : "-"],
  ["Speaker to microphone delay", s => s.delays.length ? `${Math.round(1000 * middle(s.delays))} ms` : "-"],
  ["Work to listen, share of the time", s => s.audio > 1 ? pct(s.work / s.audio) : "-"],
];
const pct = v => Math.round(100 * v) + "%", secs = v => v.toFixed(2) + " s", middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const fresh = () => ({ whole: 0, broken: 0, counted: 0, last: 0, sent: 0, answered: 0, tries: 0, bytes: 0, trips: [], delays: [], work: 0, audio: 0 });
const sample = (kind, length, n = 0) => Uint8Array.from({ length }, (_, i) => i === 0 ? kind : i === 1 ? n : (i * 73 + n * 31) & 255);

let sound, modem, ear, link, seen = fresh(), own = null, queue = [], opening = false, blockAt = 0;

const say = text => { const line = document.createElement("div"); line.textContent = `${new Date().toLocaleTimeString()}  ${text}`; $("log").prepend(line); while ($("log").childElementCount > 80) $("log").lastChild.remove(); };
function show() {
  $("figures").replaceChildren(...FIGURES.map(([name, of]) => { const row = document.createElement("tr"); for (const t of [name, of(seen)]) row.insertCell().textContent = t; return row; }));
}
const options = (id, list, chosen) => { $(id).replaceChildren(...list.map(([value, text]) => new Option(text, value, false, String(value) === String(chosen)))); };
const all = () => Array.from({ length: +$("phones").value }, (_, i) => i + 1);

function setUp() {
  const me = +$("me").value;
  options("to", [[0, "Everyone"], ...all().filter(n => n !== me).map(n => [n, "Phone " + n])], $("to").value || 0);
  seen = fresh(); queue = []; own = null;
  if (sound) {
    modem = makeModem($("way").value, sound.rate);
    ear = modem.listen();
    link = makeLink({ me, all: all(), modem, onMessage: got });
  }
  show();
}

function got({ from, bytes }) {
  if (bytes[0] === TEXT) return say(`Phone ${from}: ${new TextDecoder().decode(bytes.slice(1))}`);
  if (bytes[0] === COUNT) { if (bytes[1] === 1) seen.counted = 0; seen.counted++; seen.last = Math.max(seen.counted, bytes[1]); }
  say(`Phone ${from}: ${bytes.length} bytes${bytes[0] === COUNT ? `, number ${bytes[1]} of ${TIMES}` : ""}`);
}
function send(bytes, what, then = () => {}) {
  link.send(+$("to").value, bytes, r => {
    seen.sent++; seen.tries += r.tries;
    if (r.ok) { seen.answered++; seen.trips.push(r.seconds); seen.bytes += bytes.length; }
    say(`${what}: ${r.ok ? `answered after ${secs(r.seconds)}` : `no answer from ${r.missing.map(n => "phone " + n).join(", ")}`}, ${r.tries} ${r.tries === 1 ? "try" : "tries"}`);
    then();
  });
}

// Called for each block the microphone hears: it's also the clock of everything else.
function onBlock(block) {
  const before = performance.now(), frames = ear.push(block);
  let top = 0;
  for (const v of block) top = Math.max(top, Math.abs(v));
  $("level").style.transform = `scaleX(${Math.min(1, Math.sqrt(top))})`;
  blockAt += block.length;
  for (const f of frames) {
    if (f.bytes) seen.whole++; else { seen.broken++; say(`Heard ${f.bad} bytes that couldn't be mended`); }
    if (own && f.bytes && f.bytes.length === own.bytes.length && f.bytes.every((b, i) => b === own.bytes[i])) {
      seen.delays.push((f.at - own.at) / sound.rate);
      say(`Heard itself, ${Math.round(1000 * (f.at - own.at) / sound.rate)} ms late`);
      own = null;
    }
  }
  if (own || queue.length) {
    if (own && blockAt > own.until) { say("Didn't hear itself"); own = null; }
    if (!own && queue.length) { const bytes = queue.shift(), samples = modem.encode(bytes); own = { bytes, at: blockAt, until: blockAt + samples.length + sound.rate }; sound.play(samples); }
  } else {
    link.hear(frames, ear.busy);
    const samples = link.tick(blockAt / sound.rate);
    if (samples) sound.play(samples);
  }
  seen.work += (performance.now() - before) / 1000; seen.audio += block.length / sound.rate;
  if (frames.length || Math.floor(blockAt / sound.rate) !== Math.floor((blockAt - block.length) / sound.rate)) show();
}

async function toggle() {
  if (opening) return;
  opening = true;
  try {
    if (sound) { const s = sound; sound = null; await s.close(); $("state").textContent = "The microphone is off."; }
    else {
      sound = await openSound(block => sound && ear && onBlock(block));
      setUp();
      const s = sound.settings, on = ["echoCancellation", "noiseSuppression", "autoGainControl"].filter(k => s[k]);
      $("state").textContent = `Listening, ${sound.rate} samples a second. ${on.length ? "Still on, and in the way: " + on.join(", ") + "." : "The browser says its sound clean-up is off."}`;
    }
  } catch (e) { sound = null; $("state").textContent = "No microphone: " + e.message; }
  opening = false;
  $("mic").textContent = sound ? "Turn the microphone off" : "Turn the microphone on";
  for (const b of document.querySelectorAll("[data-mic]")) b.disabled = !sound;
}

// Straight from the encoder to the decoder, with hiss added: says whether the modem itself works here, and how fast.
function dry() {
  const m = makeModem($("way").value, sound?.rate || 48000), bytes = sample(SAMPLE, +$("bytes").value, 5), t0 = performance.now(), samples = m.encode(bytes), t1 = performance.now();
  const e = m.listen(), heard = new Float32Array(samples.length + m.rate / 2);
  heard.set(samples, 5000);
  for (let i = 0; i < heard.length; i++) heard[i] = heard[i] * .1 + (Math.random() - .5) * .03;
  const right = e.push(heard).some(f => f.bytes && f.bytes.every((b, i) => b === bytes[i])), t2 = performance.now();
  say(`Without sound: ${bytes.length} bytes ${right ? "came back right" : "were lost"}; ${secs(samples.length / m.rate)} of sound, ${Math.round(8 * bytes.length / (samples.length / m.rate))} bit/s, made in ${Math.round(t1 - t0)} ms, read in ${Math.round(t2 - t1)} ms`);
}

options("way", Object.entries(WAYS).map(([id, w]) => [id, w.name]), "sure");
options("me", Array.from({ length: MOST_PHONES }, (_, i) => [i + 1, i + 1]), 1);
options("phones", Array.from({ length: MOST_PHONES - 1 }, (_, i) => [i + 2, i + 2]), 2);
options("bytes", SIZES.map(([name, n]) => [n, `${n} (${name.toLowerCase()})`]), 7);
$("sizes").append(...SIZES.map(([name, n]) => { const b = document.createElement("button"); b.dataset.mic = ""; b.textContent = `${name}, ${n} bytes`; b.onclick = () => send(sample(SAMPLE, n), name); return b; }));
for (const id of ["way", "me", "phones"]) $(id).onchange = () => { if (+$("me").value > +$("phones").value) $("phones").value = $("me").value; setUp(); };
$("mic").onclick = toggle;
$("dry").onclick = dry;
$("send").onclick = () => send(Uint8Array.from([TEXT, ...new TextEncoder().encode($("text").value)]).slice(0, LONGEST - 2), "Text");
$("pings").onclick = () => { seen = fresh(); let n = 0; const next = mine => { if (mine === seen && n++ < TIMES) send(sample(SAMPLE, +$("bytes").value, n), `There and back ${n}`, () => next(mine)); }; next(seen); };
$("burst").onclick = () => { seen = fresh(); for (let n = 1; n <= TIMES; n++) link.send(0, sample(COUNT, +$("bytes").value, n), () => say(`Sent ${n} of ${TIMES}`), { sure: false }); };
$("self").onclick = () => { seen = fresh(); queue = Array.from({ length: 5 }, (_, n) => sample(SAMPLE, +$("bytes").value, n)); };
$("stop").onclick = setUp;
for (const b of document.querySelectorAll("[data-mic]")) b.disabled = true;
setUp();
