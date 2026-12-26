// Files a player's device gives to the host's: parcels.js on this room's connections. The game says what
// its view takes with `view.files` and gives with `ctx.give` (src/games/index.js).
import { state } from "./state.js";
import { TOKEN } from "./utils.js";
import { gameById } from "./games/index.js";
import { Inbox, Outbox } from "./parcels.js";

const MOST = 64e6; // bytes, whatever the game would take
const files = () => (state.room && gameById(state.room.gameId).view.files) || null;

const inbox = new Inbox({
  most: MOST,
  takes: (seat, about, size) => !!files()?.takes(seat, about, size),
  took: (seat, about, blob) => files()?.took(seat, about, blob),
  coming: (seat, about, part) => files()?.coming?.(seat, about, part),
});
const outbox = new Outbox({
  send(msg) {
    const c = state.hostConn;
    // The host's own device gives to itself, by the same way in. (Later, as an answer comes after the question.)
    if (state.role === "host") queueMicrotask(() => fileCame(TOKEN, msg, (answer) => queueMicrotask(() => outbox.heard(answer))));
    else if (c && c.open) try { c.send(msg); } catch { /* asked again later */ }
  },
});

let timer = 0;
export function giveFile(blob, about, seat, ready) {
  const parcel = outbox.give(blob, about, seat, ready);
  timer ||= setInterval(() => {
    outbox.tick();
    if (!outbox.parcels.length) { clearInterval(timer); timer = 0; }
  }, 500);
  return parcel;
}

export const fileAnswered = (msg) => outbox.heard(msg);
export const giveAgain = () => outbox.relinked();

// On the host: a message about a file, from the device `token`. Only for a seat that is theirs.
export function fileCame(token, msg, answer) {
  const seat = state.role === "host" && Number.isInteger(msg.seat ?? 0) && state.room?.seats[msg.seat];
  if (seat && seat.ctrl === token) inbox.heard(token, msg.seat, msg, answer);
}
export const forgetFiles = (token) => inbox.forget(token);
// This device left the room: nothing it had to give goes to the next one.
export function dropFiles() { for (const p of [...outbox.parcels]) p.drop(); }
