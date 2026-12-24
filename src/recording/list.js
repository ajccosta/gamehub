// The "Recorded games" sheet: what's kept on this device, to watch, save or delete, and a file to open.
import { gameById } from "../games/index.js";
import { $, el } from "../utils.js";
import { t, msg, tr, who, onLanguage } from "../i18n.js";
import { onSheet, sheetOpen, closeSheet } from "../sheets.js";
import { gameIcon, confirmTap } from "../ui.js";
import { pref } from "../prefs.js";
import { shelf, KEEP } from "./recorder.js";
import { unpack } from "./file.js";
import { openPlayer, dayText, sizeText } from "./player.js";

let problem = null;

async function draw() {
  const cards = await shelf.list(), list = $("recordings-list");
  $("recordings-note").textContent = (pref("record")
    ? t("The last {n} games you play are kept here on this device, as you saw them. Nothing is sent anywhere, and chat and calls aren't part of it.", { n: KEEP })
    : t("Recordings are off, so new games aren't kept. You can turn them on in the settings."));
  $("recordings-problem").textContent = problem ? tr(problem) : "";
  $("recordings-problem").hidden = !problem;
  $("recordings-empty").hidden = cards.length > 0;
  $("recordings-clear").hidden = cards.length < 2;
  list.replaceChildren(...cards.map(entry));
}

function entry(card) {
  const game = gameById(card.gameId), li = el("li", "rec"), about = el("div", "rec-about");
  const notes = [dayText(card.at), sizeText(card.bytes), !card.over && t("not finished"), card.cut && t("only the last part")];
  about.append(el("b", null, game.name), el("span", "note", notes.filter(Boolean).join(" · ")), el("span", "note", card.seats.map(s => who(s.name)).join(", ")));
  const act = (text, f) => { const b = el("button", "ghost small", text); b.type = "button"; b.addEventListener("click", () => f(b)); return b; };
  const go = save => () => { closeSheet(); openPlayer({ card }, { save }); };
  const buttons = el("div", "row");
  buttons.append(act(t("Watch"), go(false)), act(t("Save"), go(true)),
    act(t("Delete"), b => confirmTap(b, t("Delete it? Tap again"), async () => { await shelf.remove(card.id); draw(); })));
  li.append(gameIcon(game), about, buttons);
  return li;
}

onSheet("recordings", { open() { problem = null; draw(); } });
onLanguage(() => { if (sheetOpen("recordings")) draw(); });
$("recordings-clear").addEventListener("click", e => confirmTap(e.currentTarget, t("Delete all? Tap again"), async () => { await shelf.clear(); draw(); }));
$("recordings-open").addEventListener("click", () => $("recordings-file").click());
$("recordings-file").addEventListener("change", async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try { const rec = await unpack(file); closeSheet(); openPlayer(rec); }
  catch (err) { console.warn("recording:", err); problem = msg("That file isn't a recording from the hub."); draw(); }
});
