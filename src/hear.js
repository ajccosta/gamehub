// Plays a game's sounds as its state changes, once on each device whoever made the move. A game has a
// table (its module's `sounds`, kept in its sounds.js), one entry per sound, the ones that matter most
// first:
//   { make(kit, ...args),    the sound, made with the hub's kit (sound.js), mostly from games/noises.js
//     when?(was, is),        whether the change from the state shown before to this one makes it: true, or
//                            a number or list that is passed on to make() (how many squares)
//     after? }               ms to wait, or (was, is) -> ms, to go with the view's animation
// An entry without `when` is for the view to play (games/noisy.js). Games with a table also get a soft
// call when the turn comes to somebody on this device, and a sound for the end.
//
// The first state after joining, coming back or opening a game is never news, so nothing is replayed;
// neither is a redraw, as nothing changed. Previews, reviews and recordings don't come through here.
// A game's music (music.js) starts and stops along with them.
import { play, ready } from "./sound.js";
import { music, hush } from "./music.js";
import { notes, fanfare, sad } from "./games/noises.js";

const MOST = 3;           // at most this many sounds for one change
const TURN_GAP = 350;     // the call for your turn waits this long after the move's own sound

export const HUB = {
  turn: { make: kit => notes(kit, [587, 784], { gap: .1, len: .2, gain: .07, type: "sine" }) },
  win: { make: kit => fanfare(kit, { gain: .12, gap: .11, len: .3 }) },
  lose: { make: kit => sad(kit, { gain: .08, len: .3 }) },
  over: { make: kit => notes(kit, [523, 659, 523], { gap: .13, len: .25, gain: .08 }) },
};

// What a change sounds like: [{id, make, args, after}], in the table's order.
export function cues(table, was, is, most = MOST) {
  if (!was || !is || was === is) return [];
  const out = [];
  for (const [id, e] of Object.entries(table)) {
    const hit = e.when && e.when(was, is);
    if (hit === false || hit === undefined || hit === null || hit === 0) continue;
    const after = typeof e.after === "function" ? e.after(was, is) : e.after || 0;
    out.push({ id, make: e.make, args: hit === true ? [] : [hit].flat(), after });
    if (out.length === most) break;
  }
  return out;
}

// How the game ended for the players on this device.
export const ending = (winners, mine) => !mine.length ? "over" : mine.some(i => winners.includes(i)) ? "win" : "lose";

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// One device's ears. `out(make, ...args)` plays; `wait(fn, ms)` returns what `stop` cancels.
export function listener({ out = play, wait = setTimeout, stop = clearTimeout, clock = Date.now, calm = still } = {}) {
  let id = null, was = null, stale = null, seat = -1, owed = false, over = false, until = 0;
  const timers = new Set();
  const later = (ms, make, ...args) => {
    if (!(ms > 0)) { out(make, ...args); return; }
    const t = wait(() => { timers.delete(t); out(make, ...args); }, ms);
    timers.add(t);
  };
  const hush = () => { timers.forEach(t => stop(t)); timers.clear(); };

  // Forgets the state shown, so that the next one isn't news. `old`: a state that may be drawn again
  // before the next one comes.
  function deaf(old = null) {
    hush();
    id = was = null; stale = old; seat = -1; owed = over = false; until = 0;
  }

  function hear(game, g, { raw = g, mine, turn, res, busy }) {
    if (!game.sounds || (stale && raw === stale)) return;
    if (id !== game.id || (over && !res)) deaf();
    const first = !was, now = clock();
    if (first) { id = game.id; over = !!res; }
    else if (was !== g) {
      let list = [];
      try { list = cues(game.sounds, was, g); } catch (e) { console.warn(`${game.id}: no sound`, e); }
      const quick = calm();
      for (const c of list) {
        const ms = quick ? 0 : c.after;
        later(ms, c.make, ...c.args);
        until = Math.max(until, now + ms + TURN_GAP);
      }
    }
    was = g;
    if (turn >= 0 && turn !== seat) {
      // From somebody elsewhere to somebody here: passing one device round needs no call.
      owed = !first && seat >= 0 && !mine.includes(seat) && mine.includes(turn);
      seat = turn;
    }
    if (busy) return;
    if (res) {
      owed = false;
      if (!over) { over = true; later(until - now, HUB[ending(res.winners || [], mine)].make); }
    } else if (owed) { owed = false; later(until - now, HUB.turn.make); }
  }
  return { hear, deaf };
}

const ears = listener();
export function deaf() { ears.deaf(); hush(); }
export function hear(game, g, now) {
  if (game.sounds) ready();
  ears.hear(game, g, now);
  music(game, g, now);
}
