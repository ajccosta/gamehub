// Corroios: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, net, solo, metres, running, SETTINGS, PLAYERS } from "./rules.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { MUSIC } from "./music.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t } = scope("corroios");

export default {
  id: "corroios",
  name: "Corroios",
  category: "action",
  sub: "2d",
  added: "2026-12-24",
  emoji: "🙃",
  icon,
  tagline: "Run on the floor or the ceiling: one button turns your gravity over.",
  minPlayers: 1,
  maxPlayers: PLAYERS,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "You run by yourself. One button <b>turns your gravity over</b>, so you run on the floor or under the ceiling: <b>space</b>, a click or a tap anywhere. Players sharing a keyboard each have their own key, shown under the track.",
    "You can only turn over <b>standing on something</b>. Press just before you land and you turn as you do.",
    "Holes in the floor and the ceiling drop you off the track. A wall holds you back, and the <b>drone</b> at the left edge catches whoever falls behind; get clear and you slowly catch up. It all gets faster and faster.",
    "Runners are solid: you can't pass <b>through</b> the one ahead, but you can run <b>on top</b> of one another, and turn over from there. Yellow <b>arrows</b> quicken you for a moment.",
    "Everybody runs the same track. The last one running wins the round, and the first to enough rounds wins. <b>Alone</b>, see how far you get. Computer players join from the lobby.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  shared: net,
  turnOf: () => -1,
  score: (g, i) => String(solo(g) ? metres(g.p[i]) : g.wins[i]),
  stillBoard: true,
  status(g) {
    if (g.done) return t("Game over");
    if (g.end && !solo(g)) return t("{name} wins the round", { name: g.players[g.end.winner].name });
    return solo(g) ? t("Stay ahead of the drone") : t("Round {n}: {left} running, first to {target}", { n: g.round, left: running(g).length, target: g.target });
  },
  result(g) {
    if (!g.done) return null;
    const w = g.winners[0], computer = w !== undefined && g.players[w].computer;
    if (solo(g)) return { winners: [], title: t("You ran {n} metres", { n: metres(g.p[0]) }), lines: [t("{name}: {n} m", { name: g.players[0].name, n: metres(g.p[0]) })] };
    return {
      winners: w === undefined || computer ? [] : [w],
      ...(computer && { title: t("The computer wins") }),
      lines: g.players.map((p, i) => i).sort((a, b) => g.wins[b] - g.wins[a]).map(i => {
        const line = { name: g.players[i].name, n: g.wins[i] };
        return g.players[i].out ? t("{name}: {n} {n|round|rounds} (left)", line) : t("{name}: {n} {n|round|rounds}", line);
      }),
    };
  },
  view,
  sounds: SOUNDS,
  music: MUSIC,
  recording: { mine: true },
  demo,
  ai,
};
