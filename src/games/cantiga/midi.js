// A song as a MIDI file, for a music program to go on with: a track for the tempo and title, then one for each part.
import { BAND, stepLen, tempoOf } from "./music.js";
import { scoreOf } from "./wav.js";

const BEAT = 480, STEP = BEAT / 2;   // ticks
const DRUM_CHANNEL = 9, HIT = STEP / 2;

// General MIDI's nearest to each instrument of synth.js (programs counted from 0) and each drum.
export const PROGRAMS = {
  round: 33, pluck: 38, pick: 34, chipbass: 80,
  piano: 0, tines: 4, strings: 48, guitar: 24, organ: 16, harp: 46, chipchord: 80,
  lead: 81, vibes: 11, flute: 73, fuzz: 30, musicbox: 10, chip: 80, whistle: 78,
};
export const DRUM_NOTES = { kick: 36, snare: 38, clap: 39, rim: 37, tom: 45, hat: 42, open: 46, shaker: 70, bell: 56, crash: 49 };

const number = (n, size) => Array.from({ length: size }, (_, i) => n >>> 8 * (size - 1 - i) & 255);
// Seven bits a byte, the first ones marked.
function varied(n) {
  const out = [n & 127];
  while (n >>= 7) out.unshift(n & 127 | 128);
  return out;
}
const ascii = s => [...s].map(ch => ch.charCodeAt(0));
const chunk = (id, held) => [...ascii(id), ...number(held.length, 4), ...held];
const meta = (kind, held) => [255, kind, ...varied(held.length), ...held];
const words = s => [...new TextEncoder().encode(s)];
// events: [{at (ticks), order, bytes}]; at the same moment, whatever ends goes before whatever starts.
function track(events) {
  let now = 0;
  const out = [];
  for (const e of events.slice().sort((a, b) => a.at - b.at || a.order - b.order)) { out.push(...varied(e.at - now), ...e.bytes); now = e.at; }
  return chunk("MTrk", [...out, 0, ...meta(47, [])]);
}

// names: what to call each part's track.
export function midiBytes(song, title, names = {}) {
  const ticks = sec => Math.round(sec / stepLen(song) * STEP), score = scoreOf(song);
  const tracks = [track([{ at: 0, order: 0, bytes: meta(3, words(title)) }, { at: 0, order: 1, bytes: meta(81, number(Math.round(6e7 / tempoOf(song)), 3)) }, { at: 0, order: 2, bytes: meta(88, [4, 2, 24, 8]) }])];
  BAND.forEach((part, i) => {
    const channel = part === "drums" ? DRUM_CHANNEL : i, events = [{ at: 0, order: -2, bytes: meta(3, words(names[part] || part)) }];
    const notes = score.filter(n => n.part === part).map(n => {
      const at = ticks(n.at);
      return { at, key: part === "drums" ? DRUM_NOTES[n.drum] : n.midi, end: at + (part === "drums" ? HIT : Math.max(1, ticks(n.len))), vel: Math.round(n.vel * 100), voice: n.voice };
    });
    if (notes.length && part !== "drums") events.push({ at: 0, order: -1, bytes: [192 | channel, PROGRAMS[notes[0].voice]] });
    notes.forEach((n, k) => {
      // a note still sounding when the same one starts again ends there
      const again = notes.find((m, j) => j > k && m.key === n.key && m.at > n.at), end = again ? Math.min(n.end, again.at) : n.end;
      events.push({ at: n.at, order: 1, bytes: [144 | channel, n.key, n.vel] }, { at: end, order: 0, bytes: [128 | channel, n.key, 0] });
    });
    tracks.push(track(events));
  });
  return new Uint8Array([...chunk("MThd", [...number(1, 2), ...number(tracks.length, 2), ...number(BEAT, 2)]), ...tracks.flat()]);
}
