// The boxes that keep a song and bring one back: saving it as one of FORMATS, and opening a file or a song
// from this device's shelf. Whatever a file says only reaches the page as text.
import { STYLES } from "./music.js";
import { FORMATS, songTitle } from "./formats.js";
import { toData, openFile } from "./file.js";
import { shelf } from "./shelf.js";
import { el } from "../../utils.js";
import { readyFile, offerFile, saves } from "../../save.js";
import { scope, language } from "../../i18n.js";

const { t, tr } = scope("cantiga");

const press = (cls, text, f) => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", f); return b; };
const when = at => new Date(at).toLocaleString(language(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const said = () => { const p = el("p", "note"); p.setAttribute("role", "status"); return p; };

// songOf: the song as it is now. keep: puts it on the shelf, where that isn't done by itself.
// touch(off): called when the song may have changed: a file made from what it was is no longer offered.
export function saveBox(songOf, keep = null) {
  const root = el("div", "cg-box ui-scale"), row = el("div", "cg-ways"), line = said(), offer = el("div");
  let made = null, turn = 0;   // what the file on offer was made from; which press the work belongs to
  const same = () => JSON.stringify(toData(songOf()));
  const reset = () => { turn++; made = null; line.textContent = ""; offer.replaceChildren(); for (const b of row.children) b.setAttribute("aria-pressed", false); };
  const pick = async (f, b) => {
    reset();
    const mine = turn, song = songOf();
    made = same();
    b.setAttribute("aria-pressed", true);
    line.textContent = saves(f.kind) ? t("Making the file…") : tr(f.hint);
    try {
      const file = readyFile(new Blob([await f.bytes(song)], { type: f.type }), songTitle(song), f.kind, f.type);
      if (mine !== turn) return;
      line.textContent = tr(f.hint);
      offer.replaceChildren(offerFile(file, undefined, { first: "save" }));
    } catch { if (mine === turn) { reset(); line.textContent = t("That didn't work. Try again."); } }
  };
  for (const f of FORMATS) { const b = press("ghost small", tr(f.name), () => pick(f, b)); b.title = tr(f.hint); row.append(b); }
  if (keep) row.append(press("ghost small", t("Keep on this device"), () => { reset(); keep(); line.textContent = t("Kept. Start a free jam to go on writing it."); }));
  root.append(el("b", "", t("Save the song")), row, line, offer);
  reset();
  return { el: root, touch(off) {
    if (made !== null && made !== same()) reset();
    for (const b of row.children) b.disabled = !!off;
  } };
}

// key: the song being written, which isn't offered again. open(data, key): takes the chosen one.
export function openBox(key, open) {
  const root = el("div", "cg-box ui-scale"), row = el("div", "cg-ways"), line = said(), pick = el("input");
  const songs = shelf().filter(e => e.key !== key);
  pick.type = "file"; pick.hidden = true;   // no `accept`: phones would grey out a kind they don't know
  pick.addEventListener("change", async () => {
    const file = pick.files[0];
    pick.value = "";
    if (!file) return;
    line.textContent = t("Opening…");
    const { song, problem } = await openFile(file);
    line.textContent = problem || "";
    if (!song) return;
    // one this device has already is that one, not a second copy
    const data = toData(song), held = JSON.stringify(data);
    open(data, shelf().find(e => JSON.stringify(toData(e.song)) === held)?.key);
  });
  row.append(press("ghost small", t("Open a file"), () => pick.click()));
  for (const e of songs) {
    const b = press("cg-kept", "", () => open(toData(e.song), e.key));
    b.append(el("b", "", songTitle(e.song)), el("span", "", `${tr(STYLES[e.song.style].name)} · ${when(e.at)}`));
    row.append(b);
  }
  root.append(el("b", "", t("Go on with another song")), row, pick, el("p", "note", t("It takes this one's place. This device keeps the songs you write here, the last 20.")), line);
  return root;
}
