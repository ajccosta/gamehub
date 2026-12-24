// The recordings kept on this device: the last few games, in the browser's IndexedDB and nowhere else.
// Each is a card, {id, v, gameId, at, seats, mine, parts: [{n, at, until, bytes}], bytes, cut?, over?}, and its
// parts (log.js) beside it, gzipped once they're finished.
//   v: what it takes to play it (recorder.js versionOf); at: when the game began (this device's clock); cut: the beginning was let go,
//   being too long; over: the game was played to its end
import { idbGet, idbSet, idbAll, idbDrop } from "../idb.js";
import { zip, unzip, canZip } from "./zip.js";

export const KEEP = 5;                // games kept, the newest
export const MAX_BYTES = 4_000_000;   // of one game, as stored: a longer one keeps its last part
const CARD = "rec-card/", PART = "rec-part/";

const browser = { get: idbGet, set: idbSet, all: idbAll, drop: idbDrop };

export class Shelf {
  constructor({ kv = browser, keep = KEEP, max = MAX_BYTES } = {}) {
    Object.assign(this, { kv, keep, max, queue: Promise.resolve(), started: new Set(), gone: new Set() });
  }
  // One thing at a time, so parts, cards and deletions can't overtake each other.
  next(job) { return this.queue = this.queue.then(job, job).catch(e => { console.warn("recording:", e); }); }

  // Keeps part `n` of a game (again, if it has grown), and its card. `card` is the caller's own copy.
  put(card, n, text, times, done) {
    return this.next(async () => {
      if (this.gone.has(card.id)) return;
      // The first time: the game may be on the shelf already, from before this page was reloaded.
      if (!this.started.has(card.id)) {
        this.started.add(card.id);
        const was = await this.kv.get(CARD + card.id);
        if (was) { card.parts = [...was.parts, ...card.parts]; card.at = was.at; }
        else await this.trim(this.keep - 1);
      }
      const body = done && canZip ? await zip(text) : text, bytes = body.length;
      if (await this.kv.set(PART + card.id + "/" + n, body) === false) return;
      const part = { n, ...times, bytes }, i = card.parts.findIndex(p => p.n === n);
      if (i < 0) card.parts.push(part); else card.parts[i] = part;
      while (card.parts.length > 1 && sum(card.parts) > this.max) {
        await this.kv.drop(PART + card.id + "/" + card.parts.shift().n);
        card.cut = true;
      }
      card.bytes = sum(card.parts);
      await this.kv.set(CARD + card.id, { ...card });
    });
  }
  // Newest first.
  async list() { await this.queue; return (await this.kv.all(CARD)).sort((a, b) => b.at - a.at); }
  async get(id) { await this.queue; return this.kv.get(CARD + id, null); }
  // A game's parts as text, in order.
  async parts(card) {
    const out = [];
    for (const p of card.parts) {
      const body = await this.kv.get(PART + card.id + "/" + p.n);
      if (body === undefined) throw new Error("a part is missing");
      out.push(typeof body === "string" ? body : await unzip(body));
    }
    return out;
  }
  remove(id) { return this.next(() => this.drop(id)); }
  clear() { return this.next(async () => { for (const c of await this.kv.all(CARD)) await this.drop(c.id); await this.kv.drop(PART); }); }
  // Deleted for good: a game still being played doesn't come back with its next part.
  async drop(id) { this.gone.add(id); await this.kv.drop(CARD + id); await this.kv.drop(PART + id + "/"); this.started.delete(id); }
  async trim(keep) {
    const cards = (await this.kv.all(CARD)).sort((a, b) => b.at - a.at);
    for (const c of cards.slice(keep)) await this.drop(c.id);
  }
}
const sum = parts => parts.reduce((s, p) => s + p.bytes, 0);
