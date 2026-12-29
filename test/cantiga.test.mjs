import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/games/cantiga/rules.js";
import * as M from "../src/games/cantiga/music.js";
import { CARDS, PER_PART, kept, cardPoints } from "../src/games/cantiga/cards.js";
import { compose, LEVELS } from "../src/games/cantiga/compose.js";
import { scoreOf, wavBytes } from "../src/games/cantiga/wav.js";

const NOW = 1e12;
const people = (n, ai) => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000", ...(ai && { ai: { level: ai } }) }));
const ready = (g, seats, now = NOW) => seats.reduce((h, s) => R.act(h, s, { t: "ready", on: true, turn: h.turn }, now) || h, g);
// a song written by the computer, whole
const written = (style, seed) => {
  const song = M.newSong(style, 0);
  for (const p of M.STAGES) song.grid[p] = compose(song, p, seed, "normal");
  return song;
};
const runTo = (g, done, now = NOW, step = 250) => { let n = 0; while (!done(g)) { assert.ok(++n < 20000, "never got there"); g = R.tick(g, now += step) || g; } return [g, now]; };

test("the songs move on: everybody writes a part of each other's", () => {
  let g = R.newGame(people(3), { mode: "pass", time: 90 }, NOW);
  assert.equal(g.songs.length, 3);
  for (let stage = 0; stage < M.STAGES.length; stage++) {
    assert.equal(g.phase, "write");
    const jobs = [0, 1, 2].map(s => R.jobOf(g, s));
    assert.equal(new Set(jobs.map(j => j.song)).size, 3);
    assert.ok(jobs.every(j => j.part === M.STAGES[stage]));
    g = ready(g, [0, 1, 2]);
  }
  assert.equal(g.phase, "listen");
});

test("a square goes down only for the one writing that part, and only in time", () => {
  const g = R.newGame(people(2), { mode: "pass", time: 90 }, NOW), { song, part } = R.jobOf(g, 0);
  const a = { t: "cell", song, part, sec: 0, col: 3, row: 1, on: true, turn: g.turn }, h = R.act(g, 0, a, NOW);
  assert.equal(h.songs[song].grid[part][0][3], 2);
  assert.equal(g.songs[song].grid[part][0][3], 0, "the state before isn't touched");
  assert.equal(R.act(g, 1, a, NOW), null);
  for (const bad of [{ part: "bass" }, { row: 99 }, { row: -1 }, { col: 16 }, { col: 1.5 }, { sec: 2 }, { song: 7 }, { turn: 5 }, { t: "constructor" }, { on: false }]) assert.equal(R.act(g, 0, { ...a, ...bad }, NOW), null, JSON.stringify(bad));
  const f = { t: "fill", song, part, sec: 0, from: 0, cols: [1, 0, 1], turn: g.turn };
  assert.deepEqual(R.act(g, 0, f, NOW).songs[song].grid[part][0].slice(0, 3), [1, 0, 1]);
  for (const bad of [{ cols: [1 << 20] }, { cols: ["1"] }, { cols: [] }, { from: 15 }, { cols: null }]) assert.equal(R.act(g, 0, { ...f, ...bad }, NOW), null, JSON.stringify(bad));
  assert.equal(R.act(ready(g, [0]), 0, a, NOW), null, "not after saying it's done");
});

test("time runs out for a stage, and without a limit it waits", () => {
  const g = R.newGame(people(2), { mode: "pass", time: 45 }, NOW);
  assert.equal(R.tick(g, NOW + 44000), null);
  assert.equal(R.tick(g, g.ends).stage, 1);
  const free = R.newGame(people(2), { mode: "pass", time: 0 }, NOW);
  assert.equal(R.tick(free, NOW + 3.6e6), null);
});

test("cards and claps make the points; nobody claps for their own part", () => {
  let g = R.newGame(people(3), { mode: "pass", time: 90 }, NOW), now = NOW;
  while (g.phase === "write") {
    for (const s of [0, 1, 2]) {
      const { song, part } = R.jobOf(g, s), want = compose(g.songs[song], part, s + 1, "hard", g.songs[song].cards[part]);
      want.forEach((cols, sec) => { g = R.act(g, s, { t: "fill", song, part, sec, from: 0, cols, turn: g.turn }, now) || g; });
    }
    g = ready(g, [0, 1, 2]);
  }
  const mine = M.STAGES.find(p => g.songs[0].by[p].includes(0)), theirs = M.STAGES.find(p => g.songs[0].by[p].includes(1));
  assert.equal(R.act(g, 0, { t: "clap", part: mine, turn: g.turn }, now), null);
  g = R.act(g, 0, { t: "clap", part: theirs, turn: g.turn }, now);
  assert.equal(R.pointsFor(g.songs[0], theirs), cardPoints(g.songs[0], g.songs[0].cards[theirs]) + R.CLAP);
  [g] = runTo(g, h => h.done, now);
  const want = [0, 0, 0];
  for (const s of g.songs) for (const p of M.STAGES) for (const seat of s.by[p]) want[seat] += R.pointsFor(s, p);
  assert.deepEqual(g.scores, want);
  assert.ok(R.winners(g).every(w => g.scores[w] === Math.max(...g.scores)));
});

test("computers finish both kinds of game by themselves, and people leaving don't stop one", () => {
  for (const mode of ["pass", "jam"]) for (const { id } of LEVELS) {
    const [g] = runTo(R.newGame(people(4, id), { mode, time: 90 }, NOW), h => h.done);
    for (const s of g.songs) for (const p of M.STAGES) assert.ok(s.grid[p].flat().every(m => M.validCell(p, m)) && s.grid[p].flat().some(Boolean), `${mode} ${id} ${p}`);
    if (mode === "jam") assert.deepEqual(g.scores, [0, 0, 0, 0]);
  }
  let g = R.removePlayer(R.newGame(people(3), { mode: "pass", time: 0 }, NOW), 1, NOW);
  for (let i = 0; i < 5; i++) g = ready(g, [0, 2]);
  assert.equal(g.phase, "listen");
  assert.ok(R.removePlayer(R.removePlayer(g, 0, NOW), 2, NOW).done);
});

test("the same start and moves give the same game", () => {
  const play = () => JSON.stringify(runTo(R.newGame(people(3, "normal"), { mode: "pass", time: 60 }, NOW), g => g.done)[0]);
  assert.equal(play(), play());
});

test("every rule card can be kept, and isn't kept by an empty song", () => {
  for (const [id, card] of Object.entries(CARDS)) {
    let ok = false;
    for (let seed = 1; seed < 60 && !ok; seed++) {
      const song = written(M.STYLE_IDS[seed % M.STYLE_IDS.length], seed);
      song.grid[card.part] = compose(song, card.part, seed, "hard", [id]);
      ok = kept(song, id);
    }
    assert.ok(ok, id);
    if (card.part !== "plan") assert.equal(kept(M.newSong("pop", 0), id), false, `${id} kept by nothing`);
  }
  const g = R.newGame(people(8), { mode: "pass", time: 90 }, NOW);
  for (const s of g.songs) for (const p of M.STAGES) {
    assert.equal(s.cards[p].length, PER_PART);
    assert.ok(s.cards[p].every(id => CARDS[id].part === p));
  }
});

test("in every style the notes keep to the key, in a sensible range, in time and in order", () => {
  for (const style of M.STYLE_IDS) for (let seed = 1; seed < 6; seed++) {
    const song = written(style, seed), notes = scoreOf(song), key = new Set();
    for (let r = 0; r < M.PARTS.melody.rows; r++) key.add(M.tuneNote(song, r) % 12);
    for (let r = 0; r < M.chordRows(song); r++) for (const n of M.chordOn(song, r)) key.add((n + M.STYLES[style].root) % 12);
    assert.ok(key.size <= 9, `${style}: ${key.size} different notes`);
    assert.ok(notes.length > 40, style);
    for (const n of notes) {
      assert.ok(n.at >= 0 && n.at < M.songLen(song) && n.vel > 0 && n.vel <= 1.5, `${style} ${JSON.stringify(n)}`);
      if (n.part === "drums") assert.ok(M.DRUMS[n.drum], n.drum);
      else assert.ok(key.has(n.midi % 12) && n.midi > 24 && n.midi < 100 && n.len > 0, `${style} ${JSON.stringify(n)}`);
      const step = n.at / M.stepLen(song), swing = M.STYLES[style].swing;
      assert.ok([0, swing].some(s => Math.abs((step - s) - Math.round(step - s)) < 1e-6), `${style}: off the grid at ${step}`);
    }
    const starts = notes.map(n => n.at);
    assert.deepEqual(starts, starts.slice().sort((a, b) => a - b));
  }
});

test("the sound file is a proper WAV, at its loudest just under full", () => {
  const left = Float32Array.from({ length: 1000 }, (_, i) => 3 * Math.sin(i / 9)), v = new DataView(wavBytes([left, left], 44100, .89));
  const word = at => String.fromCharCode(...[0, 1, 2, 3].map(i => v.getUint8(at + i)));
  assert.deepEqual([word(0), word(8), word(12), word(36)], ["RIFF", "WAVE", "fmt ", "data"]);
  assert.equal(v.getUint32(4, true), v.byteLength - 8);
  assert.equal(v.getUint32(40, true), 4000);
  let top = 0;
  for (let at = 44; at < v.byteLength; at += 2) top = Math.max(top, Math.abs(v.getInt16(at, true)));
  assert.ok(top > 29000 && top <= 29164, String(top));
  assert.ok(new Uint8Array(wavBytes([new Float32Array(10)], 44100)).slice(44).every(b => b === 0));
});

test("whoever writes in a song sets its tempo, within limits; nobody does while listening", () => {
  let g = R.newGame(people(2), { mode: "pass", style: "pop", time: 90 }, NOW);
  assert.ok(g.songs.every(s => s.bpm === M.STYLES.pop.bpm));
  const { song } = R.jobOf(g, 0), a = { t: "tempo", song, bpm: 90, turn: g.turn }, set = (h, seat, more) => R.act(h, seat, { ...a, turn: h.turn, ...more }, NOW);
  assert.equal(M.tempoOf(set(g, 0).songs[song]), 90);
  assert.equal(M.tempoOf(set(g, 0).songs[1 - song]), 112, "the other song keeps its own");
  assert.equal(set(g, 0, { bpm: 9999 }).songs[song].bpm, M.TEMPO.max);
  assert.equal(set(g, 0, { bpm: -5 }).songs[song].bpm, M.TEMPO.min);
  assert.equal(set(g, 0, { bpm: 90.4 }).songs[song].bpm, 90);
  assert.equal(set(g, 1), null, "somebody else's song now");
  for (const bad of [{ bpm: "90" }, { bpm: null }, { bpm: NaN }, { bpm: Infinity }, { bpm: 112 }, { song: 7 }, { song: "0" }, { song: undefined }, { turn: 5 }]) assert.equal(set(g, 0, bad), null, JSON.stringify(bad));
  assert.equal(set(ready(g, [0]), 0), null, "not after saying it's done");
  g = ready(set(g, 0), [0, 1]);
  assert.equal(R.jobOf(g, 1).song, song);
  assert.equal(M.tempoOf(set(g, 1, { bpm: 100 }).songs[song]), 100, "the next writer may change it again");
  while (g.phase === "write") g = ready(g, [0, 1]);
  assert.equal(g.songs[song].bpm, 90, "it moves on with the song");
  assert.equal(set(g, 0, { song: g.song, bpm: 70 }), null);
});

test("in a jam anybody sets the tempo, and a new style brings its own unless one was chosen", () => {
  const g = R.newGame(people(3), { mode: "jam", style: "pop" }, NOW), act = (h, seat, a) => R.act(h, seat, { ...a, turn: h.turn }, NOW);
  assert.equal(act(g, 1, { t: "style", style: "rock" }).songs[0].bpm, M.STYLES.rock.bpm);
  const slow = act(g, 2, { t: "tempo", song: 0, bpm: 72 });
  assert.equal(act(slow, 0, { t: "style", style: "rock" }).songs[0].bpm, 72);
  assert.equal(act(slow, 2, { t: "tempo", song: 1, bpm: 80 }), null);
});

test("everything timed follows the tempo, and a song without one goes at its style's", () => {
  for (const { bpm } of Object.values(M.STYLES)) assert.ok(bpm === M.inTempo(bpm) && bpm % M.TEMPO.step === 0, "the buttons reach every style's own speed");
  const song = written("disco", 5), old = { ...song }, slow = { ...song, bpm: 60 };
  delete old.bpm;
  assert.equal(M.songLen(old), M.songLen(song));
  for (const bpm of [null, "fast", NaN]) assert.equal(M.tempoOf({ ...song, bpm }), 120);
  assert.equal(M.songLen(slow), 2 * M.songLen(song));
  const a = scoreOf(song), b = scoreOf(slow);
  assert.equal(a.length, b.length);
  a.forEach((n, i) => assert.ok(Math.abs(b[i].at - 2 * n.at) < 1e-6));
  // a saved game from before: it plays on, and its listening time is the style's
  const jam = R.newGame(people(1), { mode: "jam", style: "disco" }, NOW), g = R.newGame(people(1), { mode: "pass", style: "disco", time: 0 }, NOW);
  delete jam.songs[0].bpm; delete g.songs[0].bpm;
  assert.equal(R.act(jam, 0, { t: "style", style: "rock", turn: jam.turn }, NOW).songs[0].bpm, 132);
  const heard = h => { for (let i = 0; i < 5; i++) h = ready(h, [0]); assert.equal(h.phase, "listen"); return R.songEnds(h) - h.at; };
  assert.equal(heard(g), M.songLen(g.songs[0]) * 1000);
  assert.equal(heard(R.act(g, 0, { t: "tempo", song: 0, bpm: 60, turn: g.turn }, NOW)), 2 * heard(g));
});

test("a jam goes on until its people leave, whatever they do and however long they take", () => {
  let g = R.newGame(people(2), { mode: "jam", style: "pop" }, NOW);
  const put = (h, seat, part, col, row = 0, now = NOW) => R.act(h, seat, { t: "cell", song: 0, part, sec: 0, col, row, on: true, turn: h.turn }, now);
  for (const part of M.BAND) g = put(g, 0, part, 0);
  assert.equal(R.act(g, 0, { t: "ready", on: true, turn: g.turn }, NOW), null, "there is nothing to be done with");
  for (let h = 1; h < 200; h++) assert.equal(R.tick(g, NOW + h * 3600e3), null);
  g = put(g, 1, "drums", 4, 2, NOW + 1e9);
  assert.deepEqual(g.songs[0].by.drums, [0, 1]);
  g = R.removePlayer(g, 0, NOW + 1e9);
  assert.equal(g.phase, "write");
  assert.equal(R.tick(g, NOW + 2e9), null);
  assert.ok(put(g, 1, "bass", 3), "the other goes on alone");
  assert.ok(R.removePlayer(g, 1, NOW + 1e9).done);
});

test("a jam with a computer: it writes its part and the person goes on", () => {
  const mixed = [...people(1), ...people(2, "normal")];
  let g = R.newGame(mixed, { mode: "jam" }, NOW), now = NOW;
  for (let i = 0; i < 2000; i++) g = R.tick(g, now += 250) || g;
  assert.equal(g.phase, "write");
  assert.equal(M.BAND.filter(p => g.songs[0].grid[p].flat().some(Boolean)).length, 2);
});

test("jams saved when they still ended: nobody is locked out, and one being listened to goes back to writing", () => {
  const g = R.newGame(people(2), { mode: "jam" }, NOW);
  delete g.songs[0].key;
  assert.ok(R.keyOf(g, 0) > 0);
  const waiting = { ...g, ready: [true, false] };
  assert.ok(R.act(waiting, 0, { t: "cell", song: 0, part: "drums", sec: 0, col: 0, row: 0, on: true, turn: 0 }, NOW));
  const heard = { ...g, phase: "listen", turn: 1, at: NOW, ends: NOW + 40000, ready: [false, false] }, back = R.tick(heard, NOW + 10);
  assert.equal(back.phase, "write");
  assert.ok(back.turn > heard.turn && !back.ends && R.canWrite(back, 0, 0, "melody") && R.canWrite(back, 1, 0, "plan"));
  assert.equal(R.tick(back, NOW + 1e9), null);
  const over = { ...g, phase: "done", done: true };
  assert.equal(R.tick(over, NOW + 1e9), null);
});

test("the most points wins, level ones share it, and whoever left can't", () => {
  const g = { ...R.newGame(people(3), { mode: "pass" }, NOW), scores: [5, 7, 7] };
  assert.deepEqual(R.winners(g), [1, 2]);
  assert.deepEqual(R.winners({ ...g, players: g.players.map((p, i) => i === 1 ? { ...p, out: true } : p) }), [2]);
  assert.deepEqual(R.winners({ ...g, jam: true }), []);
});

// Everybody puts one note in each part they get, but for those `skip(stage, seat)` says; up to the first song.
function heard(skip = () => false) {
  let g = R.newGame(people(3), { mode: "pass", time: 90 }, NOW);
  while (g.phase === "write") {
    const { stage } = g;
    for (const s of [0, 1, 2]) {
      const job = R.jobOf(g, s);
      if (skip(stage, s)) g.songs[job.song].grid[job.part].forEach(cols => cols.fill(0));
      else g = R.act(g, s, { t: "cell", ...job, sec: 0, col: 0, row: 0, on: true, turn: g.turn }, NOW) || g;
    }
    g = ready(g, [0, 1, 2]);
  }
  return g;
}

test("a clap can move to another part, but not to one's own or an empty one", () => {
  // Song 0: seat 0 writes its drums, seat 2 its chords (left empty), seat 1 its bass, seat 0 its melody.
  const g = heard((stage, s) => stage === 1 && s === 2), [drums, chords, bass] = M.STAGES;
  const clap = (h, seat, part) => R.act(h, seat, { t: "clap", part, turn: h.turn }, NOW);
  assert.equal(g.song, 0);
  assert.equal(clap(g, 0, drums), null, "their own");
  assert.equal(clap(g, 0, chords), null, "nothing in it");
  const one = clap(g, 2, drums);
  assert.equal(R.clapsFor(one.songs[0], drums), 1);
  assert.equal(clap(one, 2, drums), null, "once is enough");
  const two = clap(one, 2, bass);
  assert.deepEqual([drums, bass].map(p => R.clapsFor(two.songs[0], p)), [0, 1]);
});

test("ready can be taken back while others write", () => {
  const g = R.newGame(people(2), { mode: "pass" }, NOW), say = (h, on) => R.act(h, 0, { t: "ready", on, turn: h.turn }, NOW);
  const r = say(g, true);
  assert.deepEqual(r.ready, [true, false]);
  assert.equal(say(r, true), null);
  const back = say(r, false);
  assert.deepEqual(back.ready, [false, false]);
  assert.ok(R.canWrite(back, 0, R.jobOf(back, 0).song, R.jobOf(back, 0).part));
});

test("leaving: a part begun stays as it is, an empty one is written for them, and later ones are nobody's", () => {
  const g = ready(R.newGame(people(3), { mode: "pass", time: 90 }, NOW), [0, 1, 2]), job = R.jobOf(g, 0);
  assert.equal(g.stage, 1);
  const begun = R.act(g, 0, { t: "cell", ...job, sec: 0, col: 0, row: 0, on: true, turn: g.turn }, NOW);
  const part = h => h.songs[job.song].grid[job.part];
  assert.deepEqual(part(R.removePlayer(begun, 0, NOW)), part(begun));
  const gone = R.removePlayer(g, 0, NOW);
  assert.ok(part(gone).flat().some(Boolean));
  const later = ready(gone, [1, 2]), next = R.jobOf(later, 0);
  assert.equal(later.stage, 2);
  assert.deepEqual(later.songs[next.song].by[next.part], []);
  assert.ok(later.songs[next.song].grid[next.part].flat().some(Boolean));
});
