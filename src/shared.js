// Fair netcode for real-time games where players hit things: nobody's device is the judge of a hit.
//
// The hub's rooms have a host, and every other device talks to it. For most games it also decides what
// happened, in the order it heard it, which favours whoever sits next to it. A game that opts in here
// is decided by *when* each player hit instead. Its state is a moment (g.t) plus a log of the hits made
// since (g.log), and the simulation takes each hit in at its own time. So two devices that know the same
// hits work out the same game, whichever order they arrived in, and the host only passes them on and
// (tick) folds in the ones old enough that no more can come from before them.
//
// Opting in is one table: `const net = shared({...})` in the rules, whose `stepTo`, `advance` and `enter`
// they use, and `shared: net` in the game's module (games/index.js). The view keeps a `Timeline`.
//
//   dt      ms per step of the simulation
//   fields  a hit's numbers beside its time, each with the decimals to send: {x: 2, y: 2, ...}
//   early, late   how far (ms) ahead of and behind the host's clock a hit may be
//   step(s)       runs the state one step on, in place: s.t += dt and all that moves by itself
//   apply(s, hit) takes in a hit {seat, at, ...fields} at s.t, in place, and says whether it counted;
//                 one that can't be does nothing
//
// Rules here are pure, like the game's: plain JSON in, plain JSON out.
const MAX_LOG = 200;     // hits waiting in a state; more is a fault or a flood
const RESEND_MS = 600, RESEND = 4;   // a device repeats its hits of the last while with each live message

const clone = g => JSON.parse(JSON.stringify(g));

export function shared({ dt, fields, early, late, step, apply }) {
  const names = Object.keys(fields), snap = t => Math.floor(t / dt) * dt;
  // Two hits in the same step: who goes first alternates with the time, so it favours no seat.
  const order = (a, b) => a.at - b.at || (a.at / dt % 2 ? a.seat - b.seat : b.seat - a.seat);
  const same = (a, b) => a.at === b.at && a.seat === b.seat;

  // Takes in the hits whose time has come.
  function due(s) {
    if (!s.log) return;
    while (s.log.length && s.log[0].at <= s.t && !s.done) apply(s, s.log.shift());
    if (!s.log.length || s.done) delete s.log;
  }
  // Runs s (changed in place) on to time `to`, or until the game ends.
  function stepTo(s, to) {
    due(s);
    while (s.t + dt <= to && !s.done) { step(s); due(s); }
    return s;
  }
  const advance = (g, to) => stepTo(clone(g), to);

  // A hit as every device keeps it, rounded so they all work with the very same numbers; null if it isn't one.
  function hit(seat, a) {
    if (!a || !Number.isFinite(a.at) || !names.every(k => Number.isFinite(a[k]))) return null;
    const h = { seat, at: snap(a.at) };
    for (const k of names) h[k] = Number(a[k].toFixed(fields[k]));
    return h;
  }
  // Puts hit h in s's log (in place); false if it's there already or from before s.
  function insert(s, h) {
    const log = s.log || [];
    if (s.done || h.at <= s.t || log.length >= MAX_LOG || log.some(o => same(o, h))) return false;
    s.log = [...log, h].sort(order);
    return true;
  }
  // The rules' answer to a hit action: the state with it in the log, or null. It never depends on the
  // other hits there, so every order of arrival ends in the same log.
  function enter(g, seat, a, now) {
    const h = hit(seat, a);
    if (!h || h.at < now - late || h.at > now + early) return null;
    const s = { ...g };
    return insert(s, h) ? clone(s) : null;
  }

  return {
    dt, snap, stepTo, advance, enter, hit, insert, same,
    // Whether hit h, made in state s, would count.
    counts: (s, h) => !!apply(clone(s), h),
    // The same game for a device whose version knows no log: run on past the last hit.
    plain: g => g && g.log ? advance(g, g.log[g.log.length - 1].at) : g,
    // Hits travel twice: as an action, which always arrives, and with the live messages, which don't
    // wait for lost ones. pack: hits to a live message's `h`; acts: the actions in a live message.
    pack: hits => hits.map(h => [h.at, ...names.map(k => h[k])]),
    acts: data => !data || !Array.isArray(data.h) ? [] : data.h.slice(-RESEND).filter(Array.isArray)
      .map(([at, ...v]) => ({ t: "hit", at, ...Object.fromEntries(names.map((k, i) => [k, v[i]])) })),
  };
}

// The game as one device sees it, for the view. It has the host's last state and the hits it knows of
// beyond that (its own at once, the others' as they are heard), and runs two moments of it:
//   the present  what its own player plays against, never waiting for the network
//   the shown    what is drawn, up to `lag` ms earlier. While the puck is another player's to hit, what
//                they did takes a moment to arrive; showing it that much later lets their hit arrive
//                before the moment it happened is drawn, so nothing has to be taken back. The lag
//                grows and shrinks gradually, so things only look a little slower or faster.
// `moved(was, is)` is called when news changes what was already shown, for the view to hide the jump.
const GROW = .4, SHRINK = .5;    // ms of lag per ms
const MAX_LAG = 400;
const LOST_MS = 1500;            // the host never took this hit in
const RESET_MS = 50;             // the clock was put back by more than this
export class Timeline {
  constructor(net, moved = () => {}) { this.net = net; this.moved = moved; this.base = null; this.shown = null; this.hits = []; this.lag = 0; this.was = null; this.present = null; }

  // The game at time t by all we know.
  build(t) {
    const s = clone(this.base);
    for (const { h } of this.hits) this.net.insert(s, h);
    return this.net.stepTo(s, t);
  }
  rebuild() {
    const was = this.shown;
    this.shown = this.build(Math.max(was.t, this.base.t));
    this.moved(was.t < this.shown.t ? this.net.advance(was, this.shown.t) : was, this.shown);
  }

  // The host's state.
  rebase(g, now) {
    if (g === this.base) return;
    this.base = g;
    this.hits = this.hits.filter(o => o.h.at > g.t);
    if (this.shown) this.rebuild(); else this.shown = this.build(this.net.snap(now));
  }

  // A hit by any seat; false if it's no news.
  add(h, now) {
    if (!h || !this.base || this.base.done || h.at <= this.base.t || this.hits.some(o => this.net.same(o.h, h))) return false;
    this.hits.push({ h, made: now });
    if (this.shown.done || h.at <= this.shown.t) this.rebuild(); else this.net.insert(this.shown, h);
    return true;
  }

  // Starts a frame: the present at time `from`, for the view to run on to now.
  open(from, now) {
    const kept = this.hits.filter(o => now - o.made < LOST_MS || (this.base.log || []).some(h => this.net.same(h, o.h)));
    if (kept.length < this.hits.length) { this.hits = kept; this.rebuild(); }
    if (this.shown.t - now > RESET_MS) { this.shown = this.build(this.net.snap(now)); this.lag = 0; }
    return this.present = this.net.advance(this.shown, from);
  }
  // This device's player hits, in the present.
  hit(seat, a, now) {
    const h = this.net.hit(seat, a), t = this.present.t;
    if (!h || !this.net.counts(this.present, h) || !this.add(h, now)) return null;
    this.present = this.net.advance(this.shown, t);
    this.mine = true;
    return h;
  }
  // Ends a frame: the state to draw at `now`. `target`: the lag wanted; `sure(was, is)`: whether to show
  // what comes next yet.
  show(now, target, sure = () => true) {
    const { net } = this, ms = this.was === null ? 0 : Math.max(0, now - this.was), to = net.snap(now);
    this.was = now;
    if (this.mine) {
      // Its own hit shows at once.
      this.mine = false;
      const before = net.advance(this.shown, net.snap(now - this.lag));
      this.lag = 0;
      this.shown = net.advance(this.shown, to);
      if (before.t < to) this.moved(before, this.shown);
      return this.shown;
    }
    const want = Math.min(MAX_LAG, target);
    this.lag = want > this.lag ? Math.min(want, this.lag + ms * GROW) : Math.max(want, this.lag - ms * SHRINK);
    const next = net.advance(this.shown, Math.max(this.shown.t, net.snap(now - this.lag)));
    if (sure(this.shown, next)) this.shown = next;
    else this.lag = Math.max(this.lag, now - this.shown.t);
    return this.shown;
  }

  // This seat's latest hits, to repeat in its live messages.
  recent(seat, now) { return this.hits.filter(o => o.h.seat === seat && now - o.made < RESEND_MS).slice(-RESEND).map(o => o.h); }
}
