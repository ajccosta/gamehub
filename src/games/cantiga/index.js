// Cantigas de Amigo (after the medieval Portuguese songs; the name means songs of a friend): the hub-facing module (see games/index.js for the shape).
// Players write songs together on a grid of steps, a part each, passing them round.
import { SETTINGS, newGame, act, tick, removePlayer, turnOf, winners, jobOf, isBot, songEnds } from "./rules.js";
import { PARTS, TITLES } from "./music.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { ai } from "./ai.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("cantiga");
const title = song => tr(TITLES[song.title]);

export default {
  id: "cantiga",
  name: "Cantigas de Amigo",
  category: "together",
  added: "2026-12-27",
  emoji: "🎵",
  icon,
  tagline: "Write songs together, one instrument each, and pass them on.",
  minPlayers: 1,
  maxPlayers: 8,
  onePerDevice: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "There is a song for each player. Everybody writes one part of theirs at the same time, then the songs <b>move on</b> and you write the next part of somebody else's: drums, chords, bass, melody and at last the structure of the whole song.",
    "Every row is a drum or a note and every column a moment in time. <b>Tap the squares</b> to put notes down or take them away, and press play to hear your part with those already there. The notes on offer always go together, so you can't write a wrong one.",
    "A song has a <b>verse</b> and a <b>chorus</b>, two bars each. The structure says in which order they come and who plays when.",
    "Each part comes with two <b>rule cards</b>, worth 1 or 2 points each if the finished part keeps them. A tick shows when it does.",
    "At the end you all hear every song and <b>clap</b> for the part you liked best, other than your own: 2 points for whoever wrote it. The most points win.",
    "In a <b>free jam</b> there is one song and everybody writes any part of it whenever they like, with no points and no clock. Go back and forth between the instruments and listen to the whole song as often as you want: it goes on <b>until you leave</b>, and this device keeps the song for another day.",
    "Every song starts at its style's speed. Whoever is writing in it can make it <b>slower or faster</b>; a press on the number goes back.",
    "Songs can be saved as a sound, as notes for a music program, or as a <b>song file</b>, which a free jam opens again to go on writing it. It opens the sounds this game saved too.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a, now) => act(g, seat, a, now),
  tick,
  removePlayer,
  turnOf,
  score: (g, i) => g.jam ? "" : String(g.scores[i]),
  note(g, i) {
    if (g.done || g.players[i].out) return "";
    if (g.phase === "write") return g.jam ? "" : g.ready[i] ? t("done") : t("writing");
    return g.songs[g.song].claps[i] ? t("clapped") : "";
  },
  status(g, ctx) {
    if (g.done) return g.jam ? t("The song is finished") : t("All the songs are finished");
    const seat = ctx.mine.length ? ctx.mine[0] : -1;
    if (g.phase === "listen") return ctx.now() > songEnds(g) && !g.jam ? t("Last chance to clap") : t("Listening to “{title}”", { title: title(g.songs[g.song]) });
    if (seat >= 0 && !g.jam && g.ready[seat]) return t("Waiting for the others…");
    if (g.jam) return t("Everyone is writing the same song");
    const job = jobOf(g, Math.max(0, seat)), v = { part: tr(PARTS[job.part].name), title: title(g.songs[job.song]) };
    return seat >= 0 ? t("{part}: write this part of “{title}”", v) : t("{part}: everyone is writing", v);
  },
  result(g) {
    if (!g.done) return null;
    if (g.jam) return { winners: [], title: t("“{title}” is finished!", { title: title(g.songs[0]) }), lines: [] };
    const ranked = g.players.map((_, i) => i).sort((a, b) => g.scores[b] - g.scores[a]);
    const lines = ranked.map(i => {
      const v = { name: g.players[i].name, n: g.scores[i] };
      return g.players[i].out ? t("{name}: {n} (left)", v) : t("{name}: {n}", v);
    });
    const alone = g.players.length === 1 && !isBot(g, 0);
    return { winners: winners(g), ...(alone && { title: t("“{title}” is finished!", { title: title(g.songs[0]) }) }), lines };
  },
  view,
  ai,
  sounds: SOUNDS,
  demo,
};
