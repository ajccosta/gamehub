// The chunks of a RIFF file (a WAV is one): putting one more after the sound, and finding it again. A player
// skips the chunks it doesn't know, so the sound plays as before.

// Each chunk is its name (4 letters), the size of what it holds, and that, padded to an even length.
const HEAD = 8, FIRST = 12;
const even = n => n + (n & 1);
const nameAt = (view, at) => String.fromCharCode(...[0, 1, 2, 3].map(i => view.getUint8(at + i)));
const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export const isRiff = bytes => bytes.length >= FIRST && nameAt(viewOf(bytes), 0) === "RIFF";

export function withChunk(file, id, held) {
  const from = even(file.length), out = new Uint8Array(from + HEAD + even(held.length)), view = viewOf(out);
  out.set(file);
  [...id].forEach((ch, i) => view.setUint8(from + i, ch.charCodeAt(0)));
  view.setUint32(from + 4, held.length, true);
  out.set(held, from + HEAD);
  view.setUint32(4, out.length - HEAD, true);
  return out;
}

// What the first chunk of this name holds, or null. Sizes come from the file, so none is believed past its end.
export function chunkOf(file, id) {
  if (!isRiff(file)) return null;
  const view = viewOf(file);
  for (let at = FIRST; at + HEAD <= file.length;) {
    const size = view.getUint32(at + 4, true), from = at + HEAD;
    if (from + size > file.length) return null;
    if (nameAt(view, at) === id) return file.subarray(from, from + size);
    at = from + even(size);
  }
  return null;
}
