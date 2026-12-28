// What the big screen has of a session: the films it made (film.js) and the recordings the players' phones sent it
// (view.files, by way of src/parcels.js). All of it goes into one zip, made as soon as something new is here: sharing
// has to start straight from a tap. Nothing of it leaves this device by itself.
//
// A phone is believed as little as any other device: only a player's, only while it said it records (`k` in its
// live data), only so much, and only if what came is a recording. The names are made here.
import { named } from "./recorder.js";
import { isId, KINDS } from "./record.js";
import { zipEntry, zipOf } from "../../zip.js";
import { fileName, offerFile, saves } from "../../save.js";
import { el } from "../../utils.js";
import { scope, language } from "../../i18n.js";

const { t } = scope("tabletennis");
export const MOST = 30e6;               // bytes, one recording; a phone stops at a little less (record.js BIG)
const ALL = 300e6, MANY = 40;           // everything here together
const STALLED = 15000;                  // ms: one that stopped coming isn't waited for
const QUIET = 5000;                     // ms without a word from a phone: it isn't recording as far as we know

// Kept here so that it outlives the table it came to.
let list = [], zip = null, making = 0, failed = false, safe = true, sure = false, changed = () => {};
const phones = [null, null], coming = new Map();
const fresh = (o, ms) => !!o && performance.now() - o.when < ms;
const recording = () => phones.some(p => p && p.on && fresh(p, QUIET));
const arriving = () => [...coming.values()].filter(c => fresh(c, STALLED));

async function pack() {
  const mine = ++making;
  zip = null; failed = false;
  try {
    // Each file is packed once.
    const entries = await Promise.all(list.map(f => f.entry ||= zipEntry(f.name, f.blob)));
    if (mine !== making) return;
    const ids = [...new Set(list.flatMap(f => f.ids))].slice(0, 4);
    zip = new File([zipOf(entries)], fileName(named("table-tennis", ids), "zip"), { type: "application/zip" });
  } catch {
    if (mine !== making) return;
    for (const f of list) f.entry = null;
    failed = true;
  }
  changed();
}
// of: the kind of recording it is.
export function addFile(blob, what, ids, kind, of = "") {
  const title = named(what, ids);
  let name = fileName(title, kind);
  for (let n = 2; list.some(f => f.name === name); n++) name = fileName(`${title}-${n}`, kind);
  list = [...list, { name, blob, ids, film: kind !== "json", of, at: performance.now() }];
  safe = sure = false;
  pack();
  changed();
}
// They are only in this page: closing it unsaved asks first.
if (typeof addEventListener === "function") addEventListener("beforeunload", e => { if (list.length && !safe) e.preventDefault(); });
function clear() { list = []; zip = null; making++; safe = true; sure = failed = false; changed(); }

export const isRecording = (data, id) => !!data && (data.v === 1 || data.v === 2) && data.id === id && Array.isArray(data.readings) && data.readings.length > 0;

export const files = {
  takes(seat, about, size) {
    const p = phones[seat];
    return saves("zip") && !!p && p.on && !!about && Object.hasOwn(KINDS, about.kind) && isId(about.id) && about.id === p.id
      && size <= MOST && list.length < MANY && list.reduce((n, f) => n + f.blob.size, size) <= ALL;
  },
  coming(seat, about, part) {
    if (part === null) coming.delete(seat); else coming.set(seat, { part, when: performance.now() });
    changed();
  },
  async took(seat, about, blob) {
    let ok = false;
    try { ok = isRecording(JSON.parse(await blob.text()), about.id); } catch { /* not one */ }
    coming.delete(seat);
    if (ok) addFile(blob, KINDS[about.kind].file, [about.id], "json", about.kind); else changed();
    return ok;
  },
};
// The phone in `seat` spoke: its letters, and whether it has a recording going or to send.
export function heardPhone(seat, id, on) { phones[seat] = isId(id) ? { id, on: !!on, when: performance.now() } : null; }
// A whole game was recorded since then, and all of it is here: a film of it can end too.
export const finished = since => list.some(f => f.of === "whole" && f.at > since) && !recording() && !arriving().length;

// Its part of the corner of a table's screen, or of whatever the hub has on instead (view.shelf). One at a time.
export function makeFiles(corner) {
  const root = el("div", "tt-files"), lines = el("div"), row = el("div", "tt-row"), away = el("button", "ghost small"), again = el("button", "small"), fold = el("button", "ghost small tt-fold");
  let offer = null, offered = null, spoken = "";
  root.append(lines, row, fold);
  // Over a table that is being played at they are one small button until asked for (style.css).
  let open = false;
  fold.addEventListener("click", () => { open = !open; draw(); });
  away.addEventListener("click", () => { if (safe || sure) clear(); else { sure = true; draw(); } });
  again.addEventListener("click", () => { pack(); draw(); });
  const mb = n => (n / 1e6).toFixed(1);

  function draw() {
    const films = list.filter(f => f.film).length, comes = arriving();
    const said = [
      ...comes.map(c => t("A phone's recording is coming: {n}%", { n: Math.floor(c.part * 100) })),
      !comes.length && recording() && t("A phone is recording. What it records comes here by itself when the player is done."),
      list.length && t("Here now: {f} {f|film|films}, {r} {r|recording|recordings}, {mb} MB.", { f: films, r: list.length - films, mb: mb(list.reduce((n, f) => n + f.blob.size, 0)) }),
      list.length && !zip && (failed ? t("The files couldn't be put together.") : t("Putting them together…")),
    ].filter(Boolean);
    root.hidden = !said.length;
    root.classList.toggle("folded", list.length > 0 && !open);
    fold.hidden = !list.length;
    fold.textContent = open ? t("Close") : t("Recorded: {n} {n|file|files}", { n: list.length });
    if (lines.textContent !== said.join("")) lines.replaceChildren(...said.map(x => el("p", "", x)));
    // Made once for each zip (and language), so that what came of a tap stays to be read.
    if (offered !== zip || spoken !== language()) {
      if (offer) offer.remove();
      offered = zip; spoken = language();
      offer = zip && offerFile(zip, what => { if (what !== "closed" && what !== "failed") { safe = true; changed(); } }, { save: t("Download everything (.zip)"), first: "save" });
      if (offer) lines.after(offer);
    }
    const buttons = [failed && again, list.length && away].filter(Boolean);
    again.textContent = t("Try again");
    away.textContent = sure && !safe ? t("Tap again to throw it away") : safe ? t("Clear these files") : t("Throw it away");
    if (row.childElementCount !== buttons.length || buttons.some(b => b.parentNode !== row)) row.replaceChildren(...buttons);
  }
  changed = draw;
  corner.append(root);
  draw();
  const ticking = setInterval(draw, 1000);
  return { close() { clearInterval(ticking); if (changed === draw) changed = () => {}; root.remove(); } };
}
