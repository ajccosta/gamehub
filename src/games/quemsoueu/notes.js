// What a player writes down about who they may be. It stays in this tab and is never sent: a reload finds it again, and
// it belongs to one deal, so the next game starts with an empty page.
const KEY = "gh-qse-notes";

// The deal as `seat` sees it: everything but their own character, which isn't known before the end.
export const dealOf = (g, seat) => JSON.stringify([seat, g.players.map(p => p.name), g.chars.map((c, i) => i === seat ? null : c)]);

const tab = () => { try { return globalThis.sessionStorage; } catch { return null; } };   // blocked in some browsers
export function readNotes(deal, kept = tab()) {
  try { const it = JSON.parse(kept.getItem(KEY)); return it.deal === deal ? String(it.text) : ""; } catch { return ""; }
}
export function keepNotes(deal, text, kept = tab()) {
  try { kept.setItem(KEY, JSON.stringify({ deal, text })); } catch {}
}
export function dropNotes(kept = tab()) {
  try { kept.removeItem(KEY); } catch {}
}
