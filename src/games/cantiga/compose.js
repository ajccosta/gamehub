// How a computer player writes a part, from a seed: it makes a few and keeps the one that pleases its
// rule cards best. More tries, better kept cards.
import { STYLES, STEPS, BAR, BAND, CHORUS, SLOTS, PARTS, chordRows, chordAt, fits, random, rowsIn, slotsOf } from "./music.js";
import { cardPoints } from "./cards.js";

export const LEVELS = [
  { id: "easy", name: "Easy", tries: 1 },
  { id: "normal", name: "Normal", tries: 10, def: true },
  { id: "hard", name: "Hard", tries: 80 },
];
const triesOf = id => (LEVELS.find(l => l.id === id) || LEVELS.find(l => l.def)).tries;

const pick = (list, rand) => list[Math.floor(rand() * list.length)];
const lay = (pattern, row) => [...pattern].map(c => c === "." ? 0 : 1 << (c === "x" ? row() : +c));
const twice = f => [f(0), f(1)];

// Rhythms of a bar for each part, x where it plays.
const RHYTHMS = {
  chords: ["x.......", "x...x...", "x...x...", "x..x....", "x..x..x.", "..x...x.", ".x.x.x.x"],
  bass: ["x...x...", "x..x..x.", "x.x.x.x.", "xxxxxxxx", "x..xx...", "..x.x.x.", ".x.x.x.x", "x......."],
  melody: ["x.x.xx..", "x..x..x.", "xx.x.x..", "..x.xxx.", "x...x.x.", "x.xx.x..", "...xx.x.", "x......."],
};

const WRITERS = {
  drums(song, rand) {
    const { kit, groove } = STYLES[song.style], busy = .6 + rand() * .7, skip = rand() < .25, thin = rand() < .25 ? .2 : 1, rest = rand() < .3;
    const bar = extra => Array.from({ length: BAR }, (_, c) => kit.reduce((m, d, r) => {
      const p = groove[d] ? +groove[d][c] / 9 : extra * .06;
      return m | (rand() < (r > 1 ? thin : 1) * (p > .9 ? (r || c || !skip ? 1 : 0) : p * busy) + (r > 1 ? extra * .08 : 0) ? 1 << r : 0);
    }, 0));
    return twice(sec => {
      const one = bar(sec), two = rand() < .7 ? one.slice() : bar(sec);
      if (rand() < .5) { two[6] |= 1 << 1; two[7] |= 1 << (rand() < .5 ? 1 : 2); }   // a small fill
      if (skip) { one[0] &= ~1; two[0] &= ~1; }
      if (rest) two[6] = two[7] = 0;
      return [...one, ...two];
    });
  },
  chords(song, rand) {
    const n = chordRows(song), rhythm = twice(() => pick(RHYTHMS.chords, rand)), few = rand() < .35;
    return twice(sec => {
      const home = rand() < .7 ? 0 : 5, set = few ? [home, pick([3, 4], rand)] : null;
      let last = -1;
      const next = first => {
        let r;
        do r = first && !sec ? home : set ? pick(set, rand) : Math.floor(rand() * n); while (r === last);
        return last = r;
      };
      let first = true;
      const cols = [0, 1].flatMap(() => lay(rhythm[sec], () => { const r = next(first); first = false; return r; }));
      if (sec && rand() < .4) { const at = cols.map((m, i) => m ? i : -1).filter(i => i >= 0); cols[at[at.length - 1]] = cols[at[0]]; }
      return cols;
    });
  },
  bass(song, rand) {
    const rhythm = twice(() => pick(RHYTHMS.bass, rand)), roam = rand();
    return twice(sec => {
      let last = -1;
      return [0, 1].flatMap(() => lay(rhythm[sec], () => {
        let r = rand() < .6 - roam * .5 ? 0 : pick([0, 1, 2, 2, 3, 3], rand);
        if (roam > .5 && r === last) r = (r + 2) % 4;
        return last = r;
      }));
    });
  },
  melody(song, rand) {
    const rhythm = twice(() => pick(RHYTHMS.melody, rand)), pair = rand() < .3, step = 1 + Math.floor(rand() * 2);
    return twice(sec => {
      let r = 1 + Math.floor(rand() * 3) + sec * 2;
      const cols = [];
      for (let bar = 0; bar < 2; bar++) for (let c = 0; c < BAR; c++) {
        const col = bar * BAR + c;
        if (rhythm[sec][c] !== "x") { cols.push(0); continue; }
        const chord = chordAt(song, sec, col), near = [];
        for (let k = -step; k <= step; k++) if (r + k >= 0 && r + k < PARTS.melody.rows && (k || rand() < .4)) near.push(r + k);
        const good = near.filter(k => fits(song, k, chord));
        r = c % 4 === 0 && good.length ? pick(good, rand) : pick(near, rand);
        // the second bar answers the first: the same turn of phrase where it still fits
        if (bar && c < 4 && rand() < .6 && cols[c]) { const was = rowsIn(cols[c])[0]; if (Math.abs(was - r) <= 2) r = was; }
        let mask = 1 << r;
        if (pair) { const low = [r - 2, r - 3].find(k => k >= 0 && fits(song, k, chord)); if (low !== undefined) mask |= 1 << low; }
        cols.push(mask);
      }
      return cols;
    });
  },
  plan(song, rand) {
    const all = (1 << BAND.length) - 1, order = pick([[3, 2, 1, 0], [0, 2, 1, 3], [1, 0, 2, 3], [1, 3, 2, 0], [2, 0, 1, 3]], rand);
    const start = pick(["build", "full", "single"], rand), chorus = pick(["00110011", "00110110", "00100110", "01010101", "00010011", "00011011"], rand);
    let have = 0;
    return [Array.from({ length: SLOTS }, (_, i) => {
      have = start === "build" ? have | (i < 4 ? 1 << order[i] : 0) : start === "single" && !i ? 1 << order[0] : all;
      let m = have;
      if (i === 5 && rand() < .5) m &= ~1;
      if (i === SLOTS - 1 && rand() < .4) m = 1 << order[0] | 1 << 1;
      return m | (+chorus[i] << CHORUS);
    })];
  },
};

// A whole part: its grids. `cards` are the rule cards to please, if any.
export function compose(song, part, seed, level, cards = []) {
  const most = triesOf(level);
  let best = null, points = -1;
  for (let k = 0; k < most; k++) {
    const grid = WRITERS[part](song, random(seed + k * 7919)), p = cardPoints({ ...song, grid: { ...song.grid, [part]: grid } }, cards);
    if (p > points) { best = grid; points = p; }
  }
  return best;
}
