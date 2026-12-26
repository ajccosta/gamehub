// A finished game as a code that fits in a link (…/#game=<code>), so it can be shared or kept and
// reviewed later on any device, with no server: {gameId, seats, history} as the review takes them,
// plus the review's analysis when it has finished (so the link shows the same ratings without
// thinking again). JSON, deflated, in URL-safe base64.
import { gameById, GAMES } from "./games/index.js";
import { reviewable } from "./ai/levels.js";
import { safeColor, tidy } from "./tidy.js";

const VERSION = 1, MAX = 400_000;   // characters of code we accept back

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
const toB64 = bytes => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64 = code => Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

export async function encodeGame({ gameId, seats, history }, entries) {
  const done = entries && entries.length && entries.every(e => e !== undefined);
  const json = JSON.stringify({ v: VERSION, g: gameId, s: seats.map(s => ({ name: s.name, color: s.color })), h: history, e: done ? entries : undefined });
  return toB64(await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw")));
}

// Back to what openReview takes ({gameId, seats, history, entries?}), or null if it isn't a game code.
export async function decodeGame(code) {
  try {
    if (!code || code.length > MAX || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
    const d = tidy(JSON.parse(new TextDecoder().decode(await pipe(fromB64(code), new DecompressionStream("deflate-raw")))));
    if (d.v !== VERSION || !GAMES.some(g => g.id === d.g) || !reviewable(gameById(d.g))) return null;
    if (!Array.isArray(d.s) || !d.h || typeof d.h.start !== "object" || !Array.isArray(d.h.steps)) return null;
    const seats = d.s.map(s => ({ name: String(s && s.name || "?").slice(0, 16), color: safeColor(s && s.color) }));
    const entries = Array.isArray(d.e) && d.e.length === d.h.steps.length ? d.e.map(entry) : null;
    return { gameId: d.g, seats, history: d.h, entries };
  } catch { return null; }
}

// One move's rating (ai/review.js reviewMove) as the review reads it: numbers and short names only.
const NUMS = ["k", "seat", "played", "best", "legal", "value", "playedValue", "loss", "depth"];
function entry(e) {
  if (!e || typeof e !== "object") return null;
  const out = { playedName: String(e.playedName ?? "").slice(0, 12), bestName: String(e.bestName ?? "").slice(0, 12) };
  for (const k of NUMS) out[k] = Number.isFinite(e[k]) ? e[k] : 0;
  return out;
}

export const gameLink = code => location.href.split("#")[0] + "#game=" + code;
export const codeInHash = () => { const m = /^#game=([A-Za-z0-9_-]+)$/.exec(location.hash); return m ? m[1] : null; };
