// What a player's note may hold. The form (feedback.js), the matchmaking server that keeps the notes
// (relay/feedback.cjs) and the command that prints them (relay/show-feedback.mjs) all follow this file, so
// a new kind of note is one more entry in KINDS. It imports nothing: the server runs a copy of it.
export const KINDS = [
  { id: "idea", name: "Idea" },
  { id: "problem", name: "Problem" },
  { id: "other", name: "Something else" },
];
export const MAX_TEXT = 1000, MAX_NAME = 16;
export const KEEP_DAYS = 180;   // then a note is deleted

// Text that can only ever be text: no control characters (so no terminal escapes), nothing invisible that
// reorders or hides what's around it, no half characters. The joiners emoji and some scripts need stay.
const ODD = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/gu;
export const oneLine = s => s.replace(/[\s\u2028\u2029]+/g, " ").replace(ODD, "").trim();
export const clean = s => s.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/\t/g, " ")
  .split("\n").map(l => l.replace(ODD, "").trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();

// Each field of a note: must says it can't be left out, read(value, known) gives what is kept, or
// undefined to refuse the note. known: {games, langs}, the ids there are.
const FIELDS = {
  kind: { must: true, read: v => KINDS.some(k => k.id === v) ? v : undefined },
  text: { must: true, read: v => clean(v) || undefined },
  lang: { must: true, read: (v, known) => known.langs.includes(v) ? v : undefined },
  game: { read: (v, known) => known.games.includes(v) ? v : undefined },        // left out: the hub itself
  name: { read: v => { const n = oneLine(v); return n && n.length <= MAX_NAME ? n : undefined; } },   // only if they choose to
};

// Reads what someone sent -> {note}, a new object with only the fields above, or {error}: "shape", "long"
// or "game" (one this server doesn't know). Anything not exactly as expected is refused, never repaired.
export function readNote(sent, known) {
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return { error: "shape" };
  const names = Object.keys(FIELDS);
  if (Object.keys(sent).some(k => !names.includes(k))) return { error: "shape" };
  const note = {};
  for (const name of names) {
    if (!Object.prototype.hasOwnProperty.call(sent, name)) {
      if (FIELDS[name].must) return { error: "shape" };
      continue;
    }
    const v = typeof sent[name] === "string" ? FIELDS[name].read(sent[name], known) : undefined;
    if (v === undefined) return { error: name === "game" && typeof sent.game === "string" ? "game" : "shape" };
    note[name] = v;
  }
  return note.text.length > MAX_TEXT ? { error: "long" } : { note };
}

// Days are "2026-12-24", in UTC. A note carries only the day it came.
export const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
export const isDay = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s);
export const firstKept = ms => dayOf(ms - KEEP_DAYS * 864e5);   // notes from before this day are deleted
