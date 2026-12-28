// Recordings of a player's phone, to learn from how they really move: guided (named moves one after another,
// then a few minutes of play) or of a whole game; KINDS lists them. recorder.js shows one on the phone; here is
// what it goes through and what the file holds. A saved minute (paddle.js) is version 1 of the same file: see minute() below.
//
// A long one stays light: all but its last seconds is kept as text, which is also what keep.js saves as it goes.
//
// Every time in the file is in milliseconds on one clock, the page's (performance.now()):
//   { v: 2, made, phone, seat, settings, tally,
//     kind            one of KINDS; files from before 27 December 2026 have none and are guided
//     score           [as it began, as it ended], each by seat
//     cut             it ended before the player or the match did: "long", "big", "reload" or "left" (recorder.js CUT)
//     facing          which way the big screen was as it began, as Facing keeps it (sensors.js)
//     faced: [[t, x, y, z]]     the hand was put in the middle at a move that starts there, with the big screen that way
//     readings        as sensors.js lists them (KINDS), all along; the camera's only from phones that have it. They hold all that
//                     the hand was followed with, so `replay` (hand.js) gives the paths the phone had
//     id, clock, link, camera     as in version 1, below
//     marks: [{ id, from, to, redone, by, taps }]   each move of MOVES; `redone`: they did it again, use the later one.
//                     by: what ended it, "time", "button", "taps" (three quick ones, listed in `taps` here; the move
//                     is taken to end before the first), "match" (it was over) or "stop". Files from before 27 December 2026 have neither
//     taps: [t]       the opening and closing taps, the finger on the screen, for the sensors, a film and this clock to be laid together
//     play: { columns, rows, events } }   what the phone knew of the game, a row a frame (fewer in a whole game: `apart`): see COLUMNS.
//                     The events are the game's (rules.js `ev`), each with its own `t`,
//                     and since kinds are told the phone's own too, as in version 1
import { Clock, rounded } from "./sensors.js";
import { scope } from "../../i18n.js";

const { msg } = scope("tabletennis");

// One entry a move, in order.
//   secs     how long it lasts, after a countdown
//   taps     instead: it lasts until the screen was tapped this many times
//   play     the match goes on meanwhile; it can be ended early
//   now      it starts at once, without a word or a countdown
//   stop     what the button that ends it says, if not the usual
//   centre   it starts with the hand in the middle and the phone's back to the big screen
export const MOVES = [
  { id: "taps", name: msg("Three taps"), taps: 3, say: msg("If someone is filming, start the film now. Hold the phone as you will play and tap the screen firmly three times with your other hand.") },
  { id: "still", name: msg("Hold still"), secs: 6, centre: true, say: msg("Hold the phone upright in front of your chest, elbow bent, with its back to the big screen. Keep it still.") },
  { id: "side", name: msg("Side to side"), secs: 12, say: msg("Move the phone slowly to the left and to the right, about half a metre, and back to the middle.") },
  { id: "up", name: msg("Up and down"), secs: 12, say: msg("Move the phone slowly up and down, about half a metre, and back to the middle.") },
  { id: "forward", name: msg("Forward and back"), secs: 12, say: msg("Move the phone slowly towards the big screen and back to your chest.") },
  { id: "wrist", name: msg("Only the wrist"), secs: 12, say: msg("Keep your arm still and turn only your wrist: left and right, then up and down.") },
  { id: "forehand", name: msg("Forehand"), secs: 15, say: msg("Hit five forehands at a ball you imagine, as you would in a real game. Come back to the middle after each.") },
  { id: "backhand", name: msg("Backhand"), secs: 15, say: msg("Now five backhands. Come back to the middle after each.") },
  { id: "toss", name: msg("Serve, other hand throws"), secs: 15, say: msg("Pretend your other hand throws the ball up, and hit it with the phone. Three serves.") },
  { id: "lift", name: msg("Serve, phone throws"), secs: 15, say: msg("Now pretend the ball lies on the phone: throw it up with the phone, then hit it. Three serves.") },
  { id: "play", name: msg("Play"), secs: 240, play: true, centre: true, say: msg("Hold the phone in front of your chest, its back to the big screen. Then play the way you want it to feel, even when the paddle on the screen goes somewhere else.") },
  { id: "tapsend", name: msg("Three taps"), taps: 3, say: msg("Last one: tap the screen firmly three times again. Then the film can stop.") },
];
// With no time of its own it lasts until the match ends. Three taps don't end it: a tap throws the ball up.
const GAME = [{ id: "game", name: msg("The whole game"), play: true, now: true, stop: msg("Stop recording"), say: "" }];

// What a phone can record.
//   file      what its files' names begin with
//   button    what starts it, on the paddle's screen
//   moves     what it goes through; without them it is the minute just gone
//   longest   ms, then it stops by itself
//   apart     ms at least between two rows of the game, so that a fast screen doesn't fill the file; without it, every frame
//   early     it can be asked for before the paddle is in use, and starts with it
export const KINDS = {
  minute: { file: "table-tennis-minute", button: msg("Share the last minute") },
  whole: { file: "table-tennis-game", button: msg("Record the whole game"), moves: GAME, longest: 40 * 60000, apart: 30, early: true },
  guided: { file: "table-tennis", button: msg("Record how you move"), moves: MOVES, longest: 20 * 60000 },     // a phone left on a table
};
export const COUNT_MS = 3000;
// Three taps anywhere end a move early: each this soon (ms) after the one before. The move ends BEFORE ms ahead of the
// first, as the hand is already on its way then; for DEAF ms after any end a tap counts for nothing.
export const QUICK = { taps: 3, apart: 600, before: 100, deaf: 1000 };
// Four letters and digits that name a phone's page, to tell which file goes with which film. None that look alike.
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newId = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
export const isId = v => typeof v === "string" && /^[A-Z2-9]{4}$/.test(v);
export const BIG = 28e6;          // bytes: it stops there, so that the big screen still takes it (files.js MOST)
// Every SEAL_MS what is older than TAIL_MS becomes text. What is younger can still change: see early().
const SEAL_MS = 5000, TAIL_MS = 3000;
export const COLUMNS = ["t", "live", "ballX", "ballY", "ballZ", "paddleX", "paddleY", "paddleZ", "faceForward", "faceRight", "faceUp"];

const short = v => typeof v === "number" ? +v.toFixed(3) : v;
// The lists that grow all along: when an item is from, and how the file has it.
const LISTS = {
  readings: { at: r => r[1], write: rounded },
  rows: { at: r => r[0], write: r => r.map(short) },
  events: { at: e => e.t, write: e => ({ ...e, t: short(e.t) }) },
};
// A file of version 2 as pieces of text, from all but its lists and those, piece by piece.
export function assemble(head, pieces) {
  const list = k => pieces.map(p => p[k]).filter(Boolean).flatMap((s, i) => i ? [",", s] : [s]);
  return [JSON.stringify(head).slice(0, -1), `,"play":{"columns":${JSON.stringify(COLUMNS)},"rows":[`, ...list("rows"), `],"events":[`, ...list("events"), `]},"readings":[`, ...list("readings"), "]}"];
}

// Goes through the moves. `stage` is what the phone shows:
//   say     what the move is, until go()
//   count   the last seconds before it
//   do      it is being recorded
//   done    all of it is
export class Recording {
  constructor(now, { facing = null, ...about } = {}, kind = "guided") {
    this.kind = kind; this.moves = KINDS[kind].moves; this.about = about; this.facing = facing; this.began = now; this.cut = "";
    this.pieces = []; this.bytes = 0; this.sealed = now; this.kept = () => {};      // kept(): there is more to save
    this.readings = []; this.clock = new Clock(); this.marks = []; this.taps = []; this.faced = []; this.rows = []; this.events = []; this.quick = []; this.deaf = this.rowed = -Infinity;
    this.enter(0, now);
  }
  get move() { return this.moves[this.i]; }
  get playing() { return this.stage === "do" && !!this.move.play; }
  // Milliseconds left of the countdown or the move; null when it isn't time that ends it.
  left(now) { return this.stage === "count" ? this.since + COUNT_MS - now : this.stage === "do" && this.move.secs ? this.since + this.move.secs * 1000 - now : null; }

  enter(i, now) {
    this.i = i; this.got = 0; this.quick = []; this.since = now;
    this.stage = i >= this.moves.length ? "done" : this.move.taps || this.move.now ? "do" : "say";
    if (this.stage === "do") this.open(now);
    if (this.stage === "done") this.seal(now);
  }
  open(now) { this.stage = "do"; this.since = now; this.marks.push({ id: this.move.id, from: now, to: null }); }
  shut(now, how) { const m = this.marks[this.marks.length - 1]; if (m && m.to === null) Object.assign(m, { to: now }, how); }

  go(now) { if (this.stage === "say") { this.stage = "count"; this.since = now; } }
  finish(now, by = "button") {
    if (this.stage !== "do") return;
    const own = !!this.move.taps;
    this.shut(now, own ? {} : { by });
    if (!own) this.deaf = now + QUICK.deaf;
    this.enter(this.i + 1, now);
  }
  skip(now) {
    if (this.stage === "do") this.marks.pop();      // taps that never came
    if (this.stage !== "done") this.enter(this.i + 1, now);
  }
  // The move before once more, while the next one hasn't begun.
  get canRedo() { return this.i > 0 && this.stage !== "done" && (this.stage === "say" || !!this.move.taps && !this.got); }
  redo(now) {
    if (!this.canRedo) return;
    if (this.stage === "do") this.marks.pop();
    const { id } = this.moves[this.i - 1];
    for (const m of this.marks) if (m.id === id) m.redone = true;
    this.enter(this.i - 1, now);
  }
  stop(now, cut = "") {
    if (this.stage === "done") return;
    this.shut(now, { by: "stop" });
    this.cut = cut; this.i = this.moves.length; this.stage = "done";
    this.seal(now);
  }
  // True if it was stopped for being as long or as big as it can be.
  full(now) {
    if (this.stage === "done") return false;
    const cut = now - this.began > KINDS[this.kind].longest ? "long" : this.bytes > BIG ? "big" : "";
    if (cut) this.stop(now, cut);
    return !!cut;
  }
  piece(until) {
    return Object.fromEntries(Object.entries(LISTS).map(([k, { at, write }]) => {
      const i = this[k].findIndex(x => at(x) > until), old = i < 0 ? this[k] : this[k].slice(0, i);
      return [k, { old, text: JSON.stringify(old.map(write)).slice(1, -1) }];
    }));
  }
  seal(now) {
    const all = this.piece(this.stage === "done" ? Infinity : now - TAIL_MS), text = {};
    for (const k in LISTS) { this[k] = this[k].slice(all[k].old.length); text[k] = all[k].text; this.bytes += text[k].length + 1; }
    this.pieces.push(text); this.sealed = now;
    this.kept();
  }
  // The screen was tapped: "tap" if that counted, "end" if it ended a move early, or "".
  tap(t) {
    if (this.stage !== "do" || t < this.deaf) return "";
    if (!this.move.taps) return this.move.secs ? this.early(t) : "";
    this.taps.push(t);
    if (++this.got >= this.move.taps) this.finish(t);
    return "tap";
  }
  early(t) {
    this.quick = t - this.quick[this.quick.length - 1] <= QUICK.apart ? [...this.quick, t] : [t];
    if (this.quick.length < QUICK.taps) return "";
    const taps = this.quick, m = this.marks[this.marks.length - 1], to = Math.max(m.from, taps[0] - QUICK.before);
    if (this.move.play) { this.rows = this.rows.filter(r => r[0] <= to); this.events = this.events.filter(e => e.t <= to); }
    this.shut(to, { by: "taps", taps });
    this.finish(t);
    return "end";
  }
  // Lets time pass; says what to sound: "tick" for each second of the countdown, "start", "end", or "".
  step(now, was = now) {
    if (this.stage === "done") return "";
    if (this.full(now)) return "end";
    const left = this.left(now);
    if (left === null) return "";
    if (left <= 0) {
      if (this.stage === "count") { this.open(now); return "start"; }
      this.finish(now, "time");
      return "end";
    }
    return this.stage === "count" && (this.since > was || Math.ceil(left / 1000) < Math.ceil(this.left(was) / 1000)) ? "tick" : "";
  }

  // A reading as it comes at `now`; a phone whose sensors keep another clock is put on this one.
  read(r, now) {
    if (this.stage === "done") return;
    this.readings.push(this.clock.put(r, now));
    // Here, as a page out of sight has readings but no frames.
    if (now - this.sealed >= SEAL_MS) { this.seal(now); this.full(now); }
  }
  centre(t, f) { this.facing ||= f; this.faced.push([t, ...f]); }
  // A frame of the game as shown: `ball` {x, y, z}, `paddle` { at: its place on the table, n: where it looks } or null.
  frame(t, live, { x, y, z }, paddle) {
    if (!this.playing || t - this.rowed < (KINDS[this.kind].apart || 0)) return;
    this.rowed = t;
    this.rows.push([t, live ? 1 : 0, x, y, z, ...(paddle ? [...paddle.at, ...paddle.n] : Array(6).fill(null))]);
  }
  event(t, e) { if (this.playing) this.events.push({ t, ...e }); }

  // All but the lists. Saved midway, the move it is at ends there.
  head(more, now = null) {
    const n = v => v === null ? now : v;
    return {
      v: 2, kind: this.kind, ...this.about, ...more, ...(this.cut && { cut: this.cut }), facing: this.facing, faced: this.faced.map(r => r.map(short)),
      marks: this.marks.filter(m => n(m.to) !== null).map(m => ({ ...m, from: short(m.from), to: short(n(m.to)), ...(m.taps && { taps: m.taps.map(short) }) })), taps: this.taps.map(short),
    };
  }
  text(more) { const rest = this.piece(Infinity); return assemble(this.head(more), [...this.pieces, Object.fromEntries(Object.keys(LISTS).map(k => [k, rest[k].text]))]); }
  file(more) { return JSON.parse(this.text(more).join("")); }
}

// The stretches of a recording of either version, the ones done again left out.
export const stretches = data => (data.marks || []).filter(m => !m.redone);
// The last minute, as a file of version 1. `more`, which older ones lack, is what makes sense of the readings:
//   made, phone, seat, settings    as in version 2
//   id: four letters and digits for this phone's page, also in its files' names and on a film of it (film.js)
//   clock: { page, host }          one moment on the readings' clock and on the big screen's, which is the one a film shows
//   link: { usual, worst, fast }   ms a message takes to the big screen and back, and whether on the fast lane; files from before 29 December 2026 have none
//   camera: { state, why, places, changes: [{ t, state, why }] }   see camera.js; `places`: how many a second
//   now: { t, step, holding, thrown, score }      how things stood as it was saved
//   events: [{ t, k, … }]          the game's, as in version 2, and the phone's own: "lift" (felt as a throw), "asked" (a
//                                  throw, with what asked for it), "swing" (sent for a serve), "early", "unthrown", "centre", "step",
//                                  "link" (as `link` above, every other second)
export const minute = (readings, facing, tally, more = {}) => ({
  v: 1, ...more, facing, tally,
  ...(more.events && { events: more.events.map(e => ({ ...e, t: short(e.t) })) }),
  readings: readings.map(rounded),
});

// What the camera gave in a recording: { frames, sure, guessed, none: how many; rate: frames a second; gaps: [[from, ms]] with
// no sure place for longer than GAP; used, back, moved: places eased towards, taken at once, and seen after the room had
// jumped; lag: [first, last] ms; off: [usual, 9 in 10] m
// from the hand to where it saw it }, or null if it gave nothing. `made` is what came of the places, from the recording or
// from replaying it.
const GAP = 250;
export function sightOf(readings, made = readings.filter(r => r[0] === "e")) {
  const frames = readings.filter(([k]) => k === "p" || k === "g" || k === "n"), sure = frames.filter(r => r[0] === "p");
  if (!frames.length) return null;
  const many = k => frames.filter(r => r[0] === k).length, marks = [frames[0][1], ...sure.map(r => r[1]), frames[frames.length - 1][1]];
  const steps = frames.slice(1).map((r, i) => r[1] - frames[i][1]).sort((a, b) => a - b), used = made.filter(r => r[2] > 0);
  const off = used.filter(r => r[2] === 1).map(r => Math.hypot(...r.slice(4, 7))).sort((a, b) => a - b), at = k => off.length ? off[Math.floor((off.length - 1) * k)] : 0;
  return {
    frames: frames.length, sure: sure.length, guessed: many("g"), none: many("n"), rate: steps.length ? Math.round(1000 / steps[steps.length >> 1]) : 0,
    gaps: marks.slice(1).map((t, i) => [marks[i], t - marks[i]]).filter(([, ms]) => ms > GAP),
    used: off.length, back: used.filter(r => r[2] === 2).length, moved: used.filter(r => r[2] === 3).length,
    lag: made.length ? [made[0][3], made[made.length - 1][3]] : null, off: [at(.5), at(.9)],
  };
}
