// What a QR code is made of (ISO/IEC 18004), shared by the writer (encode.js) and the reader (decode.js):
// the tables, where the fixed patterns go, the order the bits are laid in, the masks and the error correction.
// Codes up to version 20 (97 modules a side), far more than any link of the hub needs.
export const MAX_VERSION = 20;
export const sizeOf = version => 17 + 4 * version;

// The error correction levels: `bits` as the format information writes them, then, by version, the correction
// bytes in each block and the number of blocks.
export const LEVELS = {
  L: { bits: 1, ecc: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28], blocks: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8] },
  M: { bits: 0, ecc: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26], blocks: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16] },
  Q: { bits: 3, ecc: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30], blocks: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20] },
  H: { bits: 2, ecc: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28], blocks: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25] },
};

// The masks: does this one flip the module at row y, column x?
export const MASKS = [
  (y, x) => (y + x) % 2 === 0,
  y => y % 2 === 0,
  (y, x) => x % 3 === 0,
  (y, x) => (y + x) % 3 === 0,
  (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0,
  (y, x) => (y * x) % 2 + (y * x) % 3 === 0,
  (y, x) => ((y * x) % 2 + (y * x) % 3) % 2 === 0,
  (y, x) => ((y + x) % 2 + (y * x) % 3) % 2 === 0,
];

// Where the small alignment squares are centred, along either axis.
export function alignmentAt(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2, last = sizeOf(version) - 7;
  const step = Math.ceil((last - 6) / (count - 1) / 2) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - step * (count - 2 - i))];
}

// The fixed patterns of a version: `fixed` marks the modules that carry no data, `dark` how they look (the
// format and version information are left light, for the writer to fill in).
const layouts = new Map();
export function layoutOf(version) {
  if (layouts.has(version)) return layouts.get(version);
  const n = sizeOf(version), fixed = new Uint8Array(n * n), dark = new Uint8Array(n * n);
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { fixed[y * n + x] = 1; dark[y * n + x] = on ? 1 : 0; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const r = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, r !== 2 && r !== 4);
    }
  const at = alignmentAt(version), end = at.length - 1;
  at.forEach((cy, j) => at.forEach((cx, i) => {
    if ((i === 0 && j === 0) || (i === end && j === 0) || (i === 0 && j === end)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  for (const copy of formatAt(n)) for (const [x, y] of copy) set(x, y, false);
  set(8, n - 8, true);
  if (version >= 7) for (const copy of versionAt(n)) for (const [x, y] of copy) set(x, y, false);
  const layout = { n, fixed, dark };
  layouts.set(version, layout);
  return layout;
}
// Where each bit of the format information goes, lowest first, in its two copies; and the version's.
export const formatAt = n => [
  [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]],
  Array.from({ length: 15 }, (_, i) => i < 8 ? [n - 1 - i, 8] : [8, n - 15 + i]),
];
export const versionAt = n => [
  Array.from({ length: 18 }, (_, i) => [n - 11 + i % 3, Math.floor(i / 3)]),
  Array.from({ length: 18 }, (_, i) => [Math.floor(i / 3), n - 11 + i % 3]),
];
export function formatBits(level, mask) {
  const data = LEVELS[level].bits << 3 | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = rem << 1 ^ (rem >> 9) * 0x537;
  return (data << 10 | rem) ^ 0x5412;
}
export function versionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = rem << 1 ^ (rem >> 11) * 0x1F25;
  return version << 12 | rem;
}

// The modules that carry data, as indexes, in the order their bits are read: up and down in pairs of columns.
const orders = new Map();
export function dataOrder(version) {
  if (orders.has(version)) return orders.get(version);
  const { n, fixed } = layoutOf(version), order = [];
  let up = true;
  for (let right = n - 1; right >= 1; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++) for (const x of [right, right - 1]) {
      const at = (up ? n - 1 - i : i) * n + x;
      if (!fixed[at]) order.push(at);
    }
  }
  orders.set(version, order);
  return order;
}

// How a version's bytes are split into blocks: {data, ecc} lengths each, the shorter blocks first.
export function blocksOf(version, level) {
  const total = dataOrder(version).length >> 3, ecc = LEVELS[level].ecc[version - 1], count = LEVELS[level].blocks[version - 1];
  const short = Math.floor(total / count), long = total % count;
  return Array.from({ length: count }, (_, i) => ({ data: short - ecc + (i >= count - long ? 1 : 0), ecc }));
}
export const capacity = (version, level) => blocksOf(version, level).reduce((sum, b) => sum + b.data, 0);

// Arithmetic on bytes for the error correction (Reed-Solomon over GF(256)).
export const EXP = new Uint8Array(510), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x << 1 ^ (x >> 7) * 0x11D; }
export const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
