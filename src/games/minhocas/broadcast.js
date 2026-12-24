// The instant replay's television trimmings: everything over the map while view.js runs the film again.
// broadcast() puts it up and gives back {at(ms), close()}. All of it is decoration, so how it moves is
// left to style.css (.mn-tv); at() only says when the call comes.
//   g, after: the game before and after the action    s: what it did (scene, replays.js)
//   m, stars: the moment and its earthworms    c: the cut    skip(): someone has seen enough
import { WEAPONS } from "./weapons.js";
import { WIPE } from "./replays.js";
import { worm, props } from "./art.js";
import { SKIP, keyOf, capSvg } from "./keys.js";
import { el } from "../../utils.js";
import { scope, who, num } from "../../i18n.js";

const { t: tx, msg, tr } = scope("minhocas");

const EARLY = 600;                    // ms before it can be skipped, so nobody does with their last shot's key
const FANS = 15, BITS = 36;
const pick = (list, n) => list[n % list.length];

// The numbers on the card, one entry each, with the value or null when there's none; the first three
// that apply are shown, then one of the SILLY ones.
//   d: {a: the action, stars, far, shot: the frame of the first shot in flight, top: the star's top speed}
const deg = ({ vx, vy }) => Math.round(Math.atan2(-vy, Math.abs(vx)) * 180 / Math.PI);
const STATS = [
  { label: msg("Pitch"), value: d => d.a.w ? tr(WEAPONS[d.a.w].name) : null },
  { label: msg("Exit velocity"), value: d => d.top > 1 ? tx("{n} km/h", { n: num(Math.round(d.top * 23)) }) : null },
  { label: msg("Launch angle"), value: d => d.shot ? num(deg(d.shot)) + "°" : null },
  { label: msg("Distance"), value: d => d.far > 40 ? tx("{n} earthworms", { n: num(Math.round(d.far / 16)) }) : null },
  { label: msg("Damage"), value: d => num(d.stars.reduce((n, v) => n + v.dmg, 0)) },
];
const SILLY = [
  { label: msg("Dignity left"), value: () => "0%" },
  { label: msg("Compost value"), value: d => tx("{n} kg", { n: num(3 + d.n % 9) }) },
  { label: msg("Dirt in the eyes"), value: () => tx("Plenty") },
  { label: msg("Smell"), value: () => tx("Burnt lettuce") },
  { label: msg("Chance of a sequel"), value: d => num(61 + d.n % 38) + "%" },
];
const SPONSORS = [
  msg("This replay is brought to you by Dirt. Dirt: it's everywhere!"),
  msg("Slug & Sons Life Insurance: sorry, not for earthworms."),
  msg("Try new Compost Light! Now with 20% less banana peel."),
  msg("The Early Bird restaurant: we'd love to have you for breakfast."),
  msg("Hats by Leaf. If it falls off a tree, it's in fashion."),
];

// ---- What a home run (homerun.js) has too: each puts itself in `show`, inside an .mn-tv ----------------

const add = (cls, text, to) => { const e = el("div", cls, text); to.append(e); return e; };
// The crowd, in the teams' colours, one of them with a sign for its mother.
export function crowd(show, g, n) {
  const box = add("mn-tv-crowd", null, show);
  for (let i = 0; i < FANS; i++) {
    const f = add("", null, box);
    f.style.animationDelay = i * 90 + "ms";
    f.innerHTML = `<svg viewBox="-12 -20 24 22" aria-hidden="true"><g transform="scale(${i % 3 ? 1 : -1} 1)">${worm(g.players[i % g.players.length].color)}</g></svg>`;
    if (i === 3 + n % 9) add("", tx("HI MUM!"), f);
  }
}
// The umpire and the call, seen once the .mn-tv is `called`.
export function shout(show, { call, line }) {
  const box = add("mn-tv-call", null, show);
  box.innerHTML = `${props.burst}<div class="mn-tv-ump">${props.umpire}</div>`;
  const words = tr(call);
  add("mn-tv-shout", words, box).style.setProperty("--fit", Math.min(1, 17 / words.length));   // a long call still fits the width
  add("mn-tv-line", line, box);
}
export function confetti(show, g, color) {
  const bits = add("mn-tv-bits", null, show), colors = ["#f2b632", "#fff", color, ...g.players.map(p => p.color)];
  for (let i = 0; i < BITS; i++) {
    const b = el("i");
    b.style.cssText = `left:${i * 37 % 100}%;background:${colors[i % colors.length]};animation-delay:${i * 53 % 700}ms;animation-duration:${1300 + i * 71 % 900}ms`;
    bits.append(b);
  }
}

export function broadcast(wrap, { g, after, a, s, m, stars, c, frames, n, reduced, skip }) {
  const tv = el("div", "mn-tv" + (reduced ? " mn-calm" : "")), t0 = performance.now(), name = who(g.players[g.turn].name);
  tv.style.setProperty("--call", m.color);
  tv.style.setProperty("--wipe", WIPE + "ms");

  const show = add("mn-tv-show", null, tv), live = add("mn-tv-live", null, show);
  live.append(el("i"), el("b", "", tx("INSTANT REPLAY")));

  // The scoreboard, which only finds out at the call.
  const bug = add("mn-tv-bug", null, show), health = (g, t) => g.worms[t].reduce((n, b) => n + b.hp, 0);
  add("", tx("Round {n}", { n: g.round }), bug);
  const rows = g.players.map((p, t) => {
    const r = add("mn-tv-team", null, bug), hp = el("b", "", num(health(g, t)));
    const dot = el("i"); dot.style.background = p.color;
    r.append(dot, el("span", "", who(p.name)), hp);
    return { r, hp, t };
  });

  // The card.
  const card = add("mn-tv-card", null, show), star = stars[0], flying = frames.find(f => f.shots.length);
  let top = 0;
  for (let i = Math.max(1, star.hit); i < frames.length; i++) {
    const [x0, y0] = frames[i - 1].worms[star.k], [x, y] = frames[i].worms[star.k];
    top = Math.max(top, Math.hypot(x - x0, y - y0));
  }
  const d = { a, stars, n, far: Math.max(s.far, star.flew), shot: s.thrown && flying ? flying.shots[0] : null, top };
  const lines = STATS.map(x => [x.label, x.value(d)]).filter(([, v]) => v !== null).slice(0, 3);
  const silly = pick(SILLY, n);
  for (const [label, value] of [...lines, [silly.label, silly.value(d)]]) {
    const r = add("", null, card);
    r.append(el("span", "", tr(label)), el("b", "", value));
  }

  crowd(show, g, n);
  const ticker = add("mn-tv-ticker", null, show);
  ticker.append(el("span", "", tr(pick(SPONSORS, n))));

  shout(show, { call: m.call, line: tr({ ...pick(m.lines, n), v: { name, n: stars.length } }) });
  if (!reduced) confetti(show, g, m.color);

  const x = el("button", "mn-tv-skip"); x.type = "button";
  x.innerHTML = `<span class="mn-keys">${capSvg(Object.keys(SKIP.keys)[0])}</span>${tr(SKIP.name)}`;
  show.append(x);
  // A giant ball crosses the screen, and the picture changes behind its stripes.
  const wipe = () => { if (!reduced) add("mn-tv-wipe", null, tv).innerHTML = props.ball; };
  wipe();
  wrap.append(tv);

  const enough = () => { if (performance.now() - t0 > EARLY) skip(); };
  const key = e => {
    if (!SKIP.keys[keyOf(e)] || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest("input, textarea, select, button, a, [contenteditable]")) return;
    e.preventDefault();
    enough();
  };
  tv.addEventListener("click", enough);
  document.addEventListener("keydown", key);
  let called = false, leaving = false;
  return {
    at(ms) {
      tv.classList.toggle("on", ms >= WIPE / 2);
      if (!called && ms >= c.call) {
        called = true;
        tv.classList.add("called");
        for (const { r, hp, t } of rows) { const now = num(health(after, t)); if (hp.textContent !== now) { hp.textContent = now; r.classList.add("hit"); } }
      }
      if (!leaving && ms >= c.ms - WIPE / 2) { leaving = true; wipe(); }
    },
    // Over: at once when skipped, else the last wipe still gets to the other side.
    close(now) {
      document.removeEventListener("keydown", key);
      if (now || reduced) return tv.remove();
      show.remove();
      tv.classList.add("over");
      setTimeout(() => tv.remove(), WIPE / 2 + 50);
    },
  };
}

// What the commentator draws on the picture, in map units, up to step i of the film: the shot's and the
// star's way as dots, and a ring round the star while `ring` (0..1, how much of it is drawn).
export function chalk(frames, star) {
  const dots = [];
  for (let i = 0; i < frames.length; i += 4) {
    const f = frames[i], shot = f.shots[0], b = f.worms[star.k];
    if (shot) dots.push([i, shot.x, shot.y, "#fff"]);
    if (i > star.hit && b[4]) dots.push([i, b[0], b[1] - 8, "#f2b632"]);
  }
  return (i, x, y, ring) => dots.filter(d => d[0] <= i).map(d => `<circle cx="${d[1]}" cy="${d[2]}" r="2.6" fill="${d[3]}" stroke="#24160f" stroke-width=".8"/>`).join("")
    + (ring > 0 ? `<path d="M${x - 20} ${y - 2}c-3-24 38-30 42-7 3 24-40 26-43 4-1-9 6-17 15-20" pathLength="1" stroke-dasharray="${Math.min(1, ring)} 2" class="mn-ring"/>` : "");
}
