// The page private/index.html: type a password to open a private game, then play it. The password
// itself isn't kept, only a key made from it (crypt.js), so the device opens the game by itself later.
// Only GitHub can tell whether a password is right, by taking or refusing the token it gives.
import { el, store } from "../utils.js";
import { idbGet, idbSet } from "../idb.js";
import { t, msg, tr, setLanguage } from "../i18n.js";
import { LOCKED } from "./locked.js";
import { keyFor, tokenFrom } from "./crypt.js";
import { install, installed, uninstall } from "./package.js";

const box = document.getElementById("private");
const works = "serviceWorker" in navigator && "caches" in window && "DecompressionStream" in window && !!crypto.subtle;
const keyName = id => "private-key-" + id;
let games = [], busy = null, said = null;

// While unlocking, and for a game that was already open here.
const WRONG = msg("That's not the password."), CHANGED = msg("This game's password was changed. Ask for the new one.");
const PROBLEMS = {
  busy: msg("Too many tries. Wait a few minutes, then try again."),
  offline: msg("The game couldn't be downloaded. Check your connection and try again."),
};

async function known() {
  const found = await Promise.all(LOCKED.map(async entry => ({ entry, key: await idbGet(keyName(entry.id), null), have: await installed(entry.id) })));
  return found.filter(g => g.key && g.have);
}
async function get(entry, key) {
  try { return await install(entry, await tokenFrom(entry, key), location.href); }
  catch (e) { console.error(e); return { problem: "offline" }; }
}
const working = text => { busy = text; said = null; draw(); };
const stop = text => { busy = null; said = text; draw(); };

async function unlock(password) {
  if (!password.trim()) return;
  working(msg("Checking the password…"));
  const key = await keyFor(password);
  let problem = null;
  for (const entry of LOCKED) {
    const got = await get(entry, key);
    if (got.start) { await idbSet(keyName(entry.id), key); return enter(entry, got); }
    if (got.problem !== "refused") problem = got.problem;
  }
  stop(problem ? PROBLEMS[problem] : WRONG);
}
// A game that was opened here before: the copy on this device does when GitHub can't be reached.
async function play({ entry, key, have }) {
  working(msg("Getting the game…"));
  const got = await get(entry, key);
  if (got.problem !== "refused") return enter(entry, got.start ? got : have);
  await forget(entry.id);
  stop(CHANGED);
}
async function enter(entry, { start }) {
  await navigator.serviceWorker.register("sw.js");
  await navigator.serviceWorker.ready;
  location.assign(`${entry.id}/${start}${location.search}`);
}
async function forget(id) {
  await idbSet(keyName(id), null);
  await uninstall(id);
  games = games.filter(g => g.entry.id !== id);
}

function draw() {
  const button = (text, cls, run) => {
    const b = el("button", cls, text);
    b.type = "button"; b.disabled = !!busy; b.onclick = run;
    return b;
  };
  const typed = box.querySelector("input")?.value ?? "";
  const list = el("ul", "private-list");
  for (const g of games) {
    const row = el("li", "row");
    row.append(el("strong", null, g.have.name), button(t("Play"), "small", () => play(g)),
      button(t("Forget on this device"), "ghost small", () => forget(g.entry.id).then(draw)));
    list.append(row);
  }
  const form = el("form", "field"), label = el("label", null, t("Password")), input = el("input"), row = el("div", "row"), submit = button(t("Open"), "", null);
  input.id = label.htmlFor = "password";
  Object.assign(input, { value: typed, autocomplete: "off", autocapitalize: "none", spellcheck: false, disabled: !!busy });
  submit.type = "submit";
  form.onsubmit = e => { e.preventDefault(); unlock(input.value); };
  row.append(input, submit); form.append(label, row);
  const note = el("p", busy || !said ? "note" : "error", busy || said ? tr(busy || said) : t("The game is downloaded to this device once the password is right."));
  note.setAttribute("role", "status");
  box.replaceChildren(el("h2", null, t("Private games")), ...(games.length ? [list] : []),
    ...(works ? [form, note] : [el("p", "error", t("This browser can't open private games. Try a normal window, not a private one, or a newer browser."))]));
}

let prefs = {};
try { prefs = JSON.parse(store.get("gh-prefs")) || {}; } catch { /* none kept */ }
if (["light", "dark"].includes(prefs.theme)) document.documentElement.dataset.theme = prefs.theme;
await setLanguage(prefs.language || "auto");
document.getElementById("back").textContent = t("Back to Game Hub");
if (works) games = await known();
draw();
// An invitation (…/private/?join=CODE, from inside a game) goes straight in on a device that has the game.
if (location.search && games.length === 1) play(games[0]);
