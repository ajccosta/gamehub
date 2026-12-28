// A game played straight from the controller: its view's `pad` says what each button does (games/index.js), and
// this calls it. What a button started is always ended: on letting go, when the controller drops out, when the
// tab goes to the background and when the game stops taking input.
//
// A control: { on, name, do(seat, value, more) }
//   on     a button's name, a list of them that all do it, or a stick (move, lstick, aim, dpad)
//   name   what it does, for the hints: msg("Jump"), or a function (game, ctx) -> msg or null to leave it out now
//   do     button: (seat, true or false); with `amount`, (seat, 0..1) each time it changes
//          stick: (seat, {x, y}, {dt}) on every frame it's held out, and once with zeros when it's back
//   every  a button's `do` too on every frame it's held: (seat, true, {dt}), dt being seconds
//   steer  true on a stick that steers: a phone shows two keys to hold in its place, turning it from side to side
//   gone   in the last argument when it ends without being let go (the controller dropped out, the tab was left)
//   again  a button's `do(seat, true)` repeats while it's held
import { STICKS } from "./layouts.js";
import { elsewhere } from "../hands.js";

const list = on => Array.isArray(on) ? on : [on];
export const isStick = on => typeof on === "string" && on in STICKS;

// The seat a controller plays: with `turns`, whoever's turn it is; otherwise one seat of this device each.
// `owner`: the device of a player of the room who is a controller here (controllers.js), which plays for them alone.
export function seatFor(spec, n, game, state, ctx, owner) {
  const theirs = i => { const s = ctx.seats && ctx.seats[i]; return owner ? !!s && s.ctrl === owner : !s || !elsewhere(s); };
  const seats = (spec.seats ? spec.seats(state, ctx) : ctx.mine).filter(theirs);
  if (!seats.length) return -1;
  if (spec.turns) { const turn = game.turnOf(state); return seats.includes(turn) ? turn : spec.turns === "any" ? seats[0] : -1; }
  return n < seats.length ? seats[n] : seats[0];
}

export function makeDirect() {
  const live = new Map();   // "pad/control" -> () => end it
  const drop = (key, gone) => { const end = live.get(key); live.delete(key); if (end) end(gone); };
  const release = (of = () => true) => { for (const key of [...live.keys()]) if (of(key)) drop(key, true); };
  return {
    release,
    // pads as read, spec: view.pad, dt in seconds
    step(pads, spec, game, state, ctx, dt) {
      const plays = new Set(pads.map(p => p.index + "/"));
      release(key => !plays.has(key.slice(0, key.indexOf("/") + 1)));
      let n = 0;
      pads.forEach(pad => {
        const owner = pad.raw && pad.raw.owner, seat = seatFor(spec, owner ? 0 : n++, game, state, ctx, owner);
        spec.controls.forEach((c, i) => {
          if (!c.do) return;
          const key = pad.index + "/" + i, held = live.get(key);
          if (held && held.seat !== seat) drop(key, true);
          if (seat < 0) return;
          const more = { dt, game: state, ctx, pad };
          const start = end => live.set(key, Object.assign(end, { seat }));
          if (isStick(c.on)) {
            const v = pad.stick(c.on);
            if (v.x || v.y) { if (!live.has(key)) start(gone => c.do(seat, { x: 0, y: 0 }, { ...more, dt: 0, gone })); c.do(seat, v, more); }
            else drop(key);
          } else if (c.amount) {
            const v = Math.max(...list(c.on).map(b => pad.amount(b) < .04 ? 0 : pad.amount(b)));
            const h = live.get(key);
            if (v > 0) { if (!h) start(gone => c.do(seat, 0, { ...more, gone })); if (!h || Math.abs(h.v - v) > .01) { live.get(key).v = v; c.do(seat, v, more); } }
            else drop(key);
          } else {
            const on = list(c.on).some(b => pad.on(b)), was = live.has(key);
            if (on && !was) { start(gone => c.do(seat, false, { ...more, gone })); c.do(seat, true, more); }
            else if (on && (c.every || c.again && list(c.on).some(b => pad.again(b)))) c.do(seat, true, more);
            else if (!on) drop(key);
          }
        });
      });
    },
  };
}
