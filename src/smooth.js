// Smooth drawing of things that other devices move, for any real-time game. Everything goes by time, not
// by frames, so it looks the same at 60 and 120 frames a second. Only for drawing: rules never see it.

// Hides a jump: when something turns out to be elsewhere, draw it `at(now)` away from its new place, a
// distance that shrinks to nothing in `ms`: `once` eases in and out, for a jump now and then; `often`
// shrinks at the same rate however many jumps follow each other.
const once = k => k >= 1 ? 0 : 1 - k * k * (3 - 2 * k), often = k => k >= 2 ? 0 : Math.exp(-3 * k);
export class Fade {
  constructor(ms = 150, curve = once) { this.ms = ms; this.curve = curve; this.clear(); }
  clear() { this.x = this.y = 0; this.from = -Infinity; }
  // It was drawn (dx, dy) away from where it now belongs. Adds to what's left of an earlier jump.
  jump(dx, dy, now) { const o = this.at(now); this.x = o.x + dx; this.y = o.y + dy; this.from = now; }
  at(now) {
    const left = this.curve(Math.max(0, (now - this.from) / this.ms));
    return { x: this.x * left, y: this.y * left };
  }
}

// Where another device's piece is, from positions that arrive now and then, unevenly late. It is drawn
// a little more behind than they usually are, moving between the ones that arrived, and on in a straight line
// for a moment when the next is late.
const MARGIN = 20;     // ms behind the usual, so most positions are there in time
const AHEAD = 40;      // ms at most to go on past the newest position
const KEEP = 12;       // positions
const STRAY = 2000;    // a stamp this far from now is wrong: take it as just sent
export class Track {
  constructor(x, y, ms = 80) { this.list = [{ at: -Infinity, x, y }]; this.behind = null; this.fade = new Fade(ms, often); }

  // It was at (x, y) at `at`, which we hear at `now` (both on the host's clock).
  add(at, x, y, now) {
    if (!Number.isFinite(at) || Math.abs(now - at) > STRAY) at = now;
    const late = Math.max(0, now - at), seen = this.at(now);
    // Follow how late they usually are: slowly, and more willingly up than down.
    this.behind = this.behind === null ? late : this.behind + (late - this.behind) * (late > this.behind ? .1 : .05);
    const list = this.list;
    if (at <= list[list.length - 1].at) { if (list[list.length - 1].at - at < STRAY) return; list.length = 0; }
    list.push({ at, x, y });
    if (list.length > KEEP) list.shift();
    const p = this.raw(now);
    this.fade.clear();
    this.fade.jump(seen.x - p.x, seen.y - p.y, now);
  }

  // How far behind it is drawn (ms), and the newest moment we know of it at.
  get lag() { return (this.behind || 0) + MARGIN; }
  get heard() { return this.list[this.list.length - 1].at; }

  raw(now) {
    const list = this.list, t = now - this.lag, n = list.length, end = list[n - 1];
    if (t >= end.at) {
      const a = list[n - 2], gap = a ? end.at - a.at : Infinity;
      if (!(gap < 150) || t - end.at > AHEAD * 3) return { x: end.x, y: end.y };
      // Past AHEAD it comes back to the last place we know of.
      const go = t - end.at <= AHEAD ? t - end.at : AHEAD * (1 - (t - end.at - AHEAD) / (AHEAD * 2));
      return { x: end.x + (end.x - a.x) / gap * go, y: end.y + (end.y - a.y) / gap * go };
    }
    let i = n - 1;
    while (i > 0 && list[i - 1].at > t) i--;
    const b = list[i], a = list[i - 1];
    if (!a || a.at === -Infinity) return a ? { x: a.x, y: a.y } : { x: b.x, y: b.y };
    const k = (t - a.at) / (b.at - a.at);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }

  at(now) { const p = this.raw(now), o = this.fade.at(now); return { x: p.x + o.x, y: p.y + o.y }; }
}
