// What a song is made of, as plain tables and arithmetic: no sound here (synth.js) and no rules (rules.js).
//
// A song has two sections, verse and chorus, of two bars each: 16 steps, eighth notes. A part (PARTS)
// is a grid per section: one number per step, whose bit r says row r (0 at the bottom) plays there. The
// last part, the plan, is a grid too: its steps are the song's eight slots, its rows say who plays in
// each and whether it is the chorus. So every part is written, checked, sent and drawn the same way.
//
// Nothing can sound wrong for long: chords are the scale's own, the bass picks notes of the chord under
// it, and the melody has only the five notes of the scale that go with all of them.
import { scope } from "../../i18n.js";

const { msg } = scope("cantiga");

export const STEPS = 16, BAR = 8, SLOTS = 8;
export const SECTIONS = [{ id: "verse", name: msg("Verse") }, { id: "chorus", name: msg("Chorus") }];

// In the order they're written. `max`: how many rows may play at once (a new one takes the nearest's place).
// drag: a finger moving over the squares draws on any row, not only the one it began on.
export const PARTS = {
  drums:  { name: msg("Drums"),  color: "#e0592f", cols: STEPS, secs: 2, rows: 6, max: 6, hint: msg("Tap to put down hits. The kick and the snare make the beat, the others fill it.") },
  chords: { name: msg("Chords"), color: "#7a55d6", cols: STEPS, secs: 2, rows: 6, max: 1, hint: msg("One chord at a time, and each lasts until the next. Two or four in a section are plenty.") },
  bass:   { name: msg("Bass"),   color: "#1f83c9", cols: STEPS, secs: 2, rows: 4, max: 1, hint: msg("The bass follows the chords by itself: you choose when it plays and which note of the chord.") },
  melody: { name: msg("Melody"), color: "#d69a00", cols: STEPS, secs: 2, rows: 8, max: 2, drag: true, hint: msg("The tune. Bright squares belong to the chord playing there; the others lead to them.") },
  plan:   { name: msg("Structure"), color: "#23924f", cols: SLOTS, secs: 1, rows: 5, max: 5, hint: msg("The whole song, left to right. Choose who plays in each slot, and which are the chorus.") },
};
export const STAGES = Object.keys(PARTS);
export const BAND = STAGES.filter(p => p !== "plan");
export const CHORUS = BAND.length;                       // the plan's row that makes a slot the chorus
const ALL = (1 << BAND.length) - 1, PLAYED = 1 << CHORUS;
export const FIRST_PLAN = [0, 0, 1, 1, 0, 0, 1, 1].map(c => ALL | (c ? PLAYED : 0));

export const DRUMS = {
  kick:   msg("Kick"),
  snare:  msg("Snare"),
  clap:   msg("Clap"),
  rim:    msg("Rim"),
  tom:    msg("Tom"),
  hat:    msg("Hi-hat"),
  open:   msg("Open hat"),
  shaker: msg("Shaker"),
  bell:   msg("Cowbell"),
  crash:  msg("Cymbal"),
};

// chords: the scale's steps they are built on, one a row. tune: the melody's five notes.
const SCALES = {
  major: { steps: [0, 2, 4, 5, 7, 9, 11], chords: [0, 1, 2, 3, 4, 5], tune: [0, 1, 2, 4, 5] },
  minor: { steps: [0, 2, 3, 5, 7, 8, 10], chords: [0, 2, 3, 4, 5, 6], tune: [0, 2, 3, 4, 6] },
  dorian: { steps: [0, 2, 3, 5, 7, 9, 10], chords: [0, 1, 2, 3, 4, 6], tune: [0, 2, 3, 4, 6] },
};

// One entry per kind of song. root: the melody's lowest note (MIDI). swing: how late the off-beats come,
// in steps. seventh: chords of four notes. kit: the drums, a row each. voices: instruments of synth.js.
// groove: how likely a computer player puts each drum on each step of a bar, 0 to 9.
export const STYLES = {
  pop: { name: msg("Sunny pop"), bpm: 112, swing: 0, root: 60, scale: "major", kit: ["kick", "snare", "clap", "hat", "open", "crash"],
    voices: { bass: "round", chords: "piano", melody: "lead" }, groove: { kick: "90026010", snare: "00900090", clap: "00300040", hat: "97979797", open: "00000003" } },
  lofi: { name: msg("Rainy evening"), bpm: 80, swing: .28, root: 57, scale: "dorian", seventh: true, kit: ["kick", "snare", "rim", "hat", "open", "shaker"],
    voices: { bass: "round", chords: "tines", melody: "vibes" }, groove: { kick: "90050300", snare: "00900090", rim: "00000203", hat: "96969696", shaker: "01010101" } },
  disco: { name: msg("Disco"), bpm: 120, swing: 0, root: 57, scale: "minor", kit: ["kick", "clap", "snare", "hat", "open", "bell"],
    voices: { bass: "pluck", chords: "strings", melody: "lead" }, groove: { kick: "90909090", clap: "00900090", hat: "60606060", open: "08080808", bell: "10010010" } },
  bossa: { name: msg("Beach bar"), bpm: 128, swing: 0, root: 60, scale: "major", seventh: true, kit: ["kick", "rim", "tom", "hat", "shaker", "bell"],
    voices: { bass: "round", chords: "guitar", melody: "flute" }, groove: { kick: "90078007", rim: "80080080", tom: "00000002", shaker: "97979797" } },
  rock: { name: msg("Garage rock"), bpm: 132, swing: 0, root: 57, scale: "minor", kit: ["kick", "snare", "tom", "hat", "open", "crash"],
    voices: { bass: "pick", chords: "organ", melody: "fuzz" }, groove: { kick: "90039300", snare: "00900090", tom: "00000012", hat: "98989898", crash: "10000000" } },
  lullaby: { name: msg("Lullaby"), bpm: 84, swing: .12, root: 65, scale: "major", kit: ["kick", "rim", "tom", "shaker", "bell", "crash"],
    voices: { bass: "round", chords: "harp", melody: "musicbox" }, groove: { kick: "70002000", rim: "00004000", shaker: "50505050" } },
  arcade: { name: msg("Arcade"), bpm: 144, swing: 0, root: 60, scale: "minor", kit: ["kick", "snare", "clap", "hat", "open", "tom"],
    voices: { bass: "chipbass", chords: "chipchord", melody: "chip" }, groove: { kick: "90609060", snare: "00900092", hat: "88888888", open: "00020002" } },
  desert: { name: msg("Desert road"), bpm: 100, swing: .2, root: 55, scale: "dorian", kit: ["kick", "rim", "tom", "shaker", "clap", "bell"],
    voices: { bass: "pick", chords: "guitar", melody: "whistle" }, groove: { kick: "90020500", rim: "00800080", tom: "00030010", shaker: "96969696", clap: "00000040" } },
};
export const STYLE_IDS = Object.keys(STYLES);

export const TITLES = [
  msg("Umbrella for Two"), msg("The Cat Came Back Late"), msg("Socks on the Radiator"), msg("Last Tram Home"), msg("Sand in My Shoes"), msg("Nobody Fed the Fish"),
  msg("Moon Over the Car Park"), msg("Toast Again"), msg("My Neighbour's Trumpet"), msg("Slow Lift"), msg("Holiday in the Kitchen"), msg("Seagull Thief"),
  msg("Lost the Remote"), msg("Paper Boats"), msg("Sunday, All Week"), msg("The Longest Queue"), msg("Two Left Boots"), msg("Lights Out in the Library"),
  msg("Bicycle Weather"), msg("Postcard to Nobody"), msg("Dancing with a Broom"), msg("Soup for Breakfast"), msg("The Wrong Bus"), msg("Fireflies on the Balcony"),
];

// ---- Grids ----
export const bits = n => { let c = 0; for (; n; n &= n - 1) c++; return c; };
export const rowsIn = mask => { const out = []; for (let r = 0; mask >> r; r++) if (mask >> r & 1) out.push(r); return out; };
export const emptyGrid = part => part === "plan" ? [FIRST_PLAN.slice()] : Array.from({ length: PARTS[part].secs }, () => Array(PARTS[part].cols).fill(0));
export const newSong = (style, title) => ({ style, title, bpm: STYLES[style].bpm, grid: Object.fromEntries(STAGES.map(p => [p, emptyGrid(p)])) });
export const validCell = (part, mask) => Number.isInteger(mask) && mask >= 0 && mask < 1 << PARTS[part].rows && bits(mask) <= PARTS[part].max;
// A step with one more row on or off; past the part's `max`, the row nearest to the new one goes.
export function withRow(part, mask, row, on) {
  if (!on) return mask & ~(1 << row);
  if (mask >> row & 1) return mask;
  if (bits(mask) >= PARTS[part].max) mask &= ~(1 << rowsIn(mask).sort((a, b) => Math.abs(a - row) - Math.abs(b - row))[0]);
  return mask | 1 << row;
}

// ---- Pitches ----
const styleOf = song => STYLES[song.style] || STYLES.pop;
const scaleOf = song => SCALES[styleOf(song).scale];
const degree = (scale, d) => scale.steps[d % 7] + 12 * Math.floor(d / 7);
export const chordRows = song => scaleOf(song).chords.length;
// The chord on a row, as semitones above the song's root: [root, third, fifth, (seventh)].
export function chordOn(song, row) {
  const scale = scaleOf(song), d = scale.chords[row], tones = [0, 2, 4, ...(styleOf(song).seventh ? [6] : [])];
  return tones.map(k => degree(scale, d + k));
}
export const minorChord = (song, row) => { const [a, b] = chordOn(song, row); return b - a === 3; };
const HOME = 0;   // the row of the chord that plays where nobody wrote any
// The chord heard at a step: the last one written, going round from the section's end.
export function chordAt(song, sec, col) {
  const cols = song.grid.chords[sec];
  for (let k = 0; k < STEPS; k++) { const m = cols[(col - k + STEPS) % STEPS]; if (m) return rowsIn(m)[0]; }
  return HOME;
}
export const tuneNote = (song, row) => { const { tune, steps } = scaleOf(song); return styleOf(song).root + 12 * Math.floor(row / tune.length) + steps[tune[row % tune.length]]; };
// Whether a melody row belongs to a chord.
export const fits = (song, row, chord) => chordOn(song, chord).some(n => (tuneNote(song, row) - styleOf(song).root - n) % 12 === 0);
// The chord's notes gathered around middle C, so one chord moves smoothly to the next.
export function chordNotes(song, row) {
  const low = 54;
  return chordOn(song, row).map(n => low + ((styleOf(song).root + n - low) % 12 + 12) % 12).sort((a, b) => a - b);
}
const BASS_LOW = 33;
export const BASS_ROWS = [msg("Low"), msg("Third"), msg("Fifth"), msg("High")];
export function bassNote(song, row, chord) {
  const [root, third, fifth] = chordOn(song, chord), base = BASS_LOW + ((styleOf(song).root + root - BASS_LOW) % 12 + 12) % 12;
  return base + [0, third - root, fifth - root, 12][row];
}
export const NOTES = [msg("C##note"), msg("C♯##note"), msg("D##note"), msg("E♭##note"), msg("E##note"), msg("F##note"), msg("F♯##note"), msg("G##note"), msg("A♭##note"), msg("A##note"), msg("B♭##note"), msg("B##note")];
export const noteName = midi => NOTES[(midi % 12 + 12) % 12];

// ---- Time ----
// Beats a minute. A song has its own (`bpm`), which starts as its style's; one kept from before it had goes at its style's.
// step: what one press of the buttons adds, and every style's speed is on it.
export const TEMPO = { min: 60, max: 180, step: 4 };
export const inTempo = bpm => Math.min(TEMPO.max, Math.max(TEMPO.min, Math.round(bpm)));
export const styleTempo = song => styleOf(song).bpm;
export const tempoOf = song => Number.isFinite(song.bpm) ? inTempo(song.bpm) : styleTempo(song);
export const stepLen = song => 30 / tempoOf(song);   // seconds in an eighth
export const sectionLen = song => STEPS * stepLen(song);
export const stepAt = (song, col) => (col + (col % 2 ? styleOf(song).swing : 0)) * stepLen(song);

// The song's slots in order, without the empty ones at its end: [{sec, parts: Set}].
export function slotsOf(song) {
  const plan = song.grid.plan[0].slice();
  while (plan.length && !(plan[plan.length - 1] & ALL)) plan.pop();
  return plan.map(m => ({ sec: m & PLAYED ? 1 : 0, parts: new Set(BAND.filter((_, i) => m >> i & 1)) }));
}
export const songLen = song => slotsOf(song).length * sectionLen(song);

// What starts at a step of a section: [{part, drum? | midi, voice, len (seconds), vel, i (its place in the chord)}]. A note lasts
// until its part's next one, or as long as its part lets it (HOLD steps).
const HOLD = { drums: 1, chords: 8, bass: 3, melody: 4 };
export function lasts(part, cols, col) {
  let n = 1;
  while (n < HOLD[part] && col + n < STEPS && !cols[col + n]) n++;
  return n;
}
export function notesAt(song, sec, col, parts = new Set(BAND)) {
  const style = styleOf(song), out = [], loud = col % BAR === 0 ? 1 : col % 2 === 0 ? .88 : .74;
  for (const part of BAND) {
    const cols = song.grid[part][sec], mask = cols[col];
    if (!mask || !parts.has(part)) continue;
    if (part === "drums") { for (const r of rowsIn(mask)) out.push({ part, drum: style.kit[r], vel: loud }); continue; }
    const len = lasts(part, cols, col) * stepLen(song), voice = style.voices[part], chord = chordAt(song, sec, col);
    for (const r of rowsIn(mask))
      (part === "chords" ? chordNotes(song, r) : [part === "bass" ? bassNote(song, r, chord) : tuneNote(song, r)]).forEach((midi, i) => out.push({ part, midi, voice, len, vel: loud, i }));
  }
  return out;
}
// The sound of one square, for the tap that puts it down.
export const noteOf = (song, part, sec, col, row) => {
  const one = { ...song, grid: { ...song.grid, [part]: song.grid[part].map((cols, s) => s === sec ? cols.map((m, c) => c === col ? 1 << row : c === col + 2 ? 1 : 0) : cols) } };
  if (part === "bass") one.grid.chords = song.grid.chords;
  return part === "plan" ? [] : notesAt(one, sec, col, new Set([part]));
};

// The same numbers on every device, from a seed.
export function random(seed) {
  let s = seed | 0;
  return () => {
    let v = (s = (s + 0x6d2b79f5) | 0);
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
