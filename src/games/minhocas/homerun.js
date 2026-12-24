// A home run: an earthworm knocked off the map, called live while it's still in the air. The view plays
// the action as ever; this finds the flights in its recording (flights) and puts the ballpark over them
// (homeRun). Only pictures and sound: the rules know nothing of it, so nothing in a game depends on it.
import { W } from "./land.js";
import { DT, BODY } from "./sim.js";
import { BEAT, WIPE } from "./replays.js";
import { SOUNDS } from "./sounds.js";
import { crowd, shout, confetti } from "./broadcast.js";
import { play } from "../../sound.js";
import { el } from "../../utils.js";
import { scope, who, num } from "../../i18n.js";

const { t: tx, msg, tr } = scope("minhocas");

const AIR = 20, FAR = 60;             // the steps in the air and the way across that make it more than a slip
export const TAIL = BEAT + WIPE / 2;  // ms the call stays up after the splash: until a replay's wipe covers it
const LATE = 500;                     // ms past which a sound isn't worth making any more

// The flights off the map in what an action (from game g) recorded: {k: the earthworm's place in the
// frames, team, from and out: the steps it took off and went under, at: where it was on each}.
export function flights(g, rec) {
  const { frames, events, walked } = rec, list = [];
  let k = -1;
  g.worms.forEach((team, t) => team.forEach((b, i) => {
    k++;
    const out = b.hp > 0 ? frames.findIndex(f => f.worms[k][5]) : -1;
    if (out <= walked || frames[out].worms[k][1] < g.water) return;
    let from = out;
    while (from > walked && frames[from - 1].worms[k][4]) from--;
    const at = frames.slice(from, out + 1).map(f => [f.worms[k][0], f.worms[k][1]]), [x0] = at[0], [x] = at[at.length - 1];
    if (out - from < AIR || Math.abs(x - x0) < FAR && x >= 0 && x < W) return;
    if (events.some(e => e.k === "hurt" && e.team === t && e.i === i && e.at >= walked && e.at <= out)) list.push({ k, team: t, from, out, at });
  }));
  return list;
}
// What the camera should have in the picture: [x, y, width, height], with some air round the flights.
export function framing(list) {
  const at = list.flatMap(f => f.at), xs = at.map(p => p[0]), ys = at.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - 40, y1 = Math.max(...ys);
  return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 200, y1 - y0 + 120];
}

// What's shouted, the first that fits: {name} played, {n} is how many flew.
export const CALLS = [
  { is: (list, turn) => list.length > 1, color: "#7a4fb0", call: msg("HOME RUNS!"),
    lines: [msg("{n} earthworms out of the park!"), msg("It's raining earthworms!")] },
  { is: (list, turn) => list[0].team === turn, color: "#333a44", call: msg("HOME RUN!"),
    lines: [msg("{name}, that was one of yours!"), msg("Right distance, wrong earthworm!")] },
  { is: () => true, color: "#d6453d", call: msg("HOME RUN!"),
    lines: [msg("Out of the garden, over the fence, gone!"), msg("Hope it packed a snorkel!"), msg("The birds are asking for its autograph!")] },
];

// The ballpark over the map `wrap`, for the flights `list` of game g's action number n, the first of them
// taking off at t0 (ms). at(now) moves it on, and is false once it's over; close() is for when something
// else comes along.
export function homeRun(wrap, { g, list, n, t0, reduced, quiet }) {
  const c = CALLS.find(c => c.is(list, g.turn)), from = Math.min(...list.map(f => f.from)), out = Math.max(...list.map(f => f.out)), air = (out - from) * DT;
  const tv = el("div", "mn-tv mn-hr on" + (reduced ? " mn-calm" : "")), show = el("div", "mn-tv-show");
  tv.style.setProperty("--call", c.color);
  crowd(show, g, n);
  const far = el("div", "mn-hr-far"), word = el("div", "mn-hr-word");
  show.append(far, word);
  tv.append(show); wrap.append(tv); wrap.classList.add("mn-homer");
  const star = list.reduce((a, b) => Math.abs(b.at.at(-1)[0] - b.at[0][0]) > Math.abs(a.at.at(-1)[0] - a.at[0][0]) ? b : a);
  const sound = (k, ...a) => { if (!quiet) play(SOUNDS[k], ...a); };
  const say = t => { const w = el("b", null, t); word.replaceChildren(w); };

  // What happens when, in ms from the hit.
  const plan = [
    [0, () => { sound("crack"); sound("flight", air / 1000); }],
    [air * .2, () => say(tx("GOING…"))],
    [air * .6, () => say(tx("GOING…##again"))],
    [air, () => {
      word.remove();
      shout(show, { call: c.call, line: tr({ ...c.lines[n % c.lines.length], v: { name: who(g.players[g.turn].name), n: list.length } }) });
      if (!reduced) confetti(show, g, c.color);
      tv.classList.add("called");
      sound("splash"); sound("cheer"); sound("organ");
    }],
    [air + TAIL - 250, () => tv.classList.add("fade")],
  ];
  const close = () => { tv.remove(); wrap.classList.remove("mn-homer"); };
  return {
    list, from, out, box: framing(list),
    at(now) {
      const ms = now - t0;
      // A device that was away catches up in silence.
      while (plan.length && plan[0][0] <= ms) { const [due, go] = plan.shift(); if (ms - due > LATE) quiet = true; go(); }
      const i = Math.max(0, Math.min(star.at.length - 1, Math.floor(ms / DT) - (star.from - from))), [x0, y0] = star.at[0], [x, y] = star.at[i];
      const text = tx("{n} earthworms", { n: num(Math.round(Math.hypot(x - x0, y - y0) / 16)) });
      if (far.textContent !== text) far.textContent = text;
      if (ms < air + TAIL) return true;
      close();
      return false;
    },
    close,
  };
}

// The way flown up to step i, in map units, at the map's scale; and how to draw a flier: bigger when the
// picture is small, as if it came over the stand, and tumbling.
export const trail = (list, i, scale) => list.map(f => {
  const pts = f.at.slice(0, Math.max(0, i - f.from + 1)).filter((_, k) => k % 2 === 0).map(([x, y]) => `${x} ${y - BODY}`);
  return pts.length > 1 ? `<path d="M${pts.join("L")}" fill="none" stroke="#fff" stroke-width="${3 / scale}" stroke-dasharray="${1 / scale} ${8 / scale}" stroke-linecap="round" opacity=".9"/>` : "";
}).join("");
const PIXELS = 46;                    // how tall a flier gets on screen, at least
export function flier(f, i, scale, still) {
  const k = Math.max(0, Math.min(1, (i - f.from) / (f.out - f.from))), big = Math.max(1.3, Math.min(5, PIXELS / 16 / scale));
  const way = f.at.at(-1)[0] < f.at[0][0] ? -1 : 1;
  return { size: 1 + (big - 1) * Math.sqrt(Math.sin(Math.PI * k)), turn: still ? 0 : way * (i - f.from) * 17 % 360 };
}
