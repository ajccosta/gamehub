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
