// Which turns are worth an instant replay, and how long it runs. The rules (rules.js) ask after every
// action and keep the best of the turn as `reel` {k, n: the action's number}, so every device shows the
// same one and the next turn's clock waits for it; the view (view.js, broadcast.js) shows it.
//
// MOMENTS is the one table, the best first: a new moment is one more entry.
//   k       kept in the state
//   who     the earthworms it's about, the star first, given what happened (scene); none: not that moment
//   from    "hit" (when left out) or "out": what the slow motion is on, the star hit or gone
//   color   behind the call
//   call    what the umpire shouts    lines: what the commentator adds; {name} played, {n} is how many
// Only + - * / and Math.sqrt here too, since the clock depends on it.
import { WEAPONS } from "./weapons.js";
import { scope } from "../../i18n.js";

const { msg } = scope("minhocas");
const atLeast = (n, list) => list.length >= n ? list : [];
const dealt = list => list.reduce((a, v) => a + v.dmg, 0);

export const MOMENTS = [
  { k: "grand", who: s => atLeast(2, s.foes.filter(v => v.gone)), color: "#7a4fb0", call: msg("GRAND SLAM!"),
    lines: [msg("{n} earthworms gone in one swing!"), msg("Somebody wake the gardener!")] },
  { k: "splash", who: s => s.foes.filter(v => v.drowned), from: "out", color: "#2f7fc4", call: msg("SPLASH HIT!"),
    lines: [msg("Out of the park and into the sea!"), msg("Get that earthworm a towel!")] },
  { k: "homer", who: s => s.foes.filter(v => v.gone), color: "#d6453d", call: msg("HOME RUN!"),
    lines: [msg("Going, going… composted!"), msg("That earthworm is not coming back!")] },
  { k: "out", who: s => s.own.filter(v => v.gone), color: "#333a44", call: msg("YOU'RE OUT!"),
    lines: [msg("{name} just retired one of their own!"), msg("Lovely swing. Wrong team.")] },
  { k: "triple", who: s => atLeast(3, s.foes), color: "#e07a2c", call: msg("TRIPLE PLAY!"),
    lines: [msg("{n} earthworms, one swing!"), msg("Nobody on base is safe!")] },
  { k: "fly", who: s => s.foes.filter(v => v.flew >= 240), color: "#2f7fc4", call: msg("FLY BALL!"),
    lines: [msg("Somebody get that earthworm a boarding pass!"), msg("Air traffic control has been told!")] },
  { k: "moon", who: s => s.thrown && s.far >= 700 ? s.foes.filter(v => v.dmg >= 25) : [], color: "#7a4fb0", call: msg("MOONSHOT!"),
    lines: [msg("All the way from the garden next door!"), msg("That one had its own postcode!")] },
  { k: "double", who: s => dealt(s.foes) >= 45 ? atLeast(2, s.foes) : [], color: "#e07a2c", call: msg("DOUBLE PLAY!"),
    lines: [msg("Two for the price of one!"), msg("Nobody on base is safe!")] },
  { k: "heat", who: s => s.foes.filter(v => v.dmg >= 48), color: "#d6453d", call: msg("STEEE-RIKE!"),
    lines: [msg("Right in the segments!"), msg("They felt that one in the car park!")] },
  { k: "foul", who: s => s.foes.length ? [] : s.own.filter(v => v.dmg >= 20), color: "#4f7d3a", call: msg("FOUL BALL!"),
    lines: [msg("{name} takes aim at… {name}?"), msg("The umpire is looking away, out of politeness.")] },
];
export const momentOf = k => MOMENTS.find(m => m.k === k);
const rank = k => MOMENTS.findIndex(m => m.k === k);

// What an action did, out of its recording (rules.js play, from game g): the earthworms it hurt or
// finished off, foes and own, each {k: its place in the frames, team, dmg, hit and out (frames), gone,
// drowned, flew}; how far off the first foe was hit; whether it was thrown there.
export function scene(g, a, rec) {
  const { frames } = rec, end = frames[frames.length - 1], all = [];
  if (!end) return { foes: [], own: [], far: 0, thrown: false };
  let k = 0;
  g.worms.forEach((team, t) => team.forEach((b, i) => {
    const at = k++;
    if (b.hp <= 0) return;
    const hurts = rec.events.filter(e => e.k === "hurt" && e.team === t && e.i === i), gone = end.worms[at][5];
    if (!hurts.length && !gone) return;
    const out = gone ? frames.findIndex(f => f.worms[at][5]) : -1, hit = hurts.length ? Math.min(hurts[0].at, frames.length - 1) : out;
    const [x0, y0] = frames[Math.max(0, hit - 1)].worms[at], [x, y] = end.worms[at];
    all.push({ k: at, team: t, dmg: hurts.reduce((n, e) => n + e.n, 0), hit, out, gone, drowned: gone && y >= g.water, flew: Math.sqrt((x - x0) * (x - x0) + (y - y0) * (y - y0)) });
  }));
  const foes = all.filter(v => v.team !== g.turn), own = all.filter(v => v.team === g.turn);
  let me = g.cur[g.turn], far = 0;
  for (let t = 0; t < g.turn; t++) me += g.worms[t].length;
  if (foes.length) {
    const f = frames[foes[0].hit].worms, dx = f[foes[0].k][0] - f[me][0], dy = f[foes[0].k][1] - f[me][1];
    far = Math.sqrt(dx * dx + dy * dy);
  }
  return { foes, own, far, thrown: a.t === "fire" && WEAPONS[a.w].kind === "throw" };
}

// The best moment of a scene, or null.
export const moment = s => MOMENTS.find(m => m.who(s).length) || null;
// The turn's reel after its action number n, `was` being the one so far.
export function reelOf(was, g, a, rec, n) {
  const m = moment(scene(g, a, rec));
  return m && (!was || rank(m.k) < rank(was.k)) ? { k: m.k, n } : was;
}

// ---- The cut --------------------------------------------------------------------------------------

export const WIPE = 900, HOLD = 1100;     // ms: a wipe crossing the screen, and the last picture kept
const LEAD = 70, SLOW = 14, AFTER = 95, RATE = .2;   // steps before the hit, in slow motion on either side, and after
export const REEL_MS = 8000;              // the longest it takes; the clock waits this long
// Pieces of the recording [first step, last step, speed], and when things happen (ms from the start of the
// first wipe, whose middle is the cut): slow and call (the umpire), and when it's all over, `ms`.
export function cut(steps, key, DT) {
  const from = Math.max(-25, key - LEAD), to = Math.max(key, Math.min(steps - 1, key + AFTER));
  const parts = [[from, key - SLOW, 1], [key - SLOW, Math.min(to, key + SLOW), RATE], [key + SLOW, to, 1]].filter(([a, b]) => b > a);
  const timeOf = i => parts.reduce((ms, [a, b, rate]) => ms + Math.max(0, Math.min(i, b) - a) * DT / rate, WIPE / 2);
  return {
    from, slow: timeOf(key - SLOW), call: timeOf(key + SLOW / 2), ms: timeOf(to) + HOLD + WIPE / 2,
    // The step shown at t ms, and how fast it's going.
    at(t) {
      t -= WIPE / 2;
      if (t <= 0) return [from, 1];
      for (const [a, b, rate] of parts) { const ms = (b - a) * DT / rate; if (t < ms) return [a + t * rate / DT, rate]; t -= ms; }
      return [to, 1];
    },
  };
}
