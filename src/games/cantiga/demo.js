// The automatic players of the home screen's preview: seat 0's part goes down a bar at a time, to be
// watched, and the others put theirs down a section at a time.
import { PARTS, BAR, BAND } from "./music.js";
import { compose } from "./compose.js";
import { jobOf, canWrite, clappable } from "./rules.js";

export function demo(g, rand) {
  if (g.done) return null;
  const { turn } = g, seats = g.players.map((_, i) => i).filter(i => !g.players[i].out && !g.ready[i]);
  if (!seats.length) return null;
  if (g.phase === "listen") {
    const claps = g.songs[g.song].claps, seat = seats.find(i => !claps[i] && clappable(g, i).length);
    if (seat === undefined) return { seat: seats[seats.length - 1], action: { t: "ready", on: true, turn } };
    const can = clappable(g, seat);
    return { seat, action: { t: "clap", part: can[Math.floor(rand() * can.length)], turn } };
  }
  const moves = seats.map(seat => ({ seat, action: next(g, seat) }));
  if (g.jam && moves.every(m => m.action.t === "ready")) return null;   // a jam has no end: all is written
  return moves.find(m => m.seat && m.action.t === "fill") || moves.find(m => m.action.t === "fill") || moves[0];
}
function next(g, seat) {
  const { turn } = g, job = jobOf(g, seat) || { song: 0, part: BAND[seat % BAND.length] }, song = g.songs[job.song], { cols } = PARTS[job.part];
  const done = { t: "ready", on: true, turn };
  if (!canWrite(g, seat, job.song, job.part) || (g.jam && seat >= BAND.length)) return done;   // in a jam, a part each
  const want = compose(song, job.part, g.seed + seat * 101 + g.stage * 1009, "normal", song.cards[job.part]), size = seat ? cols : BAR / 2;
  for (let sec = 0; sec < want.length; sec++) for (let from = 0; from < cols; from += size) {
    const part = want[sec].slice(from, from + size);
    if (part.some((m, i) => m !== song.grid[job.part][sec][from + i])) return { t: "fill", song: job.song, part: job.part, sec, from, cols: part, turn };
  }
  return done;
}
