// Protection against errors, on bits: a checksum says whether a block arrived whole, a convolutional code (the
// one of space probes and early Wi-Fi: every bit sent as two, each mixing seven) mends what noise broke.
const TAIL = 6, STATES = 64, MIXES = [0o133, 0o171];
const parity = v => { v ^= v >> 4; v ^= v >> 2; return (v ^ v >> 1) & 1; };
const OUT = MIXES.map(mix => Uint8Array.from({ length: 2 * STATES }, (_, v) => parity((v & mix) & 15 ^ (v & mix) >> 4)));

export function crc(bytes, bits) {
  const poly = { 8: 0x07, 16: 0x1021 }[bits], top = 1 << bits - 1, all = 2 ** bits - 1;
  let c = all;
  for (const b of bytes) {
    c ^= b << bits - 8;
    for (let i = 0; i < 8; i++) c = (c & top ? c << 1 ^ poly : c << 1) & all;
  }
  return c;
}
// Bytes and their checksum -> the bits to send.
export function protect(bytes, check) {
  const sum = crc(bytes, check), all = check === 8 ? [...bytes, sum] : [...bytes, sum >> 8, sum & 255], out = [];
  let past = 0;
  const put = bit => { const v = bit << 6 | past; out.push(OUT[0][v], OUT[1][v]); past = v >> 1; };
  for (const b of all) for (let i = 7; i >= 0; i--) put(b >> i & 1);
  for (let i = 0; i < TAIL; i++) put(0);
  return out;
}
export const protectedBits = (length, check) => 2 * (8 * length + check + TAIL);

// The likeliest bytes behind `soft`, how sure each bit is (above 0: a one), or null when the checksum says no.
export function recover(soft, length, check) {
  const steps = soft.length / 2, from = new Uint8Array(steps * STATES);
  let best = new Float64Array(STATES).fill(-Infinity), next = new Float64Array(STATES);
  best[0] = 0;
  for (let t = 0; t < steps; t++) {
    const a = soft[2 * t], b = soft[2 * t + 1];
    for (let s = 0; s < STATES; s++) {
      // State s was reached with bit s>>5 from one of two states that differ in the bit that fell out.
      const bit = s >> 5, p0 = (s << 1) & 63, p1 = p0 | 1, v0 = bit << 6 | p0, v1 = bit << 6 | p1;
      const m0 = best[p0] + (OUT[0][v0] ? a : -a) + (OUT[1][v0] ? b : -b), m1 = best[p1] + (OUT[0][v1] ? a : -a) + (OUT[1][v1] ? b : -b);
      if (m1 > m0) { next[s] = m1; from[t * STATES + s] = 1; } else next[s] = m0;
    }
    [best, next] = [next, best];
  }
  const all = new Uint8Array(length + check / 8);
  for (let t = steps - 1, s = 0; t >= 0; t--) {
    if (t < 8 * all.length) all[t >> 3] |= (s >> 5) << 7 - (t & 7);
    s = (s << 1) & 63 | from[t * STATES + s];
  }
  const bytes = all.slice(0, length), sum = check === 8 ? all[length] : all[length] << 8 | all[length + 1];
  return crc(bytes, check) === sum ? bytes : null;
}

// Neighbouring bits go far apart in time and pitch, so that a knock on the table or a pitch the speaker can't
// make spoils a few here and there. A block shorter than its room is said again until that's full.
const gcd = (a, b) => b ? gcd(b, a % b) : a;
function places(room) {
  let step = Math.max(1, Math.round(room * .618));
  while (gcd(step, room) > 1) step++;
  return i => i * step % room;
}
function* flips() { let x = 0x5eed; for (;;) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; yield x >>> 7 & 1; } }   // so that sameness doesn't ring
export function spread(bits, room) {
  const out = new Uint8Array(room), to = places(room), flip = flips();
  for (let i = 0; i < room; i++) out[to(i)] = bits[i % bits.length] ^ flip.next().value;
  return out;
}
export function gather(soft, count) {
  const out = new Float64Array(count), to = places(soft.length), flip = flips();
  for (let i = 0; i < soft.length; i++) out[i % count] += flip.next().value ? -soft[to(i)] : soft[to(i)];
  return out;
}
