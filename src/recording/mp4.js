// An MP4 file out of encoded video frames: one silent track, its index at the front so it plays while
// it loads. Pure: numbers and bytes in, a list of byte arrays out (what `new Blob` takes).
const RATE = 90000;   // time units a second
const text = s => [...s].map(c => c.charCodeAt(0));
const u16 = n => [n >> 8 & 255, n & 255];
const u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
const zeros = n => new Array(n).fill(0);
function bytes(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const box = (name, ...parts) => bytes([u32(8 + parts.reduce((n, p) => n + p.length, 0)), text(name), ...parts]);
const full = (name, version, flags, ...parts) => box(name, u32(version << 24 | flags), ...parts);
const table = (name, version, rows) => full(name, version, 0, u32(rows.length), bytes(rows.map(r => bytes(r.map(u32)))));
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

// How each codec describes itself: [the entry's name, its settings box].
const CODECS = {
  avc1: (codec, description) => ["avc1", box("avcC", new Uint8Array(description))],
  // profile, level, 8 bits, 4:2:0, and BT.709 colours, as the codec's own name has them (vp09.00.31.08)
  vp09(codec) {
    const [, profile, level] = codec.split(".").map(Number);
    return ["vp09", full("vpcC", 1, 0, [profile, level, 8 << 4 | 1 << 1, 1, 1, 1], u16(0))];
  },
};

// Neighbours that are equal, as [how many, what].
const runs = list => list.reduce((out, v) => { const l = out[out.length - 1]; if (l && l[1] === v) l[0]++; else out.push([1, v]); return out; }, []);

// `frames`: [{data: Uint8Array, at, key}] in the order they were encoded, `at` in ms; `length` in ms.
export function mp4({ codec, description, width, height, frames, length }) {
  const units = ms => Math.round(ms * RATE / 1000), total = units(length);
  const times = frames.map(f => units(f.at)), order = [...times].sort((a, b) => a - b);
  // A frame lasts until the next. Some encoders send frames ahead of the ones shown before them.
  const lasts = order.map((t, i) => Math.max(1, (i + 1 < order.length ? order[i + 1] : total) - t));
  const ahead = times.map((t, i) => t - order[i]);
  const [name, settings] = CODECS[codec.slice(0, 4)](codec, description);
  const entry = box(name, zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), [255, 255], settings);
  const ftyp = box("ftyp", text("isom"), u32(512), text("isomiso2mp41"));
  const size = frames.reduce((n, f) => n + f.data.length, 0);
  const moov = from => box("moov",
    full("mvhd", 0, 0, zeros(8), u32(RATE), u32(total), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
    box("trak",
      full("tkhd", 0, 3, zeros(8), u32(1), zeros(4), u32(total), zeros(16), MATRIX, u32(width << 16), u32(height << 16)),
      box("mdia",
        full("mdhd", 0, 0, zeros(8), u32(RATE), u32(total), u16(0x55c4), u16(0)),
        full("hdlr", 0, 0, zeros(4), text("vide"), zeros(12), text("video"), [0]),
        box("minf",
          full("vmhd", 0, 1, zeros(8)),
          box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
          box("stbl",
            full("stsd", 0, 0, u32(1), entry),
            table("stts", 0, runs(lasts)),
            ...(ahead.some(d => d) ? [table("ctts", 1, runs(ahead))] : []),
            table("stss", 0, frames.flatMap((f, i) => f.key ? [[i + 1]] : [])),
            table("stsc", 0, [[1, frames.length, 1]]),
            full("stsz", 0, 0, u32(0), u32(frames.length), bytes(frames.map(f => u32(f.data.length)))),
            table("stco", 0, [[from]]))))));
  const head = ftyp.length + moov(0).length + 8;
  return [ftyp, moov(head), bytes([u32(size + 8), text("mdat")]), ...frames.map(f => f.data)];
}
