// What a player's note may hold, and what may be asked about the ones shown on the home page. The form
// (feedback.js), the home page's notes (tries.js, tries-owner.js), the matchmaking server (relay/feedback.cjs
// keeps the notes, relay/shown.cjs shows the approved ones) and the command that prints them
// (relay/show-feedback.mjs) all follow this file, so a new kind of note is one more entry in KINDS.
// It imports nothing: the server runs a copy of it.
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
export const isNoteId = v => typeof v === "string" && /^[a-z0-9-]{1,24}$/.test(v);
const FIELDS = {
  kind: { must: true, read: v => KINDS.some(k => k.id === v) ? v : undefined },
  text: { must: true, read: v => clean(v) || undefined },
  lang: { must: true, read: (v, known) => known.langs.includes(v) ? v : undefined },
  game: { read: (v, known) => known.games.includes(v) ? v : undefined },        // left out: the hub itself
  about: { read: v => isNoteId(v) ? v : undefined },      // the note on the home page it answers
  may: { read: v => v === "public" ? v : undefined },     // the form told them it could be shown if approved; older ones didn't
  name: { read: v => { const n = oneLine(v); return n && n.length <= MAX_NAME ? n : undefined; } },   // only if they choose to
};

// The fields servers from before there were notes on the home page don't know: sent to one, they go without.
export const NEWER = ["about", "may"];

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

// Notes on the home page. What anyone gets is {id, text, lang, game?} and nothing else: no name, day or kind.
// This reads one from the server's file or, in the hub, from the server's answer; undefined when it isn't right.
export function readShown(v, known) {
  if (!v || typeof v !== "object" || !isNoteId(v.id) || typeof v.text !== "string" || !clean(v.text) || v.text.length > MAX_TEXT || !known.langs.includes(v.lang)) return undefined;
  return { id: v.id, text: clean(v.text), lang: v.lang, ...(known.games.includes(v.game) && { game: v.game }) };
}

// What the hub's owner may ask, and what each needs beside {pid, secret, do}.
export const REQUESTS = {
  look: [],                    // what's waiting and what's shown; every other answers with this too
  approve: ["id", "text"],     // shows a waiting note, worded like this
  decline: ["id"],             // a waiting note
  edit: ["id", "text"],        // words a shown note anew
  down: ["id"],                // stops showing it
};
const ASKED = {
  pid: v => v && v.length <= 64 ? v : undefined,
  secret: v => v && v.length <= 64 ? v : undefined,
  id: v => /^[a-z0-9-]{1,64}$/.test(v) ? v : undefined,
  text: v => clean(v) && clean(v).length <= MAX_TEXT ? clean(v) : undefined,
};
// What was sent -> a new object with exactly what's needed, or null.
export function readRequest(sent) {
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
  const has = k => Object.prototype.hasOwnProperty.call(sent, k);
  if (!has("do") || typeof sent.do !== "string" || !Object.prototype.hasOwnProperty.call(REQUESTS, sent.do)) return null;
  const names = ["pid", "secret", ...REQUESTS[sent.do]], out = { do: sent.do };
  if (Object.keys(sent).length !== names.length + 1) return null;
  for (const k of names) {
    const v = has(k) && typeof sent[k] === "string" ? ASKED[k](sent[k]) : undefined;
    if (v === undefined) return null;
    out[k] = v;
  }
  return out;
}
