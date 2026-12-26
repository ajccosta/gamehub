// Saves a picture, or another file, on this device, for whatever makes one: into the gallery in the Android app,
// through the share sheet on iPhones and iPads (its "Save Image" is the only way to their photos), and
// as a download everywhere else.
import { el } from "./utils.js";
import { inApp, savePicture } from "./app.js";
import { t, tr, msg } from "./i18n.js";

// A file name out of a title: letters of any language stay, anything a file system may refuse goes.
export function fileName(title, kind = "png") {
  const name = String(title).normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${name || "picture"}.${kind}`;
}

// How a device takes a picture. iPads call themselves Macs, but only they have a touch screen.
export const wayFor = ({ app, agent, touches, share }) =>
  app ? "app" : share && (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touches > 1)) ? "share" : "download";

const WAYS = {
  app: savePicture,
  async share(file) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === "AbortError") return null; throw e; }
  },
  download(file) {
    const a = el("a"), url = URL.createObjectURL(file);
    a.href = url; a.download = file.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  },
};

// Whether this device can keep a file of this kind: the Android app only takes pictures.
export const saves = kind => !inApp || kind === "png";

// Saves a blob under a title: true when it was, false when it couldn't be, null when the player
// closed the share sheet.
export async function saveFile(blob, title, kind, type) {
  try {
    const file = new File([blob], fileName(title, kind), { type });
    const share = !!navigator.canShare && navigator.canShare({ files: [file] });
    return await WAYS[wayFor({ app: inApp, agent: navigator.userAgent, touches: navigator.maxTouchPoints, share })](file);
  } catch { return false; }
}
export const saveImage = (blob, title) => saveFile(blob, title, "png", "image/png");

// ---- Sharing ----
// Kinds that browsers refuse to share, and the one the same text goes as instead: Chrome takes no .json.
const SENT_AS = { json: ["txt", "text/plain"] };

// A file ready to be shared or saved. Made before the tap: the browser only opens its share sheet straight from
// one, and a large file takes longer than that to put together.
export function readyFile(blob, title, kind, type) {
  const [as, says] = SENT_AS[kind] || [kind, type];
  return new File([blob], fileName(title, as), { type: says });
}

// Called straight from a tap. What came of it: "shared", "closed" (they changed their mind), "saved" (this browser can't share
// it, so it was downloaded) or "failed".
export async function shareFile(file, on = navigator, keep = WAYS.download) {
  const data = { files: [file] };
  try {
    if (on.canShare && on.canShare(data)) { await on.share(data); return "shared"; }
  } catch (e) {
    // InvalidStateError: the sheet is open already.
    if (e.name === "AbortError" || e.name === "InvalidStateError") return "closed";
  }
  try { keep(file); return "saved"; } catch { return "failed"; }
}

const CAME = {
  shared: msg("Shared."),
  closed: "",
  kept: msg("Saved in this device's downloads."),
  saved: msg("This browser can't share this file, so it was saved in the downloads. To send it in WhatsApp, attach it from there as a document."),
  failed: msg("That didn't work. Try again."),
};
const NO_WAY = msg("The Android app can't share or save this file. Open Game Hub in the phone's browser to do it.");

// Share and Save for a ready file, with a line on what came of it. after(what) hears that too. `save`: other
// words for that button; `first`: which of the two leads.
export function offerFile(file, after = () => {}, { save: words = t("Save"), first = "share" } = {}) {
  const root = el("div", "offer"), line = el("p", "note");
  line.setAttribute("role", "status");
  const came = what => { line.textContent = CAME[what] && tr(CAME[what]); after(what); };
  if (saves(file.name.split(".").pop())) {
    const look = is => first === is ? "" : "ghost", share = el("button", look("share"), t("Share")), save = el("button", look("save"), words);
    share.addEventListener("click", async () => came(await shareFile(file)));
    save.addEventListener("click", () => { try { WAYS.download(file); came("kept"); } catch { came("failed"); } });
    root.append(...(first === "save" ? [save, share] : [share, save]));
  } else line.textContent = tr(NO_WAY);
  root.append(line);
  return root;
}
