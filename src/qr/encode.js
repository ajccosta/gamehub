// Writes a QR code: encode(text) -> {size, dark}, `dark` holding a 1 for each dark module, row by row.
import { MAX_VERSION, MASKS, LEVELS, layoutOf, dataOrder, blocksOf, capacity, formatAt, versionAt, formatBits, versionBits, EXP, mul } from "./code.js";

// `level`: how much of the code may be unreadable (L 7%, M 15%, Q 25%, H 30%).
export function encode(text, level = "M") {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= MAX_VERSION && 4 + lengthBits(version) + 8 * bytes.length > 8 * capacity(version, level)) version++;
  if (version > MAX_VERSION) throw new Error("Too long for a QR code");
  const { n, fixed, dark: base } = layoutOf(version);
  const words = interleave(pad(bytes, version, level), version, level), plain = base.slice();
  dataOrder(version).forEach((at, i) => { plain[at] = i < words.length * 8 ? words[i >> 3] >> (7 - (i & 7)) & 1 : 0; });
  let best = null, least = Infinity;
  MASKS.forEach((flips, mask) => {
    const dark = plain.slice();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y * n + x] && flips(y, x)) dark[y * n + x] ^= 1;
    write(dark, n, formatAt(n), formatBits(level, mask));
    if (version >= 7) write(dark, n, versionAt(n), versionBits(version));
    const score = penalty(dark, n);
    if (score < least) { least = score; best = dark; }
  });
  return { size: n, dark: best };
}
const lengthBits = version => version < 10 ? 8 : 16;
function write(dark, n, copies, bits) {
  for (const copy of copies) copy.forEach(([x, y], i) => { dark[y * n + x] = bits >> i & 1; });
}

// The text as one run of bytes, filled up to what the version holds.
function pad(bytes, version, level) {
  const room = capacity(version, level), bits = [];
  const put = (value, count) => { for (let i = count - 1; i >= 0; i--) bits.push(value >> i & 1); };
  put(4, 4);
  put(bytes.length, lengthBits(version));
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  const out = new Uint8Array(room);
  bits.forEach((bit, i) => { out[i >> 3] |= bit << (7 - (i & 7)); });
  for (let i = bits.length >> 3, k = 0; i < room; i++, k++) out[i] = k % 2 ? 0x11 : 0xEC;
  return out;
}

// Each block's correction bytes, and all blocks' bytes taken in turns.
function interleave(data, version, level) {
  const blocks = [];
  let at = 0;
  for (const { data: count, ecc } of blocksOf(version, level)) {
    const words = data.slice(at, at += count);
    blocks.push({ words, ecc: correction(words, ecc) });
  }
  const out = [], longest = Math.max(...blocks.map(b => b.words.length));
  for (let i = 0; i < longest; i++) for (const b of blocks) if (i < b.words.length) out.push(b.words[i]);
  for (let i = 0; i < LEVELS[level].ecc[version - 1]; i++) for (const b of blocks) out.push(b.ecc[i]);
  return out;
}
function correction(words, count) {
  let divisor = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array(divisor.length + 1).fill(0);
    divisor.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); });
    divisor = next;
  }
  const rem = new Uint8Array(count);
  for (const w of words) {
    const lead = w ^ rem[0];
    rem.copyWithin(0, 1);
    rem[count - 1] = 0;
    for (let i = 0; i < count; i++) rem[i] ^= mul(divisor[i + 1], lead);
  }
  return rem;
}

// How hard a code is to read, to choose its mask: long runs, 2x2 blocks, things that look like a corner square,
// and too much dark or light.
function penalty(dark, n) {
  let score = 0, count = 0;
  const look = [1, 0, 1, 1, 1, 0, 1];
  for (const at of [(i, j) => dark[i * n + j], (i, j) => dark[j * n + i]])
    for (let i = 0; i < n; i++) {
      for (let j = 0, run = 0; j < n; j++) {
        run = j && at(i, j) === at(i, j - 1) ? run + 1 : 1;
        if (run === 5) score += 3; else if (run > 5) score++;
      }
      for (let j = 0; j + 7 <= n; j++) {
        if (!look.every((v, k) => at(i, j + k) === v)) continue;
        const clear = from => [0, 1, 2, 3].every(k => from + k < 0 || from + k >= n || !at(i, from + k));
        if (clear(j - 4)) score += 40;
        if (clear(j + 7)) score += 40;
      }
    }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = dark[y * n + x];
    count += v;
    if (x && y && v === dark[y * n + x - 1] && v === dark[(y - 1) * n + x] && v === dark[(y - 1) * n + x - 1]) score += 3;
  }
  return score + 10 * Math.floor(Math.abs(count * 20 - n * n * 10) / (n * n));
}

// The code as a picture, with the light border readers need. Always dark on light, whatever the theme.
export function qrSvg(text, level) {
  const { size, dark } = encode(text, level);
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!dark[y * size + x]) continue;
    let w = 1;
    while (x + w < size && dark[y * size + x + w]) w++;
    path += `M${x} ${y}h${w}v1h-${w}z`;
    x += w;
  }
  const all = size + 8;
  return `<svg viewBox="-4 -4 ${all} ${all}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#fff" d="M-4-4h${all}v${all}h-${all}z"/><path fill="#1d2233" d="${path}"/></svg>`;
}
