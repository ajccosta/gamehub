// Small browser helpers with no game or app state.
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
export const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(36).padStart(2, "0")).join("");
// Per tab (survives a reload, so a dropped player gets their seat back), so two tabs are two players.
export const TOKEN = (() => {
  try { return sessionStorage.getItem("gh-token") || (sessionStorage.setItem("gh-token", rand(8)), sessionStorage.getItem("gh-token")); }
  catch { return rand(8); }
})() || rand(8);
// The same in every tab: a code scanned again opens a new tab, and its player gets their seat back (host.js reseat).
export function deviceId() {
  try { return localStorage.getItem("gh-device") || (localStorage.setItem("gh-device", rand(8)), localStorage.getItem("gh-device")) || ""; }
  catch { return ""; }
}
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const newCode = (length = 5) => Array.from(crypto.getRandomValues(new Uint8Array(length)), b => CODE_CHARS[b % CODE_CHARS.length]).join("");
export const peerId = code => "gamehub-v1-" + code.toLowerCase();

export const PALETTE = ["#e8473f", "#2f7de1", "#24a865", "#f2b417", "#8e5bd8", "#f07c2a", "#17a6a6", "#e0559a", "#7a8a1f", "#5b6bd8"];
export const colorFor = i => i < PALETTE.length ? PALETTE[i] : `hsl(${Math.round((i * 137.508) % 360)} 68% 52%)`;
