// A recording is also kept on the phone as it goes (IndexedDB, nowhere else), so that a page closed or loaded
// again in the middle loses no more than its last seconds. It goes once the big screen has it, it was shared, or the player threw it away.
//
//   HEAD + key           { key, kind, id, at, n, over, head }: all of the file but its lists, and how many pieces there are
//   PIECE + key/number   the lists, piece by piece, as text (record.js)
import { assemble } from "./record.js";
import { idbGet, idbSet, idbAll, idbDrop } from "../../idb.js";

const HEAD = "tt-rec-head/", PIECE = "tt-rec-piece/";
const browser = { get: idbGet, set: idbSet, all: idbAll, drop: idbDrop };
// A page holds a lock on what it records for as long as it lives: whatever has none was left behind.
const locks = globalThis.navigator && navigator.locks;
const page = {
  hold: key => { if (locks) locks.request(HEAD + key, () => new Promise(() => {})).catch(() => {}); },
  held: async key => !!locks && locks.request(HEAD + key, { ifAvailable: true }, lock => !lock).catch(() => false),
};

export class Keep {
  constructor({ kv = browser, live = page } = {}) { Object.assign(this, { kv, live, queue: Promise.resolve(), mine: new Set() }); }
  // One thing at a time, so that nothing comes back after it was dropped.
  next(job) { return this.queue = this.queue.then(job, job).catch(e => { console.warn("keeping a recording:", e); }); }

  // Follows a recording that has just begun. how(): what its file says besides, as of now. Gives what drops it again.
  follow(rec, how, now = () => performance.now()) {
    const key = `${rec.about.id}-${rec.about.made}`;
    let n = 0;
    this.mine.add(key); this.live.hold(key);
    rec.kept = () => {
      const over = rec.stage === "done", head = rec.head(how(), now()), have = rec.pieces.length;
      this.next(async () => {
        if (!this.mine.has(key)) return;
        // The pieces first: a head never speaks of one that isn't there. What couldn't be written is tried again the next time.
        for (; n < have; n++) if (await this.kv.set(`${PIECE}${key}/${n}`, rec.pieces[n]) === false) return;
        await this.kv.set(HEAD + key, { key, kind: rec.kind, id: rec.about.id, at: Date.now(), n, over, head });
      });
    };
    return () => this.drop(key);
  }
  drop(key) {
    this.mine.delete(key);
    return this.next(async () => { await this.kv.drop(HEAD + key); await this.kv.drop(`${PIECE}${key}/`); });
  }
  // The newest recording a page left behind, or null: { kind, id, at, over, parts: its file as pieces of text, drop }.
  async left() {
    await this.queue;
    for (const c of (await this.kv.all(HEAD)).sort((a, b) => b.at - a.at)) {
      if (this.mine.has(c.key) || await this.live.held(c.key)) continue;
      const pieces = await Promise.all(Array.from({ length: c.n }, (_, i) => this.kv.get(`${PIECE}${c.key}/${i}`)));
      this.mine.add(c.key); this.live.hold(c.key);
      return { kind: c.kind, id: c.id, at: c.at, over: c.over, parts: assemble(c.over ? c.head : { ...c.head, cut: "reload" }, pieces.filter(Boolean)), drop: () => this.drop(c.key) };
    }
    return null;
  }
}
