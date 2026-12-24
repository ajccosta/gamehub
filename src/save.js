// Saves a picture, or another file, on this device, for whatever makes one: into the gallery in the Android app,
// through the share sheet on iPhones and iPads (its "Save Image" is the only way to their photos), and
// as a download everywhere else.
import { el } from "./utils.js";
import { inApp, savePicture } from "./app.js";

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
