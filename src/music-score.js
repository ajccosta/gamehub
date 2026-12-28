// Which part of a game's music plays when, without any sound in it: a plain walk over the game's table
// (src/music.js documents the table and plays what this decides).

// Where things are in a packed file (tools/music.mjs), in seconds: the middle of the knock that marks the
// start, the first part, how long a part's end rings on after it, and the room from one part to the next.
export const MARK = .05, LEAD = .25, RING = .06, GAP = .25;

export const barOf = m => 60 / m.bpm * (m.beats || 4);

// Each part's start in the file, from the file's own start, and its length.
export function layout(m) {
  const out = {}, bar = barOf(m);
  let at = LEAD;
  for (const [id, p] of Object.entries(m.parts)) {
    out[id] = { at, len: p.bars * bar };
    at += p.bars * bar + GAP;
  }
  return out;
}

// The part to go to from `part` when the game asks for `want`: `want` itself, or the way there.
export const towards = (m, part, want) => part === want ? want : m.parts[part].by || want;

// When a part begun at `now` ({part, bar: the bar it started from, at: when}) has played to its end.
export const endOf = (m, now) => now.at + (m.parts[now.part].bars - now.bar) * barOf(m);

// What comes after `now`, `want` being what the game asks for and `t` the earliest it can still start:
// {part, bar, at}. A part that's still wanted plays to its end and round again. Another takes over at the
// next bar the part gives way at, from the same chord on: the tune comes round every `phrase` bars.
export function after(m, now, want, t) {
  const bar = barOf(m), p = m.parts[now.part], to = towards(m, now.part, want);
  if (to === now.part) return { part: to, bar: 0, at: endOf(m, now) };
  const every = p.every || 1;
  let k = now.bar + Math.max(1, Math.ceil((t - now.at) / bar - 1e-6));
  k = Math.min(p.bars, Math.ceil(k / every) * every);
  return { part: to, bar: k % (m.phrase || p.bars) % m.parts[to].bars, at: now.at + (k - now.bar) * bar };
}
