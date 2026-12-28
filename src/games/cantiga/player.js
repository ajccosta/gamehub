// Plays songs on this device through the hub's volume. Notes go to the audio clock a little ahead, a
// step at a time, so what is heard keeps time whatever the page is busy with, and a loop follows the
// squares as they are changed. Until the browser allows sound (a first tap), it waits.
import { STEPS, notesAt, stepAt, stepLen } from "./music.js";
import { makeBand } from "./synth.js";
import { channel } from "../../sound.js";

const PUMP_MS = 40, AHEAD = .16, AHEAD_HIDDEN = 1.6, DRIFT = .12;   // seconds planned ahead (browsers slow hidden pages down)

let band = null, bandOf = null;
function open() {
  const d = channel();
  if (!d) return null;
  if (bandOf !== d.ac) { bandOf = d.ac; band = makeBand(d.ac, d.out); }
  return { ac: d.ac, band };
}

// One sound now; `tries` lets the tap that first allows sound be heard too.
export function ping(notes, tries = 4) {
  const o = open();
  if (!o) { if (tries) setTimeout(() => ping(notes, tries - 1), 60); return; }
  const to = o.band.channel();
  for (const n of notes) o.band.play({ ...n, len: Math.min(n.len || 1, .7) }, o.ac.currentTime + .01, to);
  setTimeout(() => to.dry.disconnect(), 4000);
  setTimeout(() => to.wet.disconnect(), 4000);
}

let run = null, timer = 0;

// what(): {song, slots}, asked at every step. With `clock`, a function giving the seconds since the song's
// start (below 0 before it), the song keeps to it: it joins in where the others are, and ends.
// Without, it goes round and round from now.
export function start(what, clock) {
  stop();
  run = { what, clock, step: 0, at: 0, to: null, told: [] };
  timer = setInterval(pump, PUMP_MS);
  pump();
}
export function stop() {
  clearInterval(timer);
  if (run && run.to) run.to.cut();
  run = null;
}
export const playing = () => !!run;

function pump() {
  const o = open();
  if (!run || !o) return;
  const { ac } = o, now = ac.currentTime, until = now + (document.hidden ? AHEAD_HIDDEN : AHEAD);
  if (!run.to) { run.to = o.band.channel(); run.at = now + .06; if (run.clock) follow(now); }
  else if (run.clock) {
    const { song } = run.what(), want = now - run.clock() + run.step * stepLen(song);
    if (Math.abs(want - run.at) > DRIFT) follow(now);
  } else if (run.at < now - DRIFT) run.at = now + .06;   // the page was asleep: go on from here
  while (run.at < until) {
    const { song, slots } = run.what(), slot = Math.floor(run.step / STEPS), col = run.step % STEPS;
    if (!slots.length || (run.clock && slot >= slots.length)) { if (run.clock) return; run.at += stepLen(song); continue; }
    const { sec, parts } = slots[slot % slots.length], late = stepAt(song, col) - col * stepLen(song);
    if (run.at > now - .02) for (const n of notesAt(song, sec, col, parts)) o.band.play(n, Math.max(now, run.at + late), run.to);
    run.told.push({ at: run.at + late, sec, col, slot: slot % slots.length });
    if (run.told.length > 40) run.told.shift();
    run.at += stepLen(song);
    run.step++;
  }
}
// To where the shared clock is: the first step still to come.
function follow(now) {
  const { song } = run.what(), at = run.clock(), len = stepLen(song);
  run.step = Math.max(0, Math.ceil(at / len));
  run.at = now + run.step * len - at;
}

// What is being heard now, for the playhead: {sec, col, slot}, or null.
export function heard() {
  const o = run && open();
  if (!o) return null;
  const now = o.ac.currentTime - (o.ac.outputLatency || 0);
  return run.told.filter(e => e.at <= now).pop() || null;
}
