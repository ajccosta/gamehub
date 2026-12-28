// A finished song as a sound file: played by the same band into memory, faster than it lasts, and
// written as a WAV.
import { notesAt, slotsOf, songLen, stepAt, sectionLen, STEPS } from "./music.js";
import { makeBand } from "./synth.js";

const RATE = 44100, RING = 1.6, PEAK = .89;   // samples a second, seconds for the last note to die away, how loud the loudest is

// Everything a song plays, in time: [{at (seconds), ...note}].
export const scoreOf = song => slotsOf(song).flatMap(({ sec, parts }, slot) => Array.from({ length: STEPS }, (_, col) =>
  notesAt(song, sec, col, parts).map(n => ({ at: slot * sectionLen(song) + stepAt(song, col), ...n }))).flat());

export async function render(song, lead = .05) {
  const ac = new OfflineAudioContext(2, Math.ceil((lead + songLen(song) + RING) * RATE), RATE), band = makeBand(ac, ac.destination), to = band.channel();
  for (const { at, ...n } of scoreOf(song)) band.play(n, lead + at, to);
  return ac.startRendering();
}

// 16-bit WAV bytes of these channels, as loud as PEAK at most.
export function wavBytes(channels, rate, peak = PEAK) {
  const n = channels[0].length, bytes = new DataView(new ArrayBuffer(44 + n * channels.length * 2));
  let top = 0;
  for (const c of channels) for (const v of c) top = Math.max(top, Math.abs(v));
  const k = top ? peak / top * 32767 : 0, text = (at, s) => [...s].forEach((ch, i) => bytes.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF"); bytes.setUint32(4, bytes.byteLength - 8, true); text(8, "WAVEfmt ");
  bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, channels.length, true);
  bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * channels.length * 2, true);
  bytes.setUint16(32, channels.length * 2, true); bytes.setUint16(34, 16, true);
  text(36, "data"); bytes.setUint32(40, bytes.byteLength - 44, true);
  for (let i = 0, at = 44; i < n; i++) for (const c of channels) { bytes.setInt16(at, Math.round(c[i] * k), true); at += 2; }
  return bytes.buffer;
}
export async function songFile(song) {
  const buf = await render(song);
  return new Blob([wavBytes([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate)], { type: "audio/wav" });
}
