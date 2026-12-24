// The Android app (android/): the hub's files in a WebView, served under the site's own address. All
// that differs between the app and the site is here; the rest of the hub only calls these functions,
// which do nothing special in a browser.
//
// The app offers `GameHubApp` (android/java/…/Bridge.java) and calls back on `window.hubApp`.
import { el } from "./utils.js";
import { t, tr, msg, onLanguage } from "./i18n.js";
import { invitationIn } from "./invite.js";

const native = globalThis.GameHubApp || null;
export const inApp = !!native;

// Where the APK comes from: the newest release of this repository. A release counts when its tag gives
// the version (`tag`) and it has the file; until there is one, the site doesn't offer the app.
export const APP = {
  id: "com.ajccosta.gamehub",
  latest: "https://api.github.com/repos/ajccosta/gamehub/releases/latest",
  tag: /^android-(\d+)$/,
  file: "gamehub.apk",
  from: "https://github.com/ajccosta/gamehub/releases/download/",
};

// GitHub's answer for a release -> {version, url}, or null when it isn't one of the app.
export function readRelease(json) {
  const version = json && APP.tag.exec(json.tag_name), file = json && (json.assets || []).find(a => a.name === APP.file);
  return version && file && String(file.browser_download_url).startsWith(APP.from)
    ? { version: +version[1], url: file.browser_download_url } : null;
}

// What to offer about the app -> {title, note, button, url, room?}, or null. `have` is the installed
// version (null in a browser), `room` the code of an invite link the page was opened with.
export function offerFor({ have, android, release, room }) {
  if (!release) return null;
  if (have !== null) return release.version > have
    ? { title: msg("A new version is ready"), note: msg("Your browser downloads it; open the file to update."), button: msg("Get the update"), url: release.url } : null;
  return android ? { title: msg("Get the Android app"), note: msg("Every game in one app. Against the computer or on one phone, it works offline."),
    button: msg("Download"), url: release.url, ...(room && { room }) } : null;
}

// A link that opens the app at `hash` (a room's code), or comes back to `page` where it isn't installed.
export const appLink = (hash, page) => `intent://open?go=${encodeURIComponent(hash)}#Intent;scheme=gamehub;package=${APP.id};S.browser_fallback_url=${encodeURIComponent(page)};end`;

// A link the app was opened with -> {signIn: {token, state, error}}, {hash}, or null. They are the
// site's own links (a room, a shared game, a game's invitation, signin.html) or gamehub://signin?… and gamehub://open?go=….
export function readLink(link) {
  let u; try { u = new URL(link); } catch { return null; }
  const own = u.protocol === "gamehub:";
  if (own ? u.host === "signin" : u.pathname.endsWith("/signin.html")) {
    const got = new URLSearchParams(own ? u.search : u.hash.slice(1));
    return { signIn: { token: got.get("id_token"), state: got.get("state"), error: got.get("error") } };
  }
  const hash = own ? u.searchParams.get("go") : invitationIn(link) || u.hash.slice(1);
  return hash ? { hash } : null;
}

// Signing in happens in the phone's browser: Google doesn't allow it inside an app's own web view.
// signin.html knows by this mark on the request that its answer goes to the app.
export const signInMark = inApp ? "app." : "";
// Opens a page in the phone's browser. False outside the app, where the caller does it its own way.
export function openOutside(url) {
  if (native) native.open(url);
  return inApp;
}

// Android's web view has no screen wake lock; the app keeps the screen on itself.
if (native && !("wakeLock" in navigator)) Object.defineProperty(navigator, "wakeLock", { value: {
  async request() {
    native.awake(true);
    return Object.assign(new EventTarget(), { async release() { native.awake(false); this.dispatchEvent(new Event("release")); } });
  },
} });

// Puts a picture file in the phone's gallery (save.js): a web view has no downloads. False if it couldn't.
export async function savePicture(file) {
  if (!native || !native.picture) return false;
  const url = await new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(r.result); r.onerror = fail;
    r.readAsDataURL(file);
  });
  return native.picture(file.name, url.slice(url.indexOf(",") + 1));
}

// Whether the player is in a room (keepAwake in net.js). The app keeps it connected while it's off the screen.
let room = false;
export function inRoom(on) {
  room = on;
  if (native) native.room(on);
}

// The first step of `steps` ([is it open?, close it]) that applies runs. False when there's none left.
export function stepBack(steps) {
  const step = steps.find(([open]) => open());
  if (step) step[1]();
  return !!step;
}

// Joins the page and the app. `back` is what the back button undoes, nearest first (stepBack);
// `signIn(answer)` and `open(hash)` take the links the app is opened with.
export function startApp({ back, signIn, open }) {
  if (!native) return;
  window.hubApp = {
    back: () => stepBack(back),
    link(url) {
      const to = readLink(url);
      if (to && to.signIn) signIn(to.signIn);
      else if (to) open(to.hash);
    },
  };
  // The bars around the page take its colour.
  const paint = () => native.paint(getComputedStyle(document.body).backgroundColor);
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paint);
  paint();
  if (!room) native.room(false);  // after a restart of the page
  native.ready();
}

// Fills `card` on the home screen: the app for Android browsers, a newer version inside the app.
export async function offerApp(card, room) {
  const android = /Android/.test(navigator.userAgent);
  if (!inApp && !android) return;
  let release = null;
  try { release = readRelease(await (await fetch(APP.latest, { signal: AbortSignal.timeout(8000) })).json()); } catch {}
  const o = offerFor({ have: native ? native.version() : null, android, release, room });
  card.hidden = !o;
  if (!o) return;
  const draw = () => {
    const icon = el("img"), text = el("div"), get = el("button", "small", tr(o.button));
    icon.src = "icon.svg"; icon.alt = "";
    get.type = "button";
    get.onclick = () => openOutside(o.url) || location.assign(o.url);
    text.append(el("b", null, tr(o.title)), el("p", "note", tr(o.note)));
    card.replaceChildren(icon, text, get);
    if (!o.room) return;
    const go = el("button", "ghost small", t("Open this room in the app"));
    go.type = "button";
    go.onclick = () => location.assign(appLink(o.room, location.href));
    card.append(go);
  };
  onLanguage(draw);
  draw();
}
