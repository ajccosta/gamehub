// Mortágua: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, SETTINGS, WEAPON_KEYS } from "./rules.js";
import { icon, itemSvg } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("mortagua");

export const legend = WEAPON_KEYS.map(k => itemSvg(k, "mt-ico mt-inline")).join("");

export default {
  id: "mortagua",
  name: "Mortágua",
  category: "action",
  emoji: "🧟",
  icon,
  tagline: "Back to back in a walled yard, hold off the dead wave after wave.",
  minPlayers: 1,
  maxPlayers: 4,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Run with the <b>arrow keys</b> or <b>WASD</b> and shoot with <b>space</b> (or F) the way you face; hold the trigger to back off or sidestep still facing the same way. <b>Q</b> and <b>E</b> change weapon. On a phone, a stick runs and buttons shoot and change weapon.",
    "The dead walk in through the gaps in the wall, more each wave, and devils stop to throw fireballs three at a time. Kill them in a quick run for a <b>score multiplier</b>; long runs level you up, every other level with a new weapon and an upgrade to one in hand on the levels between: " + legend + ". Crates block the way; barrels burst when shot, mines when stepped on, charge packs after a moment. The dead leave ammo and first aid behind.",
    "Watch your aim: bullets and blasts hurt <b>friends too</b>, and a hit stuns anyone for a moment.",
    "<b>Together</b>, a fallen player comes back after a few seconds while anyone is standing, and the game ends when everyone is down at once. <b>Against each other</b>, the first to knock the others out enough times wins. Computer players join from the lobby.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(g.mode === "versus" ? g.p[i].frags : g.p[i].score),
  stillBoard: true,
  status(g) {
    if (g.done) return t("Game over");
    return g.mode === "versus" ? t("Against each other: first to {n} knockouts", { n: g.frags }) : t("Wave {n}: hold them off together", { n: g.wave.n || 1 });
  },
  result(g) {
    if (!g.done) return null;
    const versus = g.mode === "versus", w = g.winners[0], computer = versus && g.players[w].computer;
    return {
      winners: versus && !computer ? [w] : [],
      ...(!versus ? { title: t("Overrun in wave {n}", { n: g.wave.n }) } : computer && { title: t("The computer wins") }),
      lines: g.players.map((p, i) => {
        const line = { name: p.name, n: versus ? g.p[i].frags : g.p[i].score, kills: g.p[i].kills };
        if (versus) return p.out ? t("{name}: {n} {n|knockout|knockouts} (left)", line) : t("{name}: {n} {n|knockout|knockouts}", line);
        return p.out ? t("{name}: {n} points, {kills} down (left)", line) : t("{name}: {n} points, {kills} down", line);
      }),
    };
  },
  view,
  sounds: SOUNDS,
  recording: { mine: true },
  demo,
  ai,
};
