// What this device has of each private game (games.js): locked, or opened before with its password. The
// password itself isn't kept, only the token it gives, encrypted (keep.js), so it's typed once. Only GitHub can
// tell whether a password is right, by taking or refusing that token.
import { idbDrop, idbGet, idbSet } from "../idb.js";
import { msg } from "../i18n.js";
import { keyFor, tokenFrom } from "./crypt.js";
import { drop, NoSecret, passkeys, unwrap, wrap } from "./keep.js";
import { BASE, install, installed, known as wasHere, uninstall } from "./package.js";

export const works = () => "serviceWorker" in navigator && "caches" in window && "DecompressionStream" in window && !!crypto.subtle;
const keptName = lock => "private-kept-" + lock.id;
const oldName = lock => "private-key-" + lock.id;   // until December 2026: a key made from the password, not encrypted

const WRONG = msg("That's not the password."), CHANGED = msg("This game's password was changed. Ask for the new one.");
const GETTING = msg("Getting the game…"), PASSKEY = msg("Waiting for your passkey…"), KEEPING = msg("One moment…");
const PROBLEMS = {
  busy: msg("Too many tries. Wait a few minutes, then try again."),
  offline: msg("The game couldn't be downloaded. Check your connection and try again."),
  space: msg("There's no room for the game in this browser. Free some space on this device, then try again."),
  start: msg("The game didn't start. Reload the page to try again."),
  passkey: msg("The passkey wasn't used. Try again, or type the password if it's gone."),
  noPasskey: msg("No passkey was made. The game stays ready on this device without one."),
  noSecret: msg("That passkey can't lock anything in this browser, so it isn't used. You can delete it where your passkeys are kept."),
  keep: msg("This browser couldn't keep that. The game is as it was."),
};

// What's said that isn't a problem.
const OFF = msg("The passkey isn't used any more. You can delete it where your passkeys are kept.");
export const calm = said => said === OFF || said === PROBLEMS.noPasskey;

// Per game: {mine: undefined until looked up, null while locked, or {kept, have}; busy, said: texts to show;
// fresh: the password was just given, and a passkey is to be offered before the game opens; stuck: the passkey
// didn't do, so the password is asked for too; token: at hand for the next start, so nobody is asked twice}.
// controller: the player wants this device to be only a controller, where the game has a page for that (games.js).
// `kept` is keep.js's, with asked: true once a passkey was taken or turned down; or {old: key}.
const all = new Map(), watchers = new Set();
let can = false;   // whether passkeys can be offered here
export const canPasskey = () => can;
export function device(game) {
  let d = all.get(game.id);
  if (!d) {
    all.set(game.id, d = { mine: undefined, busy: null, said: null, fresh: false, stuck: false, token: null, controller: remembered(game) });
    known(game).catch(e => { console.error(e); return null; }).then(mine => { if (d.mine === undefined) set(d, { mine }); });
  }
  return d;
}
const choice = game => "private-controller-" + game.id;
function remembered(game) { try { return !!localStorage[choice(game)]; } catch { return false; } }
export function asController(game, on) {
  try { if (on) localStorage[choice(game)] = 1; else delete localStorage[choice(game)]; } catch {}
  set(device(game), { controller: on, said: null });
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
  const [kept, old, have, offer] = await Promise.all([idbGet(keptName(lock), null), idbGet(oldName(lock), null), wasHere(lock.id), passkeys()]);
  can = offer;
  return (kept || old) && have ? { kept: kept ?? { old }, have } : null;
}
async function get({ lock }, token) {
  try { return await install(lock, token); }
  catch (e) { console.error(e); return { problem: "offline" }; }
}

const tokenOf = ({ lock }, kept) => kept.old ? tokenFrom(lock, kept.old) : unwrap(kept);
// Keeps `token` in the given way, in place of what was kept -> what's kept now.
async function keep({ lock, name }, token, way, asked) {
  const before = await idbGet(keptName(lock), null), kept = { ...await wrap(token, way, name), asked };
  // Where the browser keeps nothing the game still opens until the page goes, but no passkey is made for that.
  if (await idbSet(keptName(lock), kept)) { await idbDrop(oldName(lock)); drop(before); }
  else if (way === "passkey") { drop(kept); throw new Error("not kept"); }
  return kept;
}

export async function unlock(game, password) {
  const d = device(game);
  if (d.busy || !password.trim()) return;
  set(d, { busy: msg("Checking the password…"), said: null });
  try {
    const token = await tokenFrom(game.lock, await keyFor(password)), have = await get(game, token);
    if (!have.start) return set(d, { busy: null, said: have.problem === "refused" ? WRONG : PROBLEMS[have.problem] });
    // Someone who turned a passkey down isn't asked again. One whose passkey is gone is.
    const before = d.mine?.kept, asked = !!before?.asked && before.way === "device";
    const kept = await keep(game, token, "device", asked);
    set(d, { busy: null, stuck: false, fresh: can && !asked, token, mine: { kept, have } });
  } catch (e) { console.error(e); set(d, { busy: null, said: PROBLEMS.offline }); }
}
// Turns the passkey on (true) or off, or turns down the offer of one (also false).
export async function usePasskey(game, on) {
  const d = device(game);
  if (d.busy || !d.mine) return;
  const { kept, have } = d.mine, way = on ? "passkey" : "device";
  set(d, { busy: on || kept.way === "passkey" ? PASSKEY : KEEPING, said: null });
  let token = d.token;
  try { token ??= await tokenOf(game, kept); }
  catch (e) { console.error(e); return set(d, { busy: null, said: PROBLEMS.passkey, stuck: true }); }
  try {
    const now = await keep(game, token, way, true);
    set(d, { busy: null, stuck: false, fresh: false, token: d.fresh ? token : null, mine: { kept: now, have }, said: kept.way === "passkey" ? OFF : null });
  } catch (e) {
    console.error(e);
    // It can't be had here: not offered again. Turning it on by hand stays possible.
    const now = e instanceof NoSecret ? { ...kept, asked: true } : kept;
    if (now !== kept) await idbSet(keptName(game.lock), now);
    set(d, { busy: null, mine: { kept: now, have }, said: e instanceof NoSecret ? PROBLEMS.noSecret : e.name === "NotAllowedError" ? PROBLEMS.noPasskey : PROBLEMS.keep });
  }
}
// Whether it can be opened without anyone pressing for it: a passkey is asked for on a press.
export const opensAlone = game => { const d = device(game); return !!d.token || d.mine?.kept.way !== "passkey" || !!navigator.userActivation?.isActive; };

// Gets the newest version of a game that's open here -> its page's address, or null when it can't be
// played (`said` tells why). The copy on this device does when GitHub can't be reached.
export async function start(game) {
  const d = device(game);
  if (d.busy || !d.mine) return null;
  let { kept, have } = d.mine, token = d.token;
  if (!token) {
    set(d, { busy: kept.way === "passkey" ? PASSKEY : GETTING, said: null });
    try { token = await tokenOf(game, kept); }
    catch (e) { console.error(e); set(d, { busy: null, said: PROBLEMS.passkey, stuck: true }); return null; }
  }
  set(d, { busy: GETTING, said: null, stuck: false, token: null });
  const got = await get(game, token);
  if (got.problem === "refused") { await forget(game); set(d, { said: CHANGED }); return null; }
  // Kept the old way: encrypted from now on.
  if (kept.old && got.start) try { kept = await keep(game, token, "device", !!kept.asked); } catch (e) { console.error(e); }
  try { await serving(); } catch (e) { console.error(e); set(d, { busy: null, said: PROBLEMS.offline }); return null; }
  const now = got.start ? got : await installed(game.lock.id);
  if (!now) { set(d, { busy: null, said: PROBLEMS[got.problem] }); return null; }
  set(d, { busy: null, mine: { kept, have: now } });
  return `${BASE}${game.lock.id}/${now.start}`;
}
// Its page didn't load all the same: says so.
export const didntStart = game => set(device(game), { said: PROBLEMS.start });
// Registers the worker that serves the games and waits until it does. The number goes up when what it reads changes
// (versions.js): an address of its own makes the browser put it in the place of the one before at once.
async function serving() {
  const sw = navigator.serviceWorker;
  let reg;
  try { reg = await sw.register(BASE + "sw.js?2", { updateViaCache: "none" }); }
  catch (e) { reg = await sw.getRegistration?.(BASE); if (!reg?.active) throw e; }   // offline: the one that's here
  const worker = reg.installing || reg.waiting;
  if (worker) await new Promise((done, failed) => {
    const look = () => worker.state === "activated" ? done() : worker.state === "redundant" && (reg.active ? done() : failed(new Error("service worker")));
    worker.addEventListener("statechange", look); look();
  });
}
export async function forget(game) {
  const kept = await idbGet(keptName(game.lock), null);
  drop(kept);
  await Promise.all([idbDrop(keptName(game.lock)), idbDrop(oldName(game.lock))]);
  await uninstall(game.lock.id);
  set(device(game), { mine: null, busy: null, said: kept?.way === "passkey" ? OFF : null, fresh: false, stuck: false, token: null });
}
