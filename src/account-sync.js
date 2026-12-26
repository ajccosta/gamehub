// What follows an account to another device: a few settings, the Portals chambers finished, and how many games
// were finished. Settings move only while signed in. One changed here is marked until the server has it, so
// that a change made offline wins over the older one kept there. Friends-rules.js has what the server takes (SYNCED).
import { SYNCED } from "./friends-rules.js";
import { ask, askStarted, available, mine, onAccount } from "./account.js";
import { signedInWith } from "./profile.js";
import { PREFS, pref, setPref, onPref } from "./prefs.js";
import { cleared, markCleared } from "./games/portals/progress.js";
import { GAMES, gameById } from "./games/index.js";
import { store } from "./utils.js";

const read = (key, none) => { try { return JSON.parse(store.get(key)) || none; } catch { return none; } };
const write = (key, v) => store.set(key, JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Where each thing is on this device. A preference by default; anything else says how to read and set it, and
// what of it the server doesn't have yet.
const OTHER = {
  portals: { get: () => [...cleared()].slice(0, 200), set: markCleared, news: (here, kept = []) => here.some(id => !kept.includes(id)) },
};
const get = k => OTHER[k] ? OTHER[k].get() : pref(k);
const usual = k => OTHER[k] ? [] : PREFS.find(p => p.key === k).def;

// What to do with what's kept and what's here -> {push: [key], take: [key]}. dirty: changed here since.
export function compare(kept, dirty, now = get) {
  const push = [], take = [];
  for (const k of Object.keys(SYNCED)) {
    const here = now(k), there = kept[k], valid = SYNCED[k].read(here) !== undefined;
    if (OTHER[k]) {
      if (valid && OTHER[k].news(here, there)) push.push(k);
      if (there && OTHER[k].news(there, here)) take.push(k);
    } else if (dirty.includes(k)) { if (valid && !same(here, there)) push.push(k); }
    else if (there === undefined) { if (valid && !same(here, usual(k))) push.push(k); }
    else if (!same(here, there)) take.push(k);
  }
  return { push, take };
}

const DIRTY = "gh-unsynced", PLAYED = "gh-played", COUNTED = "gh-counted";
const dirty = () => read(DIRTY, []);
let busy = false, again = false, taking = false;
async function sync() {
  const kept = mine();
  if (busy) { again = true; return; }
  if (!available()) return;
  busy = true; again = false;
  try {
    if (!kept) { if (signedInWith()) await askStarted(); return; }
    if (signedInWith()) {
      const { push, take } = compare(kept.kept, dirty());
      taking = true;
      try { for (const k of take) OTHER[k] ? OTHER[k].set(kept.kept[k]) : setPref(k, SYNCED[k].read(kept.kept[k]) ?? pref(k)); } finally { taking = false; }
      const sent = Object.fromEntries(push.map(k => [k, get(k)]));
      if (push.length) await ask("keep", { kept: sent });
      write(DIRTY, dirty().filter(k => k in sent ? !same(get(k), sent[k]) : !same(get(k), kept.kept[k])));
    }
    const played = read(PLAYED, {});
    if (Object.keys(played).length) {
      write(PLAYED, {});                          // taken off first: another tab mustn't send them too
      try { await ask("played", { played }); }
      catch (e) { write(PLAYED, join(played, read(PLAYED, {}))); throw e; }
    }
  } catch { again = false; /* the next answer tries again */ }
  finally { busy = false; if (again) queueMicrotask(sync); }
}
onAccount(() => queueMicrotask(sync));
onPref(k => {
  if (taking || !SYNCED[k] || !signedInWith()) return;
  write(DIRTY, [...new Set([...dirty(), k])]);
  sync();
});
// Signing out leaves the settings as they are here, and nothing waiting for the next account.
export function forgetSync() { write(DIRTY, []); write(PLAYED, {}); }

// Totals of games finished on this device: {game: [all, those with a computer in them]}. Kept here until
// there's an account to add them to.
function join(a, b) {
  const out = { ...a };
  for (const [g, [n, cpu]] of Object.entries(b)) { const [m, c] = out[g] || [0, 0]; out[g] = [Math.min(1000, m + n), Math.min(1000, c + cpu)]; }
  return out;
}
export const totals = () => {
  const out = { ...((mine() || {}).played) };
  for (const [g, [n, cpu]] of Object.entries(read(PLAYED, {}))) { const [m, c] = out[g] || [0, 0]; out[g] = [m + n, c + cpu]; }
  return out;
};
// Looks at the room after a change, and counts its game once, when it ends with someone here in it.
export function countGame(room, seats) {
  if (!room || room.phase !== "game" || !room.game || !seats.length) return;
  const game = gameById(room.gameId);
  if (game.id !== room.gameId || !GAMES.includes(game) || !game.result(room.game)) return;
  const id = `${room.code}-${room.startedAt}`, counted = read(COUNTED, []);
  if (counted.includes(id)) return;
  write(COUNTED, [...counted, id].slice(-20));
  write(PLAYED, join(read(PLAYED, {}), { [game.id]: [1, room.seats.some(s => s.ai) ? 1 : 0] }));
  sync();
}
