// Records every game this device plays or watches, as it goes, so it can be watched again or made into
// a video afterwards without anybody having asked beforehand. ui.js and client.js tell it what arrives;
// what it keeps, and what it leaves out, is in log.js, and where in shelf.js.
//
// A game is covered as long as its view draws from the state. One that isn't (a page of its own in a
// frame) says so in its module: `recording: false` (games/index.js).
import { gameById } from "../games/index.js";
import { GameLog, FORMAT } from "./log.js";
import { Shelf, KEEP } from "./shelf.js";

export { KEEP };
export const shelf = new Shelf();
const SAVE_EVERY = 15000;   // what's still being written is kept this often too (ms), in case the page dies

export const recordable = game => game.recording !== false;
// What has to be the same for a recording to play: the log's format, and the game's own `recording.v`,
// raised when its state changes so much that older ones would no longer show right.
export const versionOf = game => `${FORMAT}.${(game.recording && game.recording.v) || 1}`;
let on = false, playing = null, timer = 0, saved = null;

// The preference: turning it off also forgets the game being played.
export function setRecording(value) {
  on = !!value;
  if (!on && playing) { const { card } = playing; playing = saved = null; clearInterval(timer); shelf.remove(card.id); }
}

// The room as this device now has it.
export function recordRoom(room, mine, now) {
  if (room.phase !== "game") return stopRecording(now);
  if (playing && playing.key !== keyOf(room)) stopRecording(now);
  const game = gameById(room.gameId);
  if (!playing) {
    if (!on || !recordable(game) || room.game == null) { saved = null; return; }
    const card = { id: `${room.startedAt || Date.now()}-${tab()}`, v: versionOf(game), gameId: game.id, at: Date.now(), seats: [], mine: [], parts: [], bytes: 0 };
    playing = { key: keyOf(room), card, changes: 0, log: new GameLog({ latest: !!(game.view && game.view.latest), first: Date.now(), out: (...part) => shelf.put(card, ...part) }) };
    saved = card.id;
    clearInterval(timer);
    timer = setInterval(() => playing && playing.log.flush(), SAVE_EVERY);
  }
  const { log, card } = playing;
  if (log.update(room, mine, room.settings && room.settings[game.id], now)) playing.changes++;
  card.seats = log.room.seats;
  card.mine = log.room.mine;
  if (!card.over && game.result(room.game)) { card.over = true; log.dirty = true; log.flush(); }
}
export function recordLive(seat, data, when, now) { if (playing) playing.log.live(seat, data, when, now); }

// The game is over with, or left halfway. One that never got going isn't worth keeping.
export function stopRecording(now = playing && playing.log.at) {
  if (!playing) return;
  const { log, card, changes } = playing;
  playing = null;
  clearInterval(timer);
  if (changes < 2 && !card.over) { shelf.remove(card.id); if (saved === card.id) saved = null; }
  else log.end(now);
}

// The recording of the game on screen, or of the last one played since the page opened: its card, up
// to now, or null.
export async function lastRecording() {
  if (playing) playing.log.flush();
  return saved ? shelf.get(saved) : null;
}
export const hasRecording = () => !!saved;

const keyOf = room => `${room.gameId} ${room.code} ${room.startedAt}`;
// Two tabs in one browser are two players, each with a recording of their own.
const tab = () => { try { return (sessionStorage.getItem("gh-token") || "").slice(0, 6); } catch { return ""; } };

if (typeof document !== "undefined") {
  const flush = () => playing && playing.log.flush();
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  addEventListener("pagehide", flush);
}
