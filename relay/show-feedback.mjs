// Prints players' notes for relay/deploy-matchmaker.sh --feedback: the server's file on stdin, newest last.
//   node relay/show-feedback.mjs [days]
// Strangers wrote them, so nothing is trusted, even in the file: every part is checked or cleaned again,
// which leaves no escape sequence for the terminal to obey, and each line of a note, cut to fit the terminal, starts with a bar, so
// a note can't pass for another one or for this command's own output.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { KINDS, clean, oneLine, isDay, dayOf } from "../src/feedback-rules.js";

// Cuts a line into pieces that take at most width columns, between words where it can. Letters that may be
// drawn double (from Hangul on: Chinese, emoji…) count as two.
function wrap(line, width) {
  const out = [];
  let piece = "", wide = 0;
  for (const c of line) {
    const w = c.codePointAt(0) >= 0x1100 ? 2 : 1;
    if (wide + w > width) {
      const cut = piece.lastIndexOf(" ") + 1 || piece.length;
      out.push(piece.slice(0, cut).trimEnd());
      piece = piece.slice(cut);
      wide = [...piece].reduce((n, x) => n + (x.codePointAt(0) >= 0x1100 ? 2 : 1), 0);
    }
    piece += c; wide += w;
  }
  return [...out, piece];
}

export function show(file, days, now = Date.now(), columns = 80) {
  const from = dayOf(now - days * 864e5), out = [], word = v => typeof v === "string" && /^[\w-]{1,24}$/.test(v) ? v : "?";
  let count = 0, odd = 0;
  for (const l of file.split("\n").filter(Boolean)) {
    let n = null;
    try { n = JSON.parse(l); } catch {}
    if (!n || !isDay(n.day) || typeof n.text !== "string") { odd++; continue; }
    if (n.day < from) continue;
    count++;
    const kind = KINDS.find(k => k.id === n.kind);
    out.push("", [n.day, kind ? kind.name : "?", n.game === undefined ? "the hub" : word(n.game), word(n.lang)].join(" · ")
      + (n.about === undefined ? "" : ` · about the note "${word(n.about)}"`)
      + (typeof n.name === "string" ? ` · signed "${oneLine(n.name).slice(0, 40)}"` : ""),
      ...clean(n.text).split("\n").flatMap(t => wrap(t, Math.max(10, Math.min(columns, 100) - 5))).map(t => "  | " + t));
  }
  out.unshift(`${count} ${count === 1 ? "note" : "notes"} in the last ${days} days`);
  if (odd) out.push("", `${odd} broken lines left out`);
  return out.join("\n") + "\n";
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.stdout.write(show(readFileSync(0, "utf8"), Math.min(3650, Number(process.argv[2]) || 180), Date.now(), process.stdout.columns));
