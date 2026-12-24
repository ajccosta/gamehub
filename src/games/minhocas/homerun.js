// A home run: a cool kill (cool.js says which are), called live. The view plays the action as ever; this
// puts the ballpark over it (homeRun), following a flight into the water, or closing in on the earthworm
// whose end wins the game. Only pictures and sound: nothing in a game depends on it.
import { DT, BODY } from "./sim.js";
import { BEAT, WIPE } from "./replays.js";
import { SOUNDS } from "./sounds.js";
import { crowd, shout, confetti } from "./broadcast.js";
import { play } from "../../sound.js";
import { el } from "../../utils.js";
import { scope, who, num } from "../../i18n.js";

const { t: tx, tr } = scope("minhocas");

export const TAIL = BEAT + WIPE / 2;  // ms the call stays up after the kill: until a replay's wipe covers it
const LATE = 500;                     // ms past which a sound isn't worth making any more
export const NEAR = 1.6;              // how much closer than usual the camera gets when nothing flies

// What the camera should have in the picture: [x, y, width, height], with some air round the flights.
export function framing(list) {
  const at = list.flatMap(f => f.at), xs = at.map(p => p[0]), ys = at.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - 40, y1 = Math.max(...ys);
  return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 200, y1 - y0 + 120];
}

// The ballpark over the map `wrap`, for the cool kill c (cool.js) in game g's action number n, whose first
// earthworm was hit at t0 (ms). at(now) moves it on, and is false once it's over; close() is for when something
// else comes along.
export function homeRun(wrap, { g, c, n, t0, reduced, quiet }) {
  const { list, flies } = c, from = Math.min(...list.map(f => f.from)), out = Math.max(...list.map(f => f.out)), air = (out - from) * DT;
  const tv = el("div", "mn-tv mn-hr on" + (reduced ? " mn-calm" : "")), show = el("div", "mn-tv-show");
  tv.style.setProperty("--call", c.color);
  crowd(show, g, n);
  const far = el("div", "mn-hr-far"), word = el("div", "mn-hr-word");
  if (flies) show.append(far, word);
  tv.append(show); wrap.append(tv); wrap.classList.add("mn-homer");
  const star = list.reduce((a, b) => Math.abs(b.at.at(-1)[0] - b.at[0][0]) > Math.abs(a.at.at(-1)[0] - a.at[0][0]) ? b : a);
  const sound = (k, ...a) => { if (!quiet) play(SOUNDS[k], ...a); };
  const say = t => { const w = el("b", null, t); word.replaceChildren(w); };

  // What happens when, in ms from the hit.
  const plan = [
    ...flies ? [
      [0, () => { sound("crack"); sound("flight", air / 1000); }],
      [air * .2, () => say(tx("GOING…"))],
      [air * .6, () => say(tx("GOING…##again"))],
    ] : [],
    [air, () => {
      word.remove();
      shout(show, { call: c.call, line: tr({ ...c.lines[n % c.lines.length], v: { name: who(g.players[g.turn].name), n: list.length } }) });
      if (!reduced) confetti(show, g, c.color);
      tv.classList.add("called");
      if (flies) sound("splash");
      sound("charge"); sound("cheer");
    }],
    [air + TAIL - 250, () => tv.classList.add("fade")],
  ];
  const close = () => { tv.remove(); wrap.classList.remove("mn-homer"); };
  return {
    list, flies, from, out, box: framing(list),
    at(now) {
      const ms = now - t0;
      // A device that was away catches up in silence.
      while (plan.length && plan[0][0] <= ms) { const [due, go] = plan.shift(); if (ms - due > LATE) quiet = true; go(); }
      if (flies) {
        const i = Math.max(0, Math.min(star.at.length - 1, Math.floor(ms / DT) - (star.from - from))), [x0, y0] = star.at[0], [x, y] = star.at[i];
        const text = tx("{n} earthworms", { n: num(Math.round(Math.hypot(x - x0, y - y0) / 16)) });
        if (far.textContent !== text) far.textContent = text;
      }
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
