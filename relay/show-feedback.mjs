// Prints players' notes for relay/deploy-matchmaker.sh --feedback: the server's file on stdin, newest last.
//   node relay/show-feedback.mjs [days]
// Strangers wrote them, so nothing is trusted, even in the file: every part is checked or cleaned again,
// which leaves no escape sequence for the terminal to obey, and each line of a note starts with a bar, so
// a note can't pass for another one or for this command's own output.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { KINDS, clean, oneLine, isDay, dayOf } from "../src/feedback-rules.js";

export function show(file, days, now = Date.now()) {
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
      + (typeof n.name === "string" ? ` · signed "${oneLine(n.name).slice(0, 40)}"` : ""),
      ...clean(n.text).split("\n").map(t => "  | " + t));
  }
  out.unshift(`${count} ${count === 1 ? "note" : "notes"} in the last ${days} days`);
  if (odd) out.push("", `${odd} broken lines left out`);
  return out.join("\n") + "\n";
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.stdout.write(show(readFileSync(0, "utf8"), Math.min(3650, Number(process.argv[2]) || 180)));
