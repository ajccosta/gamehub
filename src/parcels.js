// Files going from a player's device to the host's, over the connection the game already uses (so they
// go wherever the moves go, and nothing is kept on a server). Generic: a game gives a file with
// ctx.give(...) and says what it takes with view.files (see src/games/index.js).
//
// Both ends are plain objects with the sending and the clock handed in. Everything travels as
// { t: "file", id, ... }:
//
//   sender                                host
//   { id, seat, about, size, sum }   →                       an offer; asked again after a silence
//                                    ←    { id, at }         go on from byte `at` (also every so often)
//   { id, seat, at, data }           →                       a piece, as base64 text
//                                    ←    { id, got: true }  all there, and the checksum agrees
//                                    ←    { id, no: true }   not taken
//                                    ←    { id, bad: true }  damaged: send it all again
//
// The host believes nothing: an offer has to be one the game takes, pieces have to follow one another
// and stop at the size offered, and the checksum has to agree before anyone sees the file.
import { crc32 } from "./zip.js";

export const PIECE = 11700;      // bytes, about 15600 as text: PeerJS cuts longer messages up itself
export const AHEAD = 8;          // pieces on their way at once
const SILENCE = 4000;            // ms without an answer before asking again
const TRIES = 3;                 // damaged this many times: give up

const text = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096)); return btoa(s); };
function unText(data) {
  try { return Uint8Array.from(atob(data), (c) => c.charCodeAt(0)); } catch { return null; }
}

// The sending side. `send(msg)` puts a message on the connection, or drops it if there is none.
export class Outbox {
  constructor({ send, now = () => Date.now(), id = () => Math.random().toString(36).slice(2, 12) }) {
    Object.assign(this, { send, now, id, parcels: [] });
  }

  // `ready()`: false while sending would get in the way (a rally going on). What comes back is polled:
  // `state` is waiting | sending | there | refused | damaged | stopped, `part` runs from 0 to 1.
  give(blob, about, seat, ready = () => true) {
    const parcel = { id: this.id(), about, seat, size: blob.size, ready, state: "waiting", part: 0, at: 0, sure: 0, asked: -Infinity, heard: this.now(), tries: 0, sum: null, bytes: null };
    parcel.drop = () => { if (going(parcel)) parcel.state = "stopped"; this.sweep(); };
    this.parcels.push(parcel);
    blob.arrayBuffer().then((buffer) => {
      parcel.bytes = new Uint8Array(buffer);
      parcel.sum = crc32(parcel.bytes);
      this.tick();
    }, () => { parcel.state = "damaged"; this.sweep(); });
    return parcel;
  }

  // Call often: it asks again after a silence. One parcel at a time, in the order given.
  tick() {
    const p = this.parcels[0];
    if (!p?.bytes || !p.ready()) return;
    const now = this.now();
    if (now - Math.max(p.asked, p.heard) < SILENCE && p.asked > -Infinity) return;
    p.asked = now;
    p.talking = false; // no pieces until the host says from where
    this.send({ t: "file", id: p.id, seat: p.seat, about: p.about, size: p.size, sum: p.sum });
  }

  // The connection is back: ask at once.
  relinked() { for (const p of this.parcels) p.asked = -Infinity; this.tick(); }

  heard(msg) {
    const p = this.parcels.find((one) => one.id === msg?.id);
    if (!p?.bytes) return;
    p.heard = this.now();
    if (msg.no) p.state = "refused";
    else if (msg.got) { p.state = "there"; p.part = 1; }
    else if (msg.bad && ++p.tries >= TRIES) p.state = "damaged";
    else if (msg.bad) { p.part = 0; p.asked = -Infinity; p.heard = 0; }
    else if (Number.isInteger(msg.at) && msg.at >= 0 && msg.at <= p.size) {
      p.state = "sending";
      p.sure = msg.at;
      p.part = p.sure / p.size;
      if (!p.talking) { p.talking = true; p.at = msg.at; }
      this.more(p);
      return;
    }
    this.sweep();
    this.tick();
  }

  more(p) {
    if (!p.ready()) { p.talking = false; return; } // asks again once it may
    while (p.at < p.size && p.at - p.sure < AHEAD * PIECE) {
      const bytes = p.bytes.subarray(p.at, p.at + PIECE);
      this.send({ t: "file", id: p.id, seat: p.seat, at: p.at, data: text(bytes) });
      p.at += bytes.length;
    }
  }

  sweep() { this.parcels = this.parcels.filter(going); }
}
const going = (p) => p.state === "waiting" || p.state === "sending";

// The receiving side. `takes(seat, about, size)`: whether the game wants this file. `took(seat, about,
// blob)`: it is here and whole; gives false (or a promise of it) if it is not what it should be. `coming(seat, about, part)`: how far one is (null: it stopped).
export class Inbox {
  constructor({ most, takes, took, coming = () => {}, now = () => Date.now() }) {
    Object.assign(this, { most, takes, took, coming, now, open: new Map(), had: new Map() });
  }

  // `from` is the device (one file at a time from each), `seat` one the host knows to be theirs.
  heard(from, seat, msg, answer) {
    if (typeof msg.id !== "string" || !/^[a-z0-9]{1,20}$/.test(msg.id)) return;
    const { id } = msg;
    const say = (rest) => answer({ t: "file", id, ...rest });
    const key = `${from} ${id}`;
    const settle = () => this.had.get(key).then((ok) => say(ok ? { got: true } : { no: true }));
    if (this.had.has(key)) { if (msg.data === undefined) settle(); return; } // the answer got lost
    let file = this.open.get(from);
    if (msg.data === undefined) {
      if (file?.id !== id) {
        if (!Number.isInteger(msg.size) || msg.size < 1 || msg.size > this.most || !Number.isInteger(msg.sum) || !this.takes(seat, msg.about, msg.size)) return say({ no: true });
        this.forget(from);
        file = { id, seat, about: msg.about, size: msg.size, sum: msg.sum, at: 0, crc: 0, parts: [], when: 0 };
        this.open.set(from, file);
      }
      file.when = this.now();
      this.coming(file.seat, file.about, file.at / file.size);
      return say({ at: file.at });
    }
    // A piece that does not follow the last one is dropped: the sender asks again from where we are.
    if (file?.id !== id || file.seat !== seat || msg.at !== file.at || typeof msg.data !== "string" || msg.data.length > 2 * PIECE) return;
    const bytes = unText(msg.data);
    if (!bytes?.length || file.at + bytes.length > file.size) return;
    file.parts.push(bytes);
    file.at += bytes.length;
    file.crc = crc32(bytes, file.crc);
    file.when = this.now();
    if (file.at < file.size) { this.coming(file.seat, file.about, file.at / file.size); return say({ at: file.at }); }
    this.open.delete(from);
    if (file.crc !== file.sum) { this.coming(file.seat, file.about, null); return say({ bad: true }); }
    this.had.set(key, Promise.resolve(this.took(file.seat, file.about, new Blob(file.parts))).then((ok) => ok !== false, () => false));
    settle();
  }

  // They left for good, or started another file.
  forget(from) {
    const file = this.open.get(from);
    if (!file) return;
    this.open.delete(from);
    this.coming(file.seat, file.about, null);
  }
}
