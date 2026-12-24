// A game as this device saw it, kept as it's played: every state it was sent, when, and the live data
// (where a mallet was) in between. No pictures: the player (stage.js) draws it again with the game's
// own view, so a long game takes a few kilobytes.
//
// The log is cut into parts that each start from a whole state, so any of them can be read without the
// ones before: that's what lets it jump around in a game, drop the beginning of an endless one, and
// survive a page that closes halfway. A part is text, one JSON line each:
//   {at, room, state}        the first line: the moment (ms, the host's clock) and all there is by then
//   [ms, "s", patch]         the game changed (patch.js), ms after the line before
//   [ms, "l", seat, data, age]  live data, sent `age` ms earlier
//   [ms, "r", room]          who's playing or watching changed
// `room` is {seats: [{name, color, online}], mine, settings}: no ids, no chat, nothing of voice calls.
//
// Pure: no page, no storage. It hands each finished part to `out(n, text, {at, until}, done)`.
import { diff, patch } from "./patch.js";

// Changes whenever old logs can't be read any more: they're then refused with a clear message.
export const FORMAT = 1;
export const LIMITS = {
  span: 60000,       // a part covers this long (ms),
  lines: 1500,       // has at most this many lines
  bytes: 400_000,    // and characters
  live: 40,          // where only the newest counts, keep a seat's live data every so many ms
  item: 60_000,      // live data longer than this is left out
};

const seatsOf = seats => seats.map(s => ({ name: s.name, color: s.color, online: !!s.online, ai: s.ai ? true : undefined }));

export class GameLog {
  // `latest`: the game's live data only matters while it's the newest (view.latest).
  constructor({ latest = false, first = 0, limits = LIMITS, out }) {
    Object.assign(this, { latest, limits, out, n: first, at: 0, state: undefined, room: null, lines: null, waiting: new Map(), liveAt: new Map() });
  }

  about(room, mine, settings) { return { seats: seatsOf(room.seats), mine: [...mine], settings: settings || {} }; }
  // The room as it now is; false when nothing in it had changed.
  update(room, mine, settings, now) {
    const about = this.about(room, mine, settings);
    if (!this.lines) {
      this.state = JSON.parse(JSON.stringify(room.game));
      this.room = JSON.parse(JSON.stringify(about));
      this.at = now;
      this.open();
      return true;
    }
    this.settle(now);
    const r = diff(this.room, about);
    if (r) { this.room = patch(this.room, r); this.line(now, "r", this.room); }
    const d = diff(this.state, room.game);
    if (d) { this.state = patch(this.state, d); this.line(now, "s", d); }
    return !!(r || d);
  }

  live(seat, data, when, now) {
    if (!this.lines) return;
    const last = this.liveAt.get(seat);
    if (this.latest && last !== undefined && now >= last && now - last < this.limits.live) { this.waiting.set(seat, [data, when, now]); return; }
    this.settle(now, seat);
    this.waiting.delete(seat);
    this.keep(seat, data, when, now);
  }
  keep(seat, data, when, now) {
    this.liveAt.set(seat, now);
    this.line(now, "l", seat, data, Number.isFinite(when) ? Math.max(0, Math.round(now - when)) : 0);
  }
  // Live data held back that turned out to be a seat's last for a while: it's where the piece stopped.
  settle(now, but) {
    for (const [seat, [data, when, at]] of this.waiting) if (seat !== but && now - at >= this.limits.live) { this.waiting.delete(seat); this.keep(seat, data, when, at); }
  }

  open() {
    this.lines = [JSON.stringify({ at: this.at, room: this.room, state: this.state })];
    this.from = this.at;
    this.size = this.lines[0].length;
    this.dirty = true;
  }
  line(now, ...what) {
    // The host's clock may be set back a little (a new host, a better guess): time still only goes on.
    const at = Math.max(this.at, Math.round(now)), text = JSON.stringify([at - this.at, ...what]);
    if (what[0] === "l" && text.length > this.limits.item) return;
    this.lines.push(text);
    this.size += text.length;
    this.at = at;
    this.dirty = true;
    if (at - this.from >= this.limits.span || this.lines.length >= this.limits.lines || this.size >= this.limits.bytes) { this.flush(true); this.n++; this.open(); }
  }
  // Hands over the part being written: `done` when nothing more goes in it.
  flush(done = false) {
    if (!this.lines || !this.dirty) return;
    this.dirty = false;
    this.out(this.n, this.lines.join("\n"), { at: this.from, until: this.at }, done);
  }
  end(now) {
    if (!this.lines) return;
    this.settle(now + this.limits.live);
    this.dirty = true;   // even when all of it was handed over: as unfinished
    this.flush(true);
  }
}

const num = v => { if (!Number.isFinite(v)) throw new Error("not a time"); return v; };
const colour = c => /^[#\w(). %,-]{1,40}$/.test(c) ? c : "";
// Who played, made safe: a recording may come from a file somebody sent.
export function readRoom(r) {
  const seats = r.seats.slice(0, 60).map(s => ({ name: String(s.name || "?").slice(0, 24), color: colour(s.color), online: s.online !== false, ai: s.ai ? true : undefined }));
  return { seats, mine: r.mine.filter(i => Number.isInteger(i) && i >= 0 && i < seats.length), settings: r.settings && typeof r.settings === "object" ? r.settings : {} };
}
// A part's text as its start and what followed: [{at, state} | {at, room} | {at, live: {seat, data, when}}],
// the first holding both a room and a state. Throws when it isn't one.
export function readPart(text) {
  const [head, ...rest] = text.split("\n").map(l => JSON.parse(l));
  let at = num(head.at), state = head.state, room = readRoom(head.room);
  if (!state || typeof state !== "object") throw new Error("no state");
  const steps = [{ at, state, room }];
  for (const [ms, kind, ...what] of rest) {
    at += num(ms);
    if (kind === "s") steps.push({ at, state: state = patch(state, what[0]) });
    else if (kind === "r") steps.push({ at, room: room = readRoom(what[0]) });
    else if (kind === "l") steps.push({ at, live: { seat: num(what[0]), data: what[1], when: at - num(what[2]) } });
  }
  return steps;
}
