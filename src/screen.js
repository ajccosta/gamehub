// Full screen for every game. Uses the Fullscreen API where there is one; iPhones don't have it for
// pages, so there we hide the hub's chrome instead and let the game take the whole window.
//
// A game with `stageFullscreen` (games/index.js) gets only its stage on the screen: the API is asked
// for #stage, and styles.css (`body.stage-only`) hides the hub around it, so both ways look the same.
// Nothing moves in the DOM: a game running in a frame would reload.

import { t, onLanguage } from "./i18n.js";

// `doc` and `wait` are for the test, which has no browser.
export function makeScreen(doc, wait = 600) {
  const root = doc.documentElement, body = doc.body, stage = doc.getElementById("stage");
  const native = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const current = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
  const immersive = () => body.classList.contains("immersive");
  const isFullscreen = () => !!current() || immersive();
  // The stage itself, or something in it (a game's frame can ask for full screen too).
  const onStage = () => current() ? stage.contains(current()) : immersive() && !!option;
  let option = null; // the `stageFullscreen` of the game last asked for, null for the whole page
  let timer = null;  // still waiting to see whether the browser goes full screen

  // Full screen elements stack, so leave until none that `which` picks is left.
  async function leave(which = () => true) {
    clearTimeout(timer);
    body.classList.remove("immersive");
    try {
      for (let i = 0; i < 4 && current() && which(); i++) await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    } catch {}
    sync();
  }

  // Enters or leaves. `game` is the stageFullscreen of the game on screen, null for the whole page.
  function toggle(game = null) {
    if (isFullscreen()) return leave();
    clearTimeout(timer);
    option = game;
    if (native) {
      const at = option ? stage : root;
      // Some embedded or locked-down browsers neither enter full screen nor reject: check shortly after.
      const req = (at.requestFullscreen || at.webkitRequestFullscreen).call(at, { navigationUI: "hide" });
      if (req && req.catch) req.catch(() => {});
      timer = setTimeout(() => { if (!current()) body.classList.add("immersive"); sync(); }, wait);
    } else body.classList.add("immersive");
    sync();
  }

  // The hub says what may have the screen to itself now, as toggle's `game`. With null (a result to
  // show, back in the lobby) a full screen stage gives way, since it would hide the hub.
  function holdStage(game) {
    if (game || !option && !onStage()) return;
    const was = onStage();
    option = null;
    clearTimeout(timer);
    if (was) leave(() => stage.contains(current()));
  }

  function sync() {
    if (current()) {
      clearTimeout(timer);
      body.classList.remove("immersive");
    }
    const on = isFullscreen(), only = onStage(), was = body.classList.contains("stage-only");
    body.classList.toggle("fullscreen", on);
    body.classList.toggle("stage-only", only);
    stage.style.setProperty("--fs-exit-top", only && option && option.exitTop || "0px");
    const b = doc.getElementById("fullscreen");
    b.setAttribute("aria-pressed", on);
    b.title = b.ariaLabel = on ? t("Exit full screen") : t("Full screen");
    // The button took the keyboard from a game in a frame: give it back.
    const frame = only !== was && stage.querySelector("iframe");
    if (frame) frame.focus();
  }
  function changed() {
    // The stage can get there after its game has gone (see holdStage).
    if (current() === stage && !option) leave(); else sync();
  }
  doc.addEventListener("fullscreenchange", changed);
  doc.addEventListener("webkitfullscreenchange", changed);
  onLanguage(sync);

  return { isFullscreen, toggle, holdStage };
}

export const { isFullscreen, toggle: toggleFullscreen, holdStage } = typeof document === "undefined" ? {} : makeScreen(document);
