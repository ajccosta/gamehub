// Pairing by sound: what the host's device and a guest's say to each other so that the two tickets (ticket.js)
// cross the room as sound instead of as QR codes. Nobody says anything until a guest asks:
//
//   guest  HELLO  its number                          "who's there?", again and again until a host answers
//   host   OFFER  that number, room code, ticket
//   guest  REPLY  its number, room code, ticket       again and again until the link opens
//
// Only a host's short CHECK comes before that: it's for its own microphone, to know that its speaker works.
//
// Pure: no speaker, microphone or clock of its own. hear(bytes) takes a frame, tick(now, busy) gives the bytes to
// say now, or null; `now` is in seconds and `busy` means somebody is speaking. `seconds(n)`: how long n bytes take.
// Anybody in earshot can say anything, so whatever doesn't fit exactly is ignored, and each side only listens to
// the kinds the other one says: it hears itself, too.
import { roomIn } from "../room-code.js";
import { toBytes, toText, unpack } from "./ticket.js";

const HELLO = 0x47, OFFER = 0x48, REPLY = 0x49, CHECK = 0x4a;
const KINDS = { [HELLO]: "hello", [OFFER]: "offer", [REPLY]: "reply", [CHECK]: "check" };
export const kindOf = bytes => KINDS[bytes[0]] || null;
const NUMBER = 2, CODE = 5;          // bytes
const ASK = 1.4, REPEAT = 2;         // seconds of silence after a HELLO or a REPLY, for the answer to start
const LAG = .3;                      // seconds a phone may take to get a sound out
const TRIES = 8;                     // replies without a link before starting over
const WAITING = 4;                   // guests the host remembers it owes an offer

const letters = code => [...code].map(c => c.charCodeAt(0));
const frame = (kind, number, code, ticket) => Uint8Array.from([kind, ...number, ...letters(code), ...toBytes(ticket)]);
// -> {number, code, ticket}, or null when it isn't a frame of `kind` with a room and a ticket in it.
function read(bytes, kind) {
  if (bytes[0] !== kind || bytes.length <= 1 + NUMBER + CODE) return null;
  const code = String.fromCharCode(...bytes.slice(1 + NUMBER, 1 + NUMBER + CODE));
  if (roomIn(code) !== code) return null;
  return { number: [...bytes.slice(1, 1 + NUMBER)], code, ticket: toText([...bytes.slice(1 + NUMBER + CODE)]) };
}

// What a device says to find out whether it can hear itself (hearing.js). Everybody else ignores it.
export const checkFrame = (random = Math.random) => Uint8Array.from([CHECK, ...Array.from({ length: NUMBER }, () => Math.floor(random() * 256))]);

// Host of room `code`. offer(): the ticket to give out now, or null while there's none. take(ticket): a guest's
// reply; false when it's for an earlier offer, and that guest gets the one there is now.
export function hostTalk({ code, seconds, offer, take, random = Math.random }) {
  let waiting = [], next = 0, now = 0;
  const owe = number => {
    if (waiting.length >= WAITING || waiting.some(n => n.join() === number.join())) return;
    waiting.push(number);
    next = Math.max(next, now + .3 * random());      // two hosts in the room don't answer at once
  };
  return {
    hear(bytes) {
      if (!offer()) return;
      if (bytes[0] === HELLO && bytes.length === 1 + NUMBER) { owe([...bytes.slice(1)]); return; }
      const reply = read(bytes, REPLY);
      if (reply && reply.code === code && !take(reply.ticket)) owe(reply.number);
    },
    tick(t, busy) {
      now = t;
      const ticket = offer();
      if (!ticket) waiting = [];                     // they ask again
      if (busy || now < next || !waiting.length) return null;
      const said = frame(OFFER, waiting.shift(), code, ticket);
      next = now + seconds(said.length) + LAG;
      return said;
    },
  };
}

// Guest. offered(code, ticket): a host's offer, to be answered with answer(ticket), or answer(null) when it can't be.
// lost(): the host never took the reply, and it's asking again.
export function guestTalk({ seconds, offered, lost, random = Math.random }) {
  const number = Array.from({ length: NUMBER }, () => Math.floor(random() * 256));
  let host = null, reply = null, tries = 0, next = 0;
  return {
    hear(bytes) {
      const offer = read(bytes, OFFER);
      if (!offer || offer.number.join() !== number.join() || !unpack(offer.ticket)) return;
      // Once it has picked a host, only a new offer from the same room counts.
      if (host && (!reply || offer.code !== host.code || offer.ticket === host.ticket)) return;
      host = offer;
      reply = null;
      offered(offer.code, offer.ticket);
    },
    answer(ticket) {
      if (ticket) { reply = frame(REPLY, number, host.code, ticket); tries = next = 0; }
      else host = null;
    },
    tick(now, busy) {
      if (busy || now < next || (host && !reply)) return null;
      if (reply && tries++ === TRIES) { host = reply = null; lost(); }
      const said = reply || Uint8Array.from([HELLO, ...number]);
      next = now + seconds(said.length) + LAG + (reply ? REPEAT : ASK) + random();
      return said;
    },
  };
}
