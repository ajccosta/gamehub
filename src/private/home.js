// A private game's place on the home screen (games.js): the password, or Play once it's open on this device,
// where the other games have "Create room". The password itself isn't kept, only a key made from it
// (crypt.js), so the device opens the game by itself later. Only GitHub can tell whether a password is
// right, by taking or refusing the token it gives.
import { $, el } from "../utils.js";
import { idbGet, idbSet } from "../idb.js";
import { t, msg, tr } from "../i18n.js";
import { state } from "../state.js";
import { PRIVATE } from "./games.js";
import { keyFor, tokenFrom } from "./crypt.js";
import { install, installed, uninstall } from "./package.js";

const BASE = new URL("../../private/", import.meta.url).href;   // the games are served under it (private/sw.js)
const works = () => "serviceWorker" in navigator && "caches" in window && "DecompressionStream" in window && !!crypto.subtle;
const keyName = lock => "private-key-" + lock.id;
let picked = null, busy = null, said = null, drawn = null;
let invite = "";   // the address's ?join=…, handed on to the game

const WRONG = msg("That's not the password."), CHANGED = msg("This game's password was changed. Ask for the new one.");
const PROBLEMS = {
  busy: msg("Too many tries. Wait a few minutes, then try again."),
  offline: msg("The game couldn't be downloaded. Check your connection and try again."),
};

// What this device has of a game it opened before: {key, have}, or null.
async function known({ lock }) {
  if (!works()) return null;
  const [key, have] = await Promise.all([idbGet(keyName(lock), null), installed(lock.id)]);
  return key && have ? { key, have } : null;
}
async function get({ lock }, key) {
  try { return await install(lock, await tokenFrom(lock, key), BASE); }
  catch (e) { console.error(e); return { problem: "offline" }; }
}
const working = text => { busy = text; said = null; draw(); };
const stop = text => { busy = null; said = text; draw(); };

async function unlock(game, password) {
  if (busy || !password.trim()) return;
  working(msg("Checking the password…"));
  const key = await keyFor(password), got = await get(game, key);
  if (!got.start) return stop(got.problem === "refused" ? WRONG : PROBLEMS[got.problem]);
  await idbSet(keyName(game.lock), key);
  return enter(game, got);
}
// The copy on this device does when GitHub can't be reached.
async function play(game, { key, have }) {
  if (busy) return;
  working(msg("Getting the game…"));
  const got = await get(game, key);
  if (got.problem !== "refused") return enter(game, got.start ? got : have);
  await forget(game);
  stop(CHANGED);
}
async function enter(game, { start }) {
  try { await serving(); } catch (e) { console.error(e); return stop(PROBLEMS.offline); }
  stop(null);
  // They may have picked something else, or gone into a room, while it downloaded.
  if (picked === game && !state.role) location.assign(`${BASE}${game.lock.id}/${start}${invite}`);
}
// Registers the worker that serves the games and waits until it does.
async function serving() {
  const reg = await navigator.serviceWorker.register(BASE + "sw.js");
  const worker = reg.active ? null : reg.waiting || reg.installing;
  if (worker) await new Promise((done, failed) => {
    const look = () => worker.state === "activated" ? done() : worker.state === "redundant" && failed(new Error("service worker"));
    worker.addEventListener("statechange", look); look();
  });
}
async function forget({ lock }) {
  await idbSet(keyName(lock), null);
  await uninstall(lock.id);
}

// Shows the picked game's box, or none (null) for the hub's own games.
export function showPrivate(game) {
  if (picked !== game) said = null;
  picked = game;
  return draw();
}
async function draw() {
  const box = $("private"), game = picked;
  box.hidden = !game;
  if (!game) return;
  const mine = await known(game);
  if (picked !== game) return;
  const button = (text, cls, run) => {
    const b = el("button", cls, text);
    b.type = "button"; b.disabled = !!busy; b.onclick = run;
    return b;
  };
  const note = el("p", busy || !said ? "note" : "error", busy || said ? tr(busy || said) : t("The game is downloaded to this device once the password is right."));
  note.setAttribute("role", "status");
  if (!works()) box.replaceChildren(el("p", "error", t("This browser can't open private games. Try a normal window, not a private one, or a newer browser.")));
  else if (mine) {
    note.hidden = !busy && !said;
    box.replaceChildren(button(t("Play"), "", () => play(game, mine)), note, button(t("Forget on this device"), "ghost small", () => forget(game).then(draw)));
  } else {
    const typed = drawn === game ? box.querySelector("input")?.value ?? "" : "";
    const form = el("form", "field"), label = el("label", null, t("Password")), input = el("input"), row = el("div", "row"), submit = button(t("Open"), "", null);
    input.id = label.htmlFor = "password";
    Object.assign(input, { value: typed, autocomplete: "off", autocapitalize: "none", spellcheck: false, disabled: !!busy });
    submit.type = "submit";
    form.onsubmit = e => { e.preventDefault(); unlock(game, input.value); };
    row.append(input, submit); form.append(label, row);
    box.replaceChildren(form, note);
  }
  drawn = game;
}

// An invitation from inside a game (…/private/?join=CODE, which private/index.html sends here) picks the game,
// and goes straight in on a device that has it. Call `show` with its id to pick it.
export async function openInvitation(show) {
  if (!PRIVATE.length || !new URLSearchParams(location.search).has("join")) return;
  invite = location.search;
  // Off the address, so coming back to the hub doesn't go in again.
  history.replaceState(history.state, "", location.pathname + location.hash);
  const all = await Promise.all(PRIVATE.map(async game => ({ game, mine: await known(game) }))), { game, mine } = all.find(g => g.mine) || all[0];
  show(game.id);
  if (mine) play(game, mine);
}
