// What this device has of each private game (games.js): locked, or opened before with its password. The
// password itself isn't kept, only a key made from it (crypt.js), so the device opens the game by itself
// later. Only GitHub can tell whether a password is right, by taking or refusing the token it gives.
import { idbGet, idbSet } from "../idb.js";
import { msg } from "../i18n.js";
import { keyFor, tokenFrom } from "./crypt.js";
import { install, installed, uninstall } from "./package.js";

const BASE = new URL("../../private/", import.meta.url).href;   // the games are served under it (private/sw.js)
export const works = () => "serviceWorker" in navigator && "caches" in window && "DecompressionStream" in window && !!crypto.subtle;
const keyName = lock => "private-key-" + lock.id;

const WRONG = msg("That's not the password."), CHANGED = msg("This game's password was changed. Ask for the new one.");
const PROBLEMS = {
  busy: msg("Too many tries. Wait a few minutes, then try again."),
  offline: msg("The game couldn't be downloaded. Check your connection and try again."),
  start: msg("The game didn't start. Reload the page to try again."),
};

// Per game: {mine: undefined until looked up, null while locked, or {key, have}; busy, said: texts to show}.
const all = new Map(), watchers = new Set();
export function device(game) {
  let d = all.get(game.id);
  if (!d) {
    all.set(game.id, d = { mine: undefined, busy: null, said: null });
    known(game).catch(e => { console.error(e); return null; }).then(mine => { if (d.mine === undefined) set(d, { mine }); });
  }
  return d;
}
export const ready = game => !!device(game).mine;
// Calls `changed` whenever a game's state here changes, until it returns false.
export const watch = changed => { watchers.add(changed); };
function set(d, change) {
  Object.assign(d, change);
  for (const w of [...watchers]) if (w() === false) watchers.delete(w);
}

async function known({ lock }) {
  if (!works()) return null;
  const [key, have] = await Promise.all([idbGet(keyName(lock), null), installed(lock.id)]);
  return key && have ? { key, have } : null;
}
async function get({ lock }, key) {
  try { return await install(lock, await tokenFrom(lock, key), BASE); }
  catch (e) { console.error(e); return { problem: "offline" }; }
}

export async function unlock(game, password) {
  const d = device(game);
  if (d.busy || !password.trim()) return;
  set(d, { busy: msg("Checking the password…"), said: null });
  try {
    const key = await keyFor(password), have = await get(game, key);
    if (!have.start) return set(d, { busy: null, said: have.problem === "refused" ? WRONG : PROBLEMS[have.problem] });
    await idbSet(keyName(game.lock), key);
    set(d, { busy: null, mine: { key, have } });
  } catch (e) { console.error(e); set(d, { busy: null, said: PROBLEMS.offline }); }
}

// Gets the newest version of a game that's open here -> its page's address, or null when it can't be
// played (`said` tells why). The copy on this device does when GitHub can't be reached.
export async function start(game) {
  const d = device(game);
  if (d.busy || !d.mine) return null;
  const { key, have } = d.mine;
  set(d, { busy: msg("Getting the game…"), said: null });
  const got = await get(game, key);
  if (got.problem === "refused") { await forget(game); set(d, { said: CHANGED }); return null; }
  try { await serving(); } catch (e) { console.error(e); set(d, { busy: null, said: PROBLEMS.offline }); return null; }
  const now = got.start ? got : have;
  set(d, { busy: null, mine: { key, have: now } });
  return `${BASE}${game.lock.id}/${now.start}`;
}
// Its page didn't load all the same: says so.
export const didntStart = game => set(device(game), { said: PROBLEMS.start });
// Registers the worker that serves the games and waits until it does.
async function serving() {
  const reg = await navigator.serviceWorker.register(BASE + "sw.js");
  const worker = reg.active ? null : reg.waiting || reg.installing;
  if (worker) await new Promise((done, failed) => {
    const look = () => worker.state === "activated" ? done() : worker.state === "redundant" && failed(new Error("service worker"));
    worker.addEventListener("statechange", look); look();
  });
}
export async function forget(game) {
  await idbSet(keyName(game.lock), null);
  await uninstall(game.lock.id);
  set(device(game), { mine: null, busy: null, said: null });
}
