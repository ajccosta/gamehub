// Cabeceiras: the hub-facing module (see games/index.js for the shape).
import { newGame, act, tick, removePlayer, SETTINGS, LENGTHS, isLadder, rounds } from "./rules.js";
import { featOf } from "./feats.js";
import { icon, legend } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { t, tr } from "./words.js";

// In the championship the number that counts is the matches won.
const points = (g, i) => g.mode === "cup" ? g.wins[i] : g.score[i];

export default {
  id: "cabeceiras",
  name: "Cabeceiras",
  category: "action",
  sub: "2d",
  added: "2026-12-24",
  emoji: "⚽",
  icon,
  tagline: "Football one against one: a big head, one boot and a ball that won't sit still.",
  minPlayers: 1,
  maxPlayers: 2,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Run, jump and kick the ball, or head it, into the other goal. The boot swings up while you <b>hold kick</b>: catch the ball low and early to lift it, late to drive it forward. Kicking the other player shoves them, and you can jump off their head.",
    "Alone, move with the <b>arrow keys</b> and kick with <b>space</b>. Two on one keyboard: <b>A D W</b> and <b>space</b>, and <b>← → ↑</b> and <b>P</b> or Enter. On a phone, slide a thumb over the arrows on the left; jump and kick are on the right.",
    "Bubbles float over the pitch, and <b>the ball</b> takes them: they count for whoever touched it last. Green ones are good for them: " + legend("good") + ". Red ones are bad: " + legend("bad") + ". Yellow ones are for everybody: " + legend("odd") + ".",
    "A match lasts a time or up to a number of goals. If it's level when time runs out, the <b>next goal wins</b>, and both goals keep growing until somebody scores.",
    "Pitches differ: snow is slippery, the beach stops the ball, the wind blows on the rooftop, some have things in the way, and on the Moon everything floats.",
    "In the <b>championship</b>, matches, goals and feats earn money to spend on speed, jump and kick before the next match. Alone, beat seven ever better opponents in a row; two people play best of five.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf: () => -1,
  score: (g, i) => String(points(g, i)),
  stillBoard: true,
  status(g) {
    if (g.done) return t("Game over");
    if (g.phase === "pick") return g.round ? t("Before the next match") : t("Choose your head");
    if (g.mode === "cup") return t("Championship: match {n} of {all}", { n: g.round + 1, all: rounds(g) });
    const len = LENGTHS[g.len];
    return g.golden ? t("Next goal wins!") : len.ms ? t("Most goals in {n} seconds wins", { n: len.ms / 1000 }) : t("First to {n} goals wins", { n: len.goals });
  },
  result(g) {
    if (!g.done) return null;
    const [w, other] = g.winners, draw = other !== undefined, ladder = isLadder(g);
    const computer = !draw && g.players[w].computer && !g.players[w].ai;
    const beaten = ladder && !g.players[w].out && g.robot[w];
    return {
      winners: computer || beaten ? [] : g.winners,
      ...(ladder && !g.robot[w] ? { title: t("Champion of Cabeceiras!") } : beaten ? { title: t("Knocked out in match {n} of {all}", { n: g.round + 1, all: rounds(g) }) } : computer && { title: t("The computer wins") }),
      lines: [
        ...g.players.map((p, i) => {
          const line = { name: p.name, n: points(g, i) };
          if (g.mode === "cup") return p.out ? t("{name}: {n} {n|win|wins} (left)", line) : t("{name}: {n} {n|win|wins}", line);
          return p.out ? t("{name}: {n} {n|goal|goals} (left)", line) : t("{name}: {n} {n|goal|goals}", line);
        }),
        ...g.players.flatMap((p, i) => g.robot[i] || !g.feats[i].length ? [] : [t("{name}'s feats: {list}", { name: p.name, list: g.feats[i].map(id => tr(featOf(id).name)).join(", ") })]),
      ],
    };
  },
  view,
  sounds: SOUNDS,
  recording: { mine: true },
  demo,
  ai,
};
