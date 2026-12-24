// Game settings are declared by each game as a list of entries (see games/index.js); these read them.
// The option a stored or picked value stands for, whether the game's options are numbers or names: a
// dropdown and an old room may hold it as text.
export const optionOf = (opts, v) => { const o = opts.find(([k]) => String(k) === String(v)); return o && o[0]; };
export function readSettings(defs, st = {}) {
  const out = {};
  for (const d of defs) {
    const v = optionOf(d.options(2), st[d.key]);
    out[d.key] = v !== undefined ? v : d.first ? d.first(Math.random()) : d.def;
  }
  return out;
}
// `g` is the game being played, for a setting whose value changes during it.
export function describeSettings(defs, st, n, g) {
  return defs.filter(d => !d.hidden || !d.hidden(st)).map(d => d.summary(st[d.key], n, st, g)).filter(Boolean).join(" · ");
}
