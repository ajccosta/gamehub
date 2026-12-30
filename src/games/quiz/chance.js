// Chance from a seed, the same on every device, for making questions.
export function random(seed) {
  let s = seed | 0;
  return () => {
    let t = (s = (s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// One seed out of several numbers or words.
export const mix = (...parts) => [...parts.join("|")].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261 | 0);
export const int = (rng, from, to) => from + Math.floor(rng() * (to - from + 1));
export const one = (rng, list) => list[Math.floor(rng() * list.length)];
export function shuffled(rng, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// `n` of a list in a random order, each going with those taken before it (`fits(x, taken)`).
export function some(rng, list, n, fits = () => true) {
  const out = [];
  for (const x of shuffled(rng, list)) if (out.length < n && fits(x, out)) out.push(x);
  return out;
}
