// Zip files, written and read in plain JavaScript: the same code runs in the page and in tools/.
//
//   const entry = await zipEntry("notes.json", blob);   // packed once, so it can be kept and reused
//   const zip = zipOf([entry, ...]);                    // a Blob, ready at once
//   const files = await readZip(bytes);                 // [{ name, bytes }]
//
// Text is compressed where the browser can (CompressionStream). A film is already compressed, and goes
// in as it is: whichever of the two is smaller is kept.

const TABLE = new Uint32Array(256).map((_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});

// The usual CRC-32. For something that comes in pieces, pass the sum so far.
export function crc32(bytes, sum = 0) {
  let c = ~sum;
  for (let i = 0; i < bytes.length; i++) c = (c >>> 8) ^ TABLE[(c ^ bytes[i]) & 255];
  return ~c >>> 0;
}

const DEFLATE = 8, STORED = 0;
const UTF8 = 0x800; // the names are UTF-8
const LOCAL = 0x04034b50, CENTRAL = 0x02014b50, END = 0x06054b50;

const through = async (blob, stream) => new Uint8Array(await new Response(blob.stream().pipeThrough(stream)).arrayBuffer());

// `pack`: whether trying to compress is worth it (not for films and pictures).
export async function zipEntry(name, blob, { pack = !/^(video|audio|image)\//.test(blob.type), at = new Date() } = {}) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let data = blob, way = STORED;
  if (pack) {
    try {
      const small = await through(blob, new CompressionStream("deflate-raw"));
      if (small.length < bytes.length) { data = small; way = DEFLATE; }
    } catch { /* an older browser: kept as it is */ }
  }
  return { name, crc: crc32(bytes), size: bytes.length, packed: way === STORED ? bytes.length : data.length, data, way, at };
}

// Little-endian numbers, each [bytes, value].
function row(...fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

const dosTime = (d) => (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const dosDate = (d) => ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();

export function zipOf(entries) {
  const parts = [], list = [];
  let at = 0;
  for (const e of entries) {
    const name = new TextEncoder().encode(e.name);
    const same = [[2, 20], [2, UTF8], [2, e.way], [2, dosTime(e.at)], [2, dosDate(e.at)], [4, e.crc], [4, e.packed], [4, e.size], [2, name.length], [2, 0]];
    const head = row([4, LOCAL], ...same);
    list.push(row([4, CENTRAL], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), name);
    parts.push(head, name, e.data);
    at += head.length + name.length + e.packed;
  }
  const size = list.reduce((n, part) => n + part.length, 0);
  return new Blob([...parts, ...list, row([4, END], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, size], [4, at], [2, 0])], { type: "application/zip" });
}

export const isZip = (bytes) => bytes.length > 21 && bytes[0] === 0x50 && bytes[1] === 0x4b;

// What a zip holds. `most`: how many bytes one file in it may unpack to.
export async function readZip(bytes, { most = 200e6 } = {}) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw new Error("not a zip file");
  const files = [];
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== CENTRAL) throw new Error("damaged zip file");
    const way = view.getUint16(at + 10, true), crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true), size = view.getUint32(at + 24, true);
    const names = view.getUint16(at + 28, true), rest = view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const head = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + names));
    at += 46 + names + rest;
    if (name.endsWith("/")) continue;
    if (size > most) throw new Error(`${name} is too big`);
    if (way !== STORED && way !== DEFLATE) throw new Error(`${name} is packed in a way this can't read`);
    const from = head + 30 + view.getUint16(head + 26, true) + view.getUint16(head + 28, true);
    const data = bytes.subarray(from, from + packed);
    const out = way === STORED ? data : await inflate(data, size);
    if (out.length !== size || crc32(out) !== crc) throw new Error(`${name} is damaged`);
    files.push({ name, bytes: out });
  }
  return files;
}

// Stops at the size the zip gave, whatever the data really unpacks to.
async function inflate(data, size) {
  const out = new Uint8Array(size);
  let at = 0;
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out.subarray(0, at);
    if (at + value.length > size) { reader.cancel().catch(() => {}); throw new Error("damaged zip file"); }
    out.set(value, at);
    at += value.length;
  }
}
