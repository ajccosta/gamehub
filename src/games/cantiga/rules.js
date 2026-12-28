// Cantigas de Amigo's rules, as pure functions over plain JSON.
//
// Passing round (mode "pass"): there is a song for each player. In every stage each player writes one
// part of one song (STAGES), then the songs move on a seat, so a song's parts come from different people.
// Then all listen to each song and clap for the part they liked best. Points: rule cards kept, and claps.
// Jam (mode "jam"): one song, everyone writes any part of it at once, with no clock, no points and no end:
// it goes on until they leave, and a song kept from another time can take its place (`open`).
import { STAGES, BAND, STYLES, STYLE_IDS, TITLES, PARTS, newSong, validCell, withRow, inTempo, tempoOf, styleTempo, songLen, random, shuffled } from "./music.js";
import { CARDS, dealCards, cardPoints } from "./cards.js";
import { compose } from "./compose.js";
import { checkSong } from "./file.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("cantiga");

export const LEAD_MS = 2000;    // from the end of writing to the first note, and between songs
export const CLAP_MS = 12000;   // to clap after a song ends
const SETTLE_MS = 1500, COLUMN_MS = 600;   // how fast a computer writes
export const CLAP = 2;          // points

const choice = (key, label, def, values, text, more) => ({ key, label, def, options: () => values.map(v => [v, text(v)]), summary: text, ...more });
export const MODES = { pass: () => t("Pass it round"), jam: () => t("Free jam") };
const isJam = st => st.mode === "jam";
export const SETTINGS = [
  choice("mode", "Game", "pass", Object.keys(MODES), m => MODES[m]()),
  choice("style", "Style", "any", ["any", ...STYLE_IDS], s => s === "any" ? t("Any style") : tr(STYLES[s].name)),
  choice("time", "Time for each part", 90, [45, 60, 90, 120, 180, 0], s => s ? t("{n} s a part", { n: s }) : t("No time limit"), { hidden: isJam }),
];

const copy = g => JSON.parse(JSON.stringify(g));
const seedOf = now => Math.floor(Math.abs(now || 0)) % 2147483646 + 1;
const has = (table, k) => typeof k === "string" && Object.hasOwn(table, k);

const nobody = () => Object.fromEntries(STAGES.map(p => [p, []]));
// What tells a song from the others a device keeps (shelf.js).
export const keyOf = (g, i) => g.songs[i].key ?? g.seed + i;

export function newGame(players, settings, now = 0) {
  const seed = seedOf(now), rand = random(seed), jam = settings.mode === "jam", n = players.length;
  const styles = has(STYLES, settings.style) ? [settings.style] : shuffled(STYLE_IDS, rand), titles = shuffled(TITLES.map((_, i) => i), rand);
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color, ...(p.ai && { bot: p.ai.level || "normal" }) })),
    jam, set: { time: jam ? 0 : settings.time ?? 90 }, seed,
    songs: Array.from({ length: jam ? 1 : n }, (_, i) => ({
      ...newSong(styles[i % styles.length], titles[i % titles.length]),
      by: nobody(), claps: {}, key: seed + i,
      cards: Object.fromEntries(STAGES.map(p => [p, jam ? [] : dealCards(p, shuffled(Object.keys(CARDS), rand))])),
    })),
    phase: "write", turn: 0, stage: 0, song: 0, at: 0, ends: 0, ready: [], bots: {}, wrote: 0, scores: players.map(() => 0), done: false,
  };
  startWriting(g, now);
  return g;
}

// ---- Who writes what ----
export const isBot = (g, seat) => !!g.players[seat].bot;
// The part a seat writes in this stage of passing round, as {song, part}.
export const jobOf = (g, seat) => g.jam || g.phase !== "write" || seat < 0 ? null : { song: (seat + g.stage) % g.songs.length, part: STAGES[g.stage] };
// Whoever is writing any part of a song now: they may change its tempo too. In a jam that is everybody.
export const writesIn = (g, seat, song) => g.phase === "write" && (g.jam || !g.ready[seat]) && !g.players[seat].out && song === (g.jam ? 0 : jobOf(g, seat).song);
export const canWrite = (g, seat, song, part) => writesIn(g, seat, song) && (g.jam || jobOf(g, seat).part === part);
// The parts a seat may clap for: those with something in them that somebody else wrote.
export const clappable = (g, seat, song = g.songs[g.song]) => g.jam ? [] : STAGES.filter(p => song.by[p].some(s => s !== seat) && !song.by[p].includes(seat) && song.grid[p].flat().some(Boolean));
const here = (g, seat) => !g.players[seat].out && !isBot(g, seat);
export const waitingFor = g => g.players.map((_, i) => i).filter(i => !g.players[i].out && !g.ready[i]);

// ---- Computer players: they decide on their whole part at once, then write it down column by column ----
function startWriting(g, now) {
  g.phase = "write"; g.at = now; g.ends = g.set.time ? now + g.set.time * 1000 : 0;
  g.ready = g.players.map(p => !!p.out); g.bots = {}; g.wrote = 0;
  g.players.forEach((p, seat) => {
    if (p.bot && !p.out) giveBot(g, seat);
    const job = jobOf(g, seat);
    if (!job) return;
    if (p.out) finishFor(g, job, seat);
    else g.songs[job.song].by[job.part] = [seat];
  });
}
function giveBot(g, seat) {
  const job = jobOf(g, seat) || { song: 0, part: BAND.find(p => !g.songs[0].by[p].length) };
  if (!job.part) { g.ready[seat] = true; return; }   // a jam with every instrument taken: it only listens
  const song = g.songs[job.song];
  song.by[job.part] = [seat];
  g.bots[seat] = { ...job, want: compose(song, job.part, g.seed + seat * 101 + g.stage * 1009, g.players[seat].bot, song.cards[job.part]) };
}
const longest = part => PARTS[part].cols * PARTS[part].secs;
function writeBots(g, upTo) {
  for (const [seat, b] of Object.entries(g.bots)) {
    const { cols } = PARTS[b.part], grid = g.songs[b.song].grid[b.part], n = Math.min(upTo, longest(b.part));
    for (let k = g.wrote; k < n; k++) grid[Math.floor(k / cols)][k % cols] = b.want[Math.floor(k / cols)][k % cols];
    if (upTo >= longest(b.part)) { g.ready[seat] = true; delete g.bots[seat]; }
  }
  g.wrote = upTo;
}

// ---- Moving on ----
function listen(g, song, now) {
  g.phase = "listen"; g.song = song; g.at = now + LEAD_MS; g.ready = g.players.map(p => !!p.out);
  g.ends = Math.round(g.at + songLen(g.songs[song]) * 1000) + (g.jam ? SETTLE_MS : CLAP_MS);
}
export const songEnds = g => g.at + songLen(g.songs[g.song]) * 1000;
function advance(g, now) {
  g.turn++;
  if (g.phase === "write") {
    writeBots(g, 64);
    if (!g.jam && ++g.stage < STAGES.length) startWriting(g, now);
    else listen(g, 0, now);
    return g;
  }
  settle(g);
  if (g.song + 1 < g.songs.length) listen(g, g.song + 1, now);
  else { g.done = true; g.phase = "done"; g.at = now; g.ends = 0; }
  return g;
}
// A song has been heard: the computers clap, and its points are counted.
function settle(g) {
  const song = g.songs[g.song], rand = random(g.seed + g.song * 31);
  if (g.jam) return;
  g.players.forEach((p, seat) => { const can = clappable(g, seat); if (p.bot && !p.out && can.length) song.claps[seat] = can[Math.floor(rand() * can.length)]; });
  for (const p of STAGES) for (const seat of song.by[p]) g.scores[seat] += pointsFor(song, p);
}
export const clapsFor = (song, part) => Object.values(song.claps).filter(p => p === part).length;
export const pointsFor = (song, part) => cardPoints(song, song.cards[part]) + CLAP * clapsFor(song, part);

// Everyone has finished with this stage or song.
function settled(g, now) {
  const seats = g.players.map((_, i) => i);
  if (g.phase === "write") return !g.jam && seats.every(i => g.players[i].out || g.ready[i]);
  if (seats.some(i => here(g, i)) && seats.every(i => !here(g, i) || g.ready[i])) return true;
  return now >= songEnds(g) + SETTLE_MS && seats.every(i => !here(g, i) || g.songs[g.song].claps[i] || !clappable(g, i).length);
}

const ACTIONS = {
  write: {
    // one square on or off
    cell(g, seat, a) {
      const grid = target(g, seat, a), p = PARTS[a.part];
      if (!grid || !Number.isInteger(a.col) || a.col < 0 || a.col >= p.cols || !Number.isInteger(a.row) || a.row < 0 || a.row >= p.rows) return false;
      const cols = grid[a.sec], next = withRow(a.part, cols[a.col], a.row, !!a.on);
      if (next === cols[a.col]) return false;
      cols[a.col] = next;
      touched(g, seat, a);
    },
    // several steps of a section at once: cleared, copied, or a computer's
    fill(g, seat, a) {
      const grid = target(g, seat, a), from = a.from ?? 0;
      if (!grid || !Array.isArray(a.cols) || !a.cols.length || !Number.isInteger(from) || from < 0 || from + a.cols.length > PARTS[a.part].cols || !a.cols.every(m => validCell(a.part, m))) return false;
      a.cols.forEach((m, i) => { grid[a.sec][from + i] = m; });
      touched(g, seat, a);
    },
    style(g, seat, a) {
      if (!g.jam || !has(STYLES, a.style) || g.songs[0].style === a.style) return false;
      const song = g.songs[0], own = tempoOf(song) === styleTempo(song);
      song.style = a.style;
      if (own) song.bpm = styleTempo(song);   // a speed somebody chose stays
    },
    tempo(g, seat, a) {
      if (!Number.isFinite(a.bpm) || !Number.isInteger(a.song) || !writesIn(g, seat, a.song)) return false;
      const song = g.songs[a.song], bpm = inTempo(a.bpm);
      if (bpm === tempoOf(song)) return false;
      song.bpm = bpm;
    },
    ready(g, seat, a) {
      if (g.jam || g.ready[seat] === !!a.on) return false;
      g.ready[seat] = !!a.on;
    },
    // a song from a file or a device's shelf, in place of the jam's own
    open(g, seat, a, now) {
      const song = g.jam && checkSong(a.song);
      if (!song) return false;
      Object.assign(g.songs[0], song, { by: nobody(), key: Number.isSafeInteger(a.key) && a.key > 0 ? a.key : seedOf(now) });
      for (const s of Object.keys(g.bots)) { delete g.bots[s]; g.ready[s] = true; }
      g.turn++;
    },
  },
  listen: {
    clap(g, seat, a) {
      if (!clappable(g, seat).includes(a.part) || g.songs[g.song].claps[seat] === a.part) return false;
      g.songs[g.song].claps[seat] = a.part;
    },
    ready(g, seat, a) {
      if (!a.on || g.ready[seat]) return false;
      g.ready[seat] = true;
    },
  },
};
function target(g, seat, a) {
  if (!has(PARTS, a.part) || !Number.isInteger(a.song) || !canWrite(g, seat, a.song, a.part)) return null;
  const grid = g.songs[a.song].grid[a.part];
  return Number.isInteger(a.sec) && a.sec >= 0 && a.sec < grid.length ? grid : null;
}
// In a jam, whoever changes a part is one of its writers, and a computer still at it leaves it to them.
function touched(g, seat, a) {
  if (!g.jam) return;
  const by = g.songs[0].by[a.part];
  if (!by.includes(seat)) by.push(seat);
  for (const [s, b] of Object.entries(g.bots)) if (+s !== seat && b.part === a.part) { delete g.bots[s]; g.ready[s] = true; }
}

export function act(g, seat, a, now) {
  const p = g.players[seat], f = p && !p.out && a && !g.done && a.turn === g.turn && has(ACTIONS[g.phase], a.t) && ACTIONS[g.phase][a.t];
  if (!f) return null;
  const next = copy(g);
  if (f(next, seat, a, now) === false) return null;
  return settled(next, now) ? advance(next, now) : next;
}

export function tick(g, now) {
  if (g.done) return null;
  if (g.jam && g.phase === "listen" && !empty(g)) return backToWriting(copy(g), now);
  if (g.phase === "write" && Object.keys(g.bots).length) {
    const upTo = Math.floor((now - g.at) / COLUMN_MS);
    if (upTo > g.wrote) {
      const next = copy(g);
      writeBots(next, upTo);
      return settled(next, now) ? advance(next, now) : next;
    }
  }
  if ((g.ends && now >= g.ends) || settled(g, now) || (g.jam && g.phase === "write" && alone(g, now))) return advance(copy(g), now);
  return null;
}
// A jam with only computers in it ends by itself, once they have played with it a while.
const empty = g => !g.players.some((_, i) => here(g, i));
const alone = (g, now) => empty(g) && !Object.keys(g.bots).length && now > g.at + 30000;

// A jam saved while everybody listened, from when that was its end: it goes on.
function backToWriting(g, now) {
  g.phase = "write"; g.at = now; g.ends = 0; g.bots = {}; g.turn++;
  g.ready = g.players.map(p => !!(p.out || p.bot));
  return g;
}

// Whoever leaves a passing game is replaced, for the parts they still owe, by a computer that scores nothing for them.
export function removePlayer(g, seat, now) {
  if (g.done || g.players[seat].out) return g;
  const next = copy(g);
  next.players[seat].out = true;
  delete next.bots[seat];
  const job = jobOf(next, seat);
  if (job && !next.ready[seat]) finishFor(next, job, seat);
  next.ready[seat] = true;
  if (next.players.every(p => p.out)) { next.done = true; next.phase = "done"; return next; }
  return settled(next, now) ? advance(next, now) : next;
}
function finishFor(g, job, seat) {
  const song = g.songs[job.song];
  if (job.part === "plan" || !song.grid[job.part].flat().some(Boolean)) song.grid[job.part] = compose(song, job.part, g.seed + seat * 101 + g.stage * 1009, "normal", []);
}

export const turnOf = () => -1;
export function winners(g) {
  if (g.jam || g.players.length < 2) return [];
  const best = Math.max(-1, ...g.scores.filter((_, i) => !g.players[i].out));
  return g.scores.map((s, i) => s === best && !g.players[i].out ? i : -1).filter(i => i >= 0);
}
