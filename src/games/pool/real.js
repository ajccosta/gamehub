// Real Pool: the same games, rules and physics as Pool, played standing at the table instead of looking
// down on it (walk.js). Only the way in differs, so all of Pool is here but for what's below. Its texts
// are Pool's too (`lang`), and src/games/realpool/ holds what's looked up by a game's id.
import pool from "./index.js";
import { view } from "./walk.js";
import { SETTINGS, VARIANTS, targetOf, mustCall } from "./rules.js";
import { COLORS as c, ball } from "./art.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("pool");

// The card icon: the table from behind the cue, down on the shot.
const at = (x, y, svg) => `<g transform="translate(${x} ${y})">${svg}</g>`;
const hole = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c.pocket}"/>`;
const CUE = [[80, 91, 1.7], [77, 96, 1.9], [65, 116, 3], [59, 126, 3.6]];   // along it, from the tip: x, y and how thick
const PARTS = [c.tip, c.ferrule, c.stick];
const icon = `<svg viewBox="0 0 172 106" aria-hidden="true"><path d="M0 0H172V106H0Z" fill="#46596b"/>
  <path d="M43 20H129L172 88V106H0V88Z" fill="${c.rail}"/><path d="M50 26H122L166 106H6Z" fill="${c.cushion}"/><path d="M54 30H118L156 106H16Z" fill="${c.cloth}"/><path d="M54 29H118V31H54Z" fill="${c.cushionEdge}"/>
  ${hole(51, 28, 5, 3)}${hole(121, 28, 5, 3)}${hole(29, 63, 5, 5.5)}${hole(143, 63, 5, 5.5)}
  ${[[2, 72, 42, 6.6], [10, 86, 42, 6.6], [3, 100, 42, 6.6], [8, 79, 47, 7.2], [9, 93, 47, 7.2], [1, 86, 53, 8]].map(([id, x, y, r]) => at(x, y, ball("eight", id, r))).join("")}
  ${at(86, 81, ball("eight", 0, 11))}
  ${PARTS.map((fill, i) => { const [x, y, r] = CUE[i], [u, v, s] = CUE[i + 1]; return `<path d="M${x - r} ${y - r * .6}L${x + r} ${y + r * .6}L${u + s} ${v + s * .6}L${u - s} ${v - s * .6}Z" fill="${fill}"/>`; }).join("")}</svg>`;

export default {
  ...pool,
  id: "realpool",
  lang: "pool",
  name: "Real Pool",
  sub: "3d",
  added: "2026-12-24",
  icon,
  tagline: "Walk round the table, get down behind the cue and aim by eye.",
  rules: [
    "You are standing at the table. <b>Drag to walk round it</b>, up or down to raise or lower your head, and pinch (or use the mouse's wheel) to step closer or back. The cue points from where you stand over the white; <b>tap a ball or a pocket</b> to walk round to the line for it.",
    "Press <b>Get down</b> to bend over the cue. Now a drag turns it a little at a time, and the wheel beside the table by a hair. <b>Pull the cue back in the power bar and let go</b> to strike; let go near the top to think again. <b>Stand up</b> to look at the shot from somewhere else.",
    "There are <b>no lines to help you</b>, as on a real table: judge the angle by eye. <b>Aim assist</b> in the settings puts them on the cloth. The small white ball is where the cue hits: high makes the white follow, low makes it come back, and the sides change how it leaves the cushions.",
    ...pool.rules.slice(2),
  ],
  settings: SETTINGS.map(s => s.key === "aim" ? { ...s, def: "off", summary: v => v === "off" ? "" : v === "first" ? t("short aim assist") : t("with aim assist") } : s),
  // A game without the setting would have all the lines.
  newGame: (players, settings, now) => pool.newGame(players, { aim: "off", ...settings }, now),
  status(g, ctx) {
    if (g.done || !ctx.mine.includes(g.turn) || g.players[g.turn].computer) return pool.status(g, ctx);
    const what = { game: g.sides ? `${t("Team {n}", { n: g.sides[g.turn] + 1 })} · ${tr(VARIANTS[g.variant].name)}` : VARIANTS[g.variant].name, target: targetOf(g) };
    if (mustCall(g)) return t("{game}, {target}: pick the pocket you're going for, get down behind the white, then pull the cue back and let go", what);
    return g.inHand ? t("{game}, {target}: place the white, get down behind it, then pull the cue back and let go", what)
      : t("{game}, {target}: walk round to line it up, get down, then pull the cue back and let go", what);
  },
  view,
};
