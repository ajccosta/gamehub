// Packs a song's parts into the one sound file a game's music.js names (see src/music.js):
//   node tools/music.mjs out.wav part1.wav part2.wav …      then, on a Mac:
//   afconvert -f m4af -d aac -b 96000 -s 2 -q 127 out.wav src/games/<id>/music.m4a
// The parts are 32-bit float WAVs of the same rate, stereo, cut to whole bars. Each sits on a slot of its
// own with its last moment ringing out after it, so whatever comes next starts over a fading end instead of
// a cut one. A short knock at the start says where the sound begins: each browser decodes a compressed file
// with a little more or less silence in front.
import { readFileSync, writeFileSync } from "node:fs";
import { MARK, LEAD, RING, GAP } from "../src/music-score.js";

const HEADROOM = .9;   // compressing rounds the peaks off, and some come out higher

export function readWav(file) {
  const b = readFileSync(file);
  let rate = 0;
  for (let i = 12; i + 8 <= b.length;) {
    const id = b.toString("latin1", i, i + 4), size = b.readUInt32LE(i + 4);
    if (id === "fmt ") {
      rate = b.readUInt32LE(i + 12);
      if (b.readUInt16LE(i + 10) !== 2 || b.readUInt16LE(i + 22) !== 32) throw new Error(`${file}: not stereo 32-bit float`);
    }
    if (id === "data") return { rate, data: new Float32Array(b.buffer.slice(b.byteOffset + i + 8, b.byteOffset + i + 8 + size)) };
    i += 8 + size + size % 2;
  }
  throw new Error(`${file}: no sound`);
}
export function writeWav(file, rate, data) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.byteLength, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34);
  h.write("data", 36); h.writeUInt32LE(data.byteLength, 40);
  writeFileSync(file, Buffer.concat([h, Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
}

export function pack(parts, rate) {
  const at = s => Math.round(s * rate), lens = parts.map(p => p.length / 2);
  const out = new Float32Array(2 * (at(LEAD) + lens.reduce((sum, n) => sum + n + at(GAP), 0)));
  for (let i = 0; i < at(MARK * 2); i++) out[2 * i] = out[2 * i + 1] = .8 * Math.exp(-(((i - at(MARK)) / (rate * .0004)) ** 2));
  let pos = at(LEAD);
  parts.forEach((p, k) => {
    const n = lens[k], ring = at(RING);
    for (let i = 0; i < n * 2; i++) out[pos * 2 + i] = p[i] * HEADROOM;
    // The end played backwards, fading: it carries on from the last sample at the same pitch.
    for (let i = 0; i < ring; i++) for (const c of [0, 1])
      out[2 * (pos + n + i) + c] = p[2 * (n - 1 - i) + c] * HEADROOM * (.5 + .5 * Math.cos(Math.PI * (i + 1) / ring));
    pos += n + at(GAP);
  });
  return out;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const [out, ...files] = process.argv.slice(2), wavs = files.map(readWav);
  if (!out || !wavs.length || wavs.some(w => w.rate !== wavs[0].rate)) throw new Error("node tools/music.mjs out.wav part.wav … (all of one rate)");
  writeWav(out, wavs[0].rate, pack(wavs.map(w => w.data), wavs[0].rate));
}
