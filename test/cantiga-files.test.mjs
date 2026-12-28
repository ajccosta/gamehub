import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/games/cantiga/rules.js";
import * as M from "../src/games/cantiga/music.js";
import { compose } from "../src/games/cantiga/compose.js";
import { scoreOf, wavBytes } from "../src/games/cantiga/wav.js";
import { toData, toBytes, checkSong, openSong, openFile, CHUNK } from "../src/games/cantiga/file.js";
import { withChunk, chunkOf } from "../src/games/cantiga/riff.js";
import { midiBytes, PROGRAMS, DRUM_NOTES } from "../src/games/cantiga/midi.js";
import { FORMATS } from "../src/games/cantiga/formats.js";

const NOW = 1e12;
const people = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const written = (style, seed) => {
  const song = { ...M.newSong(style, seed % M.TITLES.length), bpm: 60 + seed * 8 };
  for (const p of M.STAGES) song.grid[p] = compose(song, p, seed, "normal");
  return song;
};
const text = s => new TextEncoder().encode(s);
const wav = () => new Uint8Array(wavBytes([Float32Array.from({ length: 501 }, (_, i) => Math.sin(i))], 44100));

test("a song comes back from its file as it was, in every style, by itself and inside a sound file", () => {
  M.STYLE_IDS.forEach((style, i) => {
    const song = written(style, i + 1);
    assert.deepEqual(openSong(toBytes(song)), { song });
    assert.deepEqual(openSong(withChunk(wav(), CHUNK, toBytes(song))), { song });
    assert.ok(toBytes(song).length < 2000);
  });
  const { bpm, ...old } = written("rock", 3);
  assert.equal(openSong(toBytes(old)).song.bpm, M.STYLES.rock.bpm, "one from before it had a tempo of its own");
});

test("the chunk leaves the sound as it was, in a proper RIFF file", () => {
  for (const held of [text("odd"), text("even")]) {
    const plain = wav(), file = withChunk(plain, CHUNK, held), v = new DataView(file.buffer);
    assert.deepEqual(file.slice(8, plain.length), plain.slice(8));
    assert.equal(v.getUint32(4, true), file.length - 8);
    assert.equal(file.length % 2, 0);
    assert.deepEqual([...chunkOf(file, CHUNK)], [...held]);
    assert.equal(chunkOf(plain, CHUNK), null);
  }
});

test("anything that isn't a song is refused, and says why", async () => {
  const good = toData(written("pop", 2)), fresh = () => JSON.parse(JSON.stringify(good));
  const spoil = {
    format: d => d.format = "other", version: d => d.v = 0, "version as text": d => d.v = "1", "no style": d => delete d.style, "a made-up style": d => d.style = "constructor",
    "style of another kind": d => d.style = ["pop"], title: d => d.title = 999, "title as text": d => d.title = "<img src=x onerror=alert(1)>", "half a title": d => d.title = 1.5,
    tempo: d => d.bpm = "fast", "empty tempo": d => d.bpm = null, "no grid": d => delete d.grid, "grid as a list": d => d.grid = [], "a part missing": d => delete d.grid.bass,
    "a section missing": d => d.grid.drums.pop(), "a section too many": d => d.grid.drums.push(d.grid.drums[0]), "short": d => d.grid.melody[0].pop(), "long": d => d.grid.plan[0].push(0),
    "two chords at once": d => d.grid.chords[0][0] = 3, "a row that isn't there": d => d.grid.bass[0][0] = 16, negative: d => d.grid.drums[0][0] = -1, fraction: d => d.grid.drums[0][0] = .5,
    "a cell as text": d => d.grid.drums[0][0] = "1", "an empty cell": d => d.grid.drums[0][0] = null,
  };
  for (const [name, f] of Object.entries(spoil)) { const d = fresh(); f(d); assert.equal(checkSong(d), null, name); assert.ok(openSong(text(JSON.stringify(d))).problem, name); }
  for (const bad of [null, 5, "song", [], [good], undefined]) assert.equal(checkSong(bad), null);
  const holes = fresh(); holes.grid.drums[0] = Array(16); assert.equal(checkSong(holes), null);
  // what it doesn't know is left behind, and the tempo is brought within limits
  const more = { ...fresh(), bpm: 1e9, by: { drums: ["<b>"] }, extra: "x" }, song = checkSong(more);
  assert.deepEqual(Object.keys(song).sort(), ["bpm", "grid", "style", "title"]);
  assert.equal(song.bpm, M.TEMPO.max);
  assert.equal(checkSong(JSON.parse(JSON.stringify(good).replace("{", '{"__proto__":{"a":1},'))).a, undefined);

  const says = { sound: openSong(wav()), newer: openSong(text(JSON.stringify({ ...good, v: 2 }))), other: openSong(text("hello")), big: openSong(text(JSON.stringify({ ...good, x: "y".repeat(30000) }))) };
  assert.equal(new Set(Object.values(says).map(r => r.problem)).size, 4);
  for (const r of [openSong(new Uint8Array(0)), openSong(new Uint8Array([255, 254, 0])), openSong(withChunk(wav(), CHUNK, text("{")))]) assert.equal(r.problem, says.other.problem);
  // a chunk that claims more than the file holds, and files cut anywhere
  const file = withChunk(wav(), CHUNK, toBytes(written("pop", 2)));
  for (let n = 0; n < file.length; n += 37) assert.ok(openSong(file.slice(0, n)).problem);
  let read = 0;
  assert.equal((await openFile({ size: 5e7, arrayBuffer: async () => { read++; } })).problem, says.big.problem);
  assert.equal(read, 0, "too big a file isn't even read");
  assert.ok((await openFile({ size: 5, arrayBuffer: async () => { throw new Error("gone"); } })).problem);
});

test("a jam takes an opened song and goes on with it; a passing game doesn't", () => {
  const song = written("bossa", 4), open = (g, more, seat = 0) => R.act(g, seat, { t: "open", song: toData(song), key: 77, turn: g.turn, ...more }, NOW + 5);
  let g = R.newGame(people(2), { mode: "jam", style: "pop" }, NOW);
  g = R.act(g, 1, { t: "cell", song: 0, part: "drums", sec: 0, col: 0, row: 0, on: true, turn: g.turn }, NOW);
  const next = open(g);
  assert.deepEqual(checkSong(toData(next.songs[0])), song);
  assert.equal(R.keyOf(next, 0), 77);
  assert.ok(Object.values(next.songs[0].by).every(b => !b.length), "whoever wrote it isn't known");
  assert.ok(next.turn > g.turn, "a tap meant for the song before doesn't land in this one");
  assert.ok(R.act(next, 1, { t: "cell", song: 0, part: "melody", sec: 1, col: 3, row: 2, on: !(song.grid.melody[1][3] >> 2 & 1), turn: next.turn }, NOW));
  for (const key of [undefined, -1, 1.5, "7", {}]) assert.ok(Number.isSafeInteger(R.keyOf(open(g, { key }), 0)) && R.keyOf(open(g, { key }), 0) > 0);
  assert.notEqual(R.keyOf(open(g, { key: undefined }), 0), R.keyOf(g, 0));
  assert.equal(open(g, { song: { ...toData(song), title: "<b>" } }), null);
  assert.equal(open(g, { song: undefined }), null);
  assert.equal(open(R.newGame(people(2), { mode: "pass" }, NOW)), null);
  // computers still at it leave the opened song alone
  const bots = R.newGame([...people(1), { name: "B", color: "#000", ai: { level: "hard" } }], { mode: "jam" }, NOW), held = open(bots);
  assert.deepEqual(held.bots, {});
  assert.equal(R.tick(held, NOW + 60000), null);
});

// A MIDI file read back: [{name, notes: [{at, end, key, channel}], program, tempo}].
function readMidi(b) {
  const v = new DataView(b.buffer), word = at => String.fromCharCode(...b.slice(at, at + 4)), out = [];
  assert.equal(word(0), "MThd");
  assert.deepEqual([v.getUint32(4), v.getUint16(8), v.getUint16(12)], [6, 1, 480]);
  let at = 14;
  while (at < b.length) {
    assert.equal(word(at), "MTrk");
    const end = at + 8 + v.getUint32(at + 4), tr = { notes: [] }, on = {};
    let now = 0, last = 0;
    const varied = () => { let n = 0, c; do { c = b[at++]; n = n << 7 | c & 127; } while (c & 128); return n; };
    at += 8;
    while (at < end) {
      now += varied();
      const s = b[at++], kind = s >> 4, channel = s & 15;
      last = s;
      if (s === 255) { const type = b[at++], n = varied(), held = b.slice(at, at + n); at += n; if (type === 3) tr.name = new TextDecoder().decode(held); if (type === 81) tr.tempo = held[0] << 16 | held[1] << 8 | held[2]; if (type === 47) { last = "end"; assert.equal(at, end); } }
      else if (kind === 12) tr.program = b[at++];
      else {
        const key = b[at++], vel = b[at++];
        assert.ok(key < 128 && vel < 128 && (kind === 9 || kind === 8), `${s}`);
        if (kind === 9) { assert.ok(!on[key], `${key} started twice`); on[key] = { at: now, key, channel }; }
        else { tr.notes.push({ ...on[key], end: now }); assert.ok(on[key] && now > on[key].at); delete on[key]; }
      }
    }
    assert.equal(last, "end"); assert.deepEqual(on, {}, "a note left on");
    out.push(tr);
  }
  assert.equal(v.getUint16(10), out.length);
  return out;
}

test("the MIDI file has every note where the song has it, a track for each instrument", () => {
  M.STYLE_IDS.forEach((style, i) => {
    const song = written(style, i + 2), [first, ...parts] = readMidi(midiBytes(song, "Ação", { drums: "Bateria" })), score = scoreOf(song), step = M.stepLen(song);
    assert.equal(first.name, "Ação");
    assert.ok(Math.abs(6e7 / first.tempo - song.bpm) < .01);
    assert.deepEqual(parts.map(p => p.name), ["Bateria", "chords", "bass", "melody"]);
    M.BAND.forEach((part, k) => {
      const want = score.filter(n => n.part === part).map(n => `${Math.round(n.at / step * 240)} ${part === "drums" ? DRUM_NOTES[n.drum] : n.midi}`).sort();
      assert.deepEqual(parts[k].notes.map(n => `${n.at} ${n.key}`).sort(), want, `${style} ${part}`);
      assert.ok(parts[k].notes.every(n => n.channel === (part === "drums" ? 9 : k)));
      if (part !== "drums" && want.length) assert.equal(parts[k].program, PROGRAMS[M.STYLES[style].voices[part]]);
    });
  });
  assert.equal(readMidi(midiBytes(M.newSong("pop", 0), "x")).length, 5, "an empty song too");
  for (const s of Object.values(M.STYLES)) { for (const v of Object.values(s.voices)) assert.ok(PROGRAMS[v] >= 0 && PROGRAMS[v] < 128, v); for (const d of s.kit) assert.ok(DRUM_NOTES[d], d); }
});

test("the formats: each its own kind, with a name and a word on what it is for", async () => {
  assert.equal(new Set(FORMATS.map(f => f.kind)).size, FORMATS.length);
  assert.ok(FORMATS.every(f => f.id && f.name && f.hint && f.type && /^[a-z]+$/.test(f.kind)));
  const song = written("lofi", 3);
  assert.deepEqual(openSong(await FORMATS.find(f => f.id === "song").bytes(song)), { song });
  readMidi(await FORMATS.find(f => f.id === "midi").bytes(song));
});

test("the shelf keeps the newest songs, once each, and drops what isn't a song", async () => {
  const held = {};
  globalThis.localStorage = { getItem: k => held[k] ?? null, setItem: (k, v) => { held[k] = v; } };
  const { shelf, keep } = await import("../src/games/cantiga/shelf.js");
  assert.deepEqual(shelf(), []);
  assert.equal(keep(1, M.newSong("pop", 0)), false, "nothing written, nothing kept");
  assert.deepEqual(shelf(), []);
  const a = written("pop", 1), b = written("rock", 2);
  keep(1, a, 10); keep(2, b, 20);
  assert.deepEqual(shelf().map(e => e.key), [2, 1]);
  assert.equal(keep(1, a, 30), false);
  keep(1, { ...a, bpm: 100 }, 40);
  assert.deepEqual(shelf(), [{ key: 1, at: 40, song: { ...a, bpm: 100 } }, { key: 2, at: 20, song: b }]);
  for (let i = 3; i < 40; i++) keep(i, b, i * 100);
  assert.equal(shelf().length, 20);
  assert.equal(shelf()[0].key, 39);
  const [name] = Object.keys(held), all = JSON.parse(held[name]);
  all[0].song.grid.drums[0][0] = "x"; all[1].key = "k"; all[2] = null;
  held[name] = JSON.stringify(all);
  assert.equal(shelf().length, 17);
  for (const bad of ["{", "5", "null", "{}"]) { held[name] = bad; assert.deepEqual(shelf(), []); }
  delete globalThis.localStorage;
});
