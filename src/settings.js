// Game settings are declared by each game as a list of entries (see games/index.js); these read them.
export function readSettings(defs, st = {}) {
  const out = {};
  for (const d of defs) {
    const v = Number(st[d.key]);
    out[d.key] = d.options(2).some(([k]) => k === v) ? v : d.first ? d.first(Math.random()) : d.def;
  }
  return out;
}
// `g` is the game being played, for a setting whose value changes during it.
export function describeSettings(defs, st, n, g) {
  return defs.filter(d => !d.hidden || !d.hidden(st)).map(d => d.summary(st[d.key], n, st, g)).filter(Boolean).join(" · ");
}
