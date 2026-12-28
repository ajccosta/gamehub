// The rule cards: each composer gets two for the part they're writing, and scores the ones the finished
// part keeps. A card is one entry. `kind`: a composer never gets two of the same kind, so cards don't
// contradict each other. test(p) is given the part as p.all (every step in order), p.secs (the grids),
// p.hits (how many notes) and p.song.
import { BAR, STEPS, BAND, CHORUS, bits, rowsIn, slotsOf } from "./music.js";
import { scope } from "../../i18n.js";

const { msg } = scope("cantiga");

export const PER_PART = 2;
const LEAST = 4;   // notes a part needs before any of its cards count
const played = cols => cols.filter(Boolean), sum = (list, f) => list.reduce((n, v) => n + f(v), 0);
const hits = cols => sum(cols, bits), kinds = cols => new Set(cols.flatMap(rowsIn));
const count = (cols, row) => sum(cols, m => m >> row & 1);
const top = cols => Math.max(...cols.flatMap(rowsIn)), line = cols => played(cols).map(m => rowsIn(m).pop());
const shape = cols => cols.map(m => m ? 1 : 0).join("");
const parts = m => m & (1 << CHORUS) - 1;

export const CARDS = {
  // drums: rows 0 and 1 are every kit's kick and its main backbeat
  downbeat: { part: "drums", kind: "kick", points: 1, text: msg("A kick at the start of every bar"), test: p => p.all.every((m, c) => c % BAR || m & 1) },
  nokick:   { part: "drums", kind: "kick", points: 2, text: msg("No kick at the start of any bar"), test: p => p.all.every((m, c) => c % BAR || !(m & 1)) && count(p.all, 0) > 0 },
  kit:      { part: "drums", kind: "amount", points: 1, text: msg("Use all six drums"), test: p => kinds(p.all).size === 6 },
  sparse:   { part: "drums", kind: "amount", points: 2, text: msg("No more than 16 hits in the verse and chorus together"), test: p => p.hits <= 16 },
  louder:   { part: "drums", kind: "contrast", points: 1, text: msg("More hits in the chorus than in the verse"), test: p => hits(p.secs[1]) > hits(p.secs[0]) },
  breath:   { part: "drums", kind: "contrast", points: 2, text: msg("Silence on the last two steps of each section"), test: p => p.secs.every(s => !s[STEPS - 1] && !s[STEPS - 2]) },
  // chords
  two:      { part: "chords", kind: "amount", points: 1, text: msg("Only two different chords in the verse"), test: p => kinds(p.secs[0]).size === 2 },
  many:     { part: "chords", kind: "amount", points: 1, text: msg("At least five different chords in the song"), test: p => kinds(p.all).size >= 5 },
  away:     { part: "chords", kind: "start", points: 1, text: msg("The verse and the chorus start on different chords"), test: p => p.secs.every(s => s[0]) && p.secs[0][0] !== p.secs[1][0] },
  circle:   { part: "chords", kind: "start", points: 1, text: msg("The chorus starts and ends on the same chord"), test: p => { const l = line(p.secs[1]); return l.length > 2 && l[0] === l[l.length - 1]; } },
  offbeat:  { part: "chords", kind: "rhythm", points: 2, text: msg("At least four chords between the beats"), test: p => p.all.filter((m, c) => m && c % 2).length >= 4 },
  calm:     { part: "chords", kind: "rhythm", points: 1, text: msg("No more than eight chords in the verse and chorus together"), test: p => p.hits <= 8 },
  // bass
  late:     { part: "bass", kind: "start", points: 2, text: msg("Nothing at the start of either section"), test: p => p.secs.every(s => !s[0]) },
  allfour:  { part: "bass", kind: "notes", points: 1, text: msg("Use all four notes"), test: p => kinds(p.all).size === 4 },
  moving:   { part: "bass", kind: "notes", points: 2, text: msg("Never the same note twice in a row"), test: p => p.secs.every(s => { const l = line(s); return l.every((r, i) => !i || r !== l[i - 1]); }) },
  busy:     { part: "bass", kind: "amount", points: 1, text: msg("At least 20 notes in the verse and chorus together"), test: p => p.hits >= 20 },
  lazy:     { part: "bass", kind: "amount", points: 1, text: msg("No more than 8 notes in the verse and chorus together"), test: p => p.hits <= 8 },
  // melody
  peak:     { part: "melody", kind: "range", points: 2, text: msg("The highest note plays only once in the song"), test: p => count(p.all, top(p.all)) === 1 },
  smooth:   { part: "melody", kind: "range", points: 2, text: msg("No jumps: at most two rows from one note to the next"), test: p => p.secs.every(s => { const l = line(s); return l.every((r, i) => !i || Math.abs(r - l[i - 1]) <= 2); }) },
  echo:     { part: "melody", kind: "shape", points: 1, text: msg("Both bars of the verse have the same rhythm"), test: p => shape(p.secs[0].slice(0, BAR)) === shape(p.secs[0].slice(BAR)) && p.secs[0].some(Boolean) },
  climb:    { part: "melody", kind: "shape", points: 1, text: msg("The chorus reaches higher than the verse"), test: p => p.secs.every(s => s.some(Boolean)) && top(p.secs[1]) > top(p.secs[0]) },
  few:      { part: "melody", kind: "amount", points: 1, text: msg("No more than 14 notes in the verse and chorus together"), test: p => p.hits <= 14 },
  duet:     { part: "melody", kind: "amount", points: 1, text: msg("Two notes at once, at least four times"), test: p => p.all.filter(m => bits(m) === 2).length >= 4 },
  // structure
  alone:    { part: "plan", kind: "start", points: 1, text: msg("The song opens with a single instrument"), test: p => bits(parts(p.all[0])) === 1 },
  build:    { part: "plan", kind: "start", points: 2, text: msg("One more instrument in each of the first four slots"), test: p => [0, 1, 2, 3].every(i => bits(parts(p.all[i])) === i + 1) },
  ending:   { part: "plan", kind: "end", points: 1, text: msg("The last slot has no drums"), test: p => { const s = slotsOf(p.song); return !s[s.length - 1].parts.has("drums"); } },
  finale:   { part: "plan", kind: "end", points: 1, text: msg("Everyone plays in the last slot"), test: p => { const s = slotsOf(p.song); return s[s.length - 1].parts.size === BAND.length; } },
  change:   { part: "plan", kind: "middle", points: 2, text: msg("Something changes in every slot"), test: p => p.all.every((m, i) => !i || m !== p.all[i - 1]) },
  thrice:   { part: "plan", kind: "middle", points: 1, text: msg("Exactly three choruses"), test: p => slotsOf(p.song).filter(s => s.sec).length === 3 },
};

export function kept(song, id) {
  const card = CARDS[id], secs = song.grid[card.part], all = secs.flat();
  const enough = card.part === "plan" ? slotsOf(song).length >= LEAST : hits(all) >= LEAST;
  return enough && !!card.test({ song, secs, all, hits: hits(all) });
}
export const cardPoints = (song, ids) => sum(ids || [], id => kept(song, id) ? CARDS[id].points : 0);
// The cards for a part, out of a shuffled list: the first of each kind.
export function dealCards(part, shuffledIds) {
  const out = [];
  for (const id of shuffledIds) if (CARDS[id].part === part && out.length < PER_PART && !out.some(o => CARDS[o].kind === CARDS[id].kind)) out.push(id);
  return out;
}
