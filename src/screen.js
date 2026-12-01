// Full screen for every game. Uses the Fullscreen API where there is one; iPhones don't have it for
// pages, so there we hide the hub's chrome instead and let the game take the whole window.
import { $ } from "./utils.js";

const root = document.documentElement;
const native = !!(root.requestFullscreen || root.webkitRequestFullscreen);
const current = () => document.fullscreenElement || document.webkitFullscreenElement;

export function isFullscreen() { return !!current() || document.body.classList.contains("immersive"); }

export async function toggleFullscreen() {
  if (isFullscreen()) {
    document.body.classList.remove("immersive");
    if (current()) try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {}
  } else if (native) {
    // Some embedded or locked-down browsers neither enter full screen nor reject: check shortly after.
    const req = (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: "hide" });
    if (req && req.catch) req.catch(() => {});
    setTimeout(() => { if (!current()) document.body.classList.add("immersive"); sync(); }, 600);
  } else document.body.classList.add("immersive");
  sync();
}

function sync() {
  const on = isFullscreen();
  document.body.classList.toggle("fullscreen", on);
  const b = $("fullscreen");
  b.setAttribute("aria-pressed", on);
  b.title = b.ariaLabel = on ? "Exit full screen" : "Full screen";
}
document.addEventListener("fullscreenchange", sync);
document.addEventListener("webkitfullscreenchange", sync);
