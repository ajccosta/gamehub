// A recording as a file somebody can keep or send, opened again in any hub: JSON, gzipped,
// {gamehub: "recording", v, gameId, at, parts} with the log's parts as they are (log.js). What comes back
// from a file isn't trusted: only its shape is read here, and only replay.html, which runs no script
// but its own, ever draws it.
import { gameById, GAMES } from "../games/index.js";
import { zip, unzip, canZip } from "./zip.js";
import { recordable, versionOf } from "./recorder.js";

export const KIND = "gamehub", MAX = 12_000_000;   // the file's ending, and its largest size (bytes)

// Only a game played to its end: a log holds the states as they were sent, with everybody's cards, and
// those are nobody else's business while a game may still be going on.
export async function pack(card, parts) {
  if (!card.over) throw new Error("not finished");
  const text = JSON.stringify({ gamehub: "recording", v: card.v, gameId: card.gameId, at: card.at, parts });
  return new Blob([canZip ? await zip(text) : text], { type: "application/octet-stream" });
}

// Back to {card, parts}. Throws when it isn't a recording; one of another version comes back as it is,
// for the player to say so.
export async function unpack(blob) {
  if (blob.size > MAX) throw new Error("too big");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const d = JSON.parse(bytes[0] === 0x1f && bytes[1] === 0x8b ? await unzip(bytes) : new TextDecoder().decode(bytes));
  if (!d || d.gamehub !== "recording" || !GAMES.some(g => g.id === d.gameId) || !recordable(gameById(d.gameId))) throw new Error("not a recording");
  if (!Array.isArray(d.parts) || !d.parts.length || !d.parts.every(p => typeof p === "string")) throw new Error("no parts");
  return { card: { v: String(d.v), gameId: d.gameId, at: Number.isFinite(d.at) ? d.at : 0, over: true }, parts: d.parts };
}
export const playable = card => card.v === versionOf(gameById(card.gameId));
