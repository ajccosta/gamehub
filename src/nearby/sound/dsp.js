// The signal processing under modem.js: a Fourier transform and the sweep that marks where a frame begins.
export function fft(re, im, back = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, w = turns(len);
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const c = w.cos[k], s = back ? w.sin[k] : -w.sin[k], a = i + k, b = a + half;
      const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
  if (back) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
const tables = new Map();
function turns(len) {
  if (!tables.has(len)) tables.set(len, {
    cos: Float64Array.from({ length: len / 2 }, (_, k) => Math.cos(2 * Math.PI * k / len)),
    sin: Float64Array.from({ length: len / 2 }, (_, k) => Math.sin(2 * Math.PI * k / len)),
  });
  return tables.get(len);
}
// How strongly pitches low, low + 1... (`count` of them) sound in blocks of n samples, as [re, im, re, im...]. Two transforms
// whatever n is (Bluestein's trick), where one pitch at a time would keep a phone busy.
export function makePitches(n, low, count) {
  const size = powerOf2(n + count), turn = i => Math.PI * (i * i % (2 * n)) / n, cre = new Float64Array(size), cim = new Float64Array(size);
  for (let i = 0; i < count; i++) { cre[i] = Math.cos(turn(i)); cim[i] = Math.sin(turn(i)); }
  for (let i = 1; i < n; i++) { cre[size - i] = Math.cos(turn(i)); cim[size - i] = Math.sin(turn(i)); }
  fft(cre, cim);
  const pre = Float64Array.from({ length: 2 * n }, (_, j) => { const i = j >> 1, a = -2 * Math.PI * (low * i % n) / n - turn(i); return j & 1 ? Math.sin(a) : Math.cos(a); });
  return get => {
    const re = new Float64Array(size), im = new Float64Array(size), out = new Float64Array(2 * count);
    for (let i = 0; i < n; i++) { const v = get(i); re[i] = v * pre[2 * i]; im[i] = v * pre[2 * i + 1]; }
    fft(re, im);
    for (let i = 0; i < size; i++) { const a = re[i], b = im[i]; re[i] = a * cre[i] - b * cim[i]; im[i] = a * cim[i] + b * cre[i]; }
    fft(re, im, true);
    for (let k = 0; k < count; k++) { const c = Math.cos(turn(k)), d = -Math.sin(turn(k)); out[2 * k] = re[k] * c - im[k] * d; out[2 * k + 1] = re[k] * d + im[k] * c; }
    return out;
  };
}
export const powerOf2 = n => 2 ** Math.ceil(Math.log2(n));

// A smooth rise over `n` samples: sound that starts at once clicks.
export const rise = (i, n) => i >= n ? 1 : .5 - .5 * Math.cos(Math.PI * (i + .5) / n);

// A tone sliding from lo to hi (Hz): it stands out from noise, and its place is exact even in an echoing room.
export function sweep(rate, lo, hi, seconds) {
  const n = Math.round(rate * seconds), edge = Math.round(n * .1);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = i / rate;
    return Math.sin(2 * Math.PI * (lo * t + (hi - lo) * t * t / 2 / seconds)) * rise(i, edge) * rise(n - 1 - i, edge);
  });
}

// Finds `mark` in a stream: push(samples, found) calls found(how strongly it starts at each place, the first place,
// what that is when there's nothing), many places at a time.
export function makeFinder(mark) {
  const size = powerOf2(mark.length + 1024), hop = size - mark.length, mre = new Float64Array(size), mim = new Float64Array(size), keep = size - hop;
  mre.set(mark); fft(mre, mim);
  const ring = new Float64Array(size), floors = [];
  let filled = 0, at = -keep;                  // `at`: the place in the stream of ring[0]
  return {
    push(samples, found) {
      for (const v of samples) {
        ring[keep + filled++] = v;
        if (filled < hop) continue;
        const re = Float64Array.from(ring), im = new Float64Array(size);
        fft(re, im);
        // Times the mark's conjugate, positive frequencies only: the size of the result is then the match, whatever its phase.
        for (let i = 0; i < size; i++) {
          const a = re[i], b = im[i], k = i < size / 2 ? 2 : 0;
          re[i] = k * (a * mre[i] + b * mim[i]); im[i] = k * (b * mre[i] - a * mim[i]);
        }
        fft(re, im, true);
        const first = 1, match = new Float64Array(hop);   // the places whose mark is all in by now
        for (let i = 0; i < hop; i++) match[i] = Math.hypot(re[first + i], im[first + i]);
        const usual = Float64Array.from(match).sort()[hop >> 1];
        floors.push(usual);
        if (floors.length > 12) floors.shift();
        // The lower of now and lately: after our own loud voice, a faint answer mustn't be held to its measure.
        found(match, at + first, Math.min(usual, Float64Array.from(floors).sort()[floors.length >> 1]));
        ring.copyWithin(0, hop);
        at += hop; filled = 0;
      }
    },
  };
}
