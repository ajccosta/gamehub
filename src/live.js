// Live data (ctx.live) for games where only the newest matters (`view.latest`), like where a mallet is.
// It can then travel on the fast lane (fast.js), which loses and reorders messages: each is stamped with
// the host's clock when it was sent, late ones are dropped, and the last one is repeated in case it got lost.
const REPEAT = [60, 200];  // ms after a message with nothing newer, send it again
const RESTART = 1000;      // stamps this far back are a fresh start (a reload, another host), not a late message

// `ship(seat, data, when)` sends; `later(f, ms)` is a timer returning its cancel.
export class LiveOutbox {
  constructor(ship, later = (f, ms) => { const id = setTimeout(f, ms); return () => clearTimeout(id); }) { this.ship = ship; this.later = later; this.seats = new Map(); }

  send(seat, data, now, repeat) {
    const was = this.seats.get(seat);
    if (was) was.cancel.forEach(f => f());
    const when = was && was.when >= now && was.when - now < RESTART ? was.when + 1 : now;
    const again = () => this.ship(seat, data, when);
    again();
    this.seats.set(seat, { when, cancel: repeat ? REPEAT.map(ms => this.later(again, ms)) : [] });
  }
}

export class LiveInbox {
  constructor() { this.seats = new Map(); }
  // Whether this is news: newer than all we've had from the seat. Older versions send no stamp, in order.
  fresh(seat, when) {
    if (!Number.isFinite(when)) return true;
    const last = this.seats.get(seat);
    if (last !== undefined && when <= last && last - when < RESTART) return false;
    this.seats.set(seat, when);
    return true;
  }
}
