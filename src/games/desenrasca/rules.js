// Desenrasca's rules: pure functions over a plain-JSON game. Teams take turns: one player draws a word,
// their team guesses out loud. Everyone may share one screen, so the word is shown behind a look-away
// step. A turn goes
//   between (who draws next; the last word and drawing) → away (the others look away) → word (the drawer
//   reads it) → look (it's hidden: all look again) → draw → between
// and seeing the word again during the drawing takes the same steps, with the drawing time stopped. A
// drawer alone on their device skips away and look: the word stays on that screen. The word is in the
// state, as other games' secrets are; the view shows it only in those places.
import { LANGS } from "../rabisco/words.js";
import { WORD_SETTINGS, choice, shuffle, newSeed, deal } from "../rabisco/deck.js";
import { redraw } from "../rabisco/ink.js";
import * as sides from "../rabisco/teams.js";
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("desenrasca");

export const WORD_MS = 6000, LOOK_MS = 3000;
const TEAM_COUNTS = {
  2: () => tx("Two teams"),
  3: () => tx("Three teams (6 players or more)"),
  4: () => tx("Four teams (8 players or more)"),
};

export const SETTINGS = [
  choice("rounds", "Rounds", 2, [1, 2, 3, 4, 5], n => tx("{n} {n|round|rounds}", { n })),
  choice("away", "Time to look away", 5, [3, 5, 8, 10, 15], n => tx("{n} s to look away", { n })),
  choice("secs", "Drawing time", 60, [30, 45, 60, 90, 120, 180], n => tx("{n} s to draw", { n })),
  ...WORD_SETTINGS,
  choice("teams", "Teams", 2, [2, 3, 4], n => TEAM_COUNTS[n]()),
];

export function newGame(players, settings = {}, now = 0) {
  const set = readSettings(SETTINGS, settings), teams = Math.max(2, Math.min(set.teams, Math.floor(players.length / 2)));
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color })), set, teams,   // teams: how many there are
    scores: Array(teams).fill(0), seed: newSeed(now),
    round: 1, turn: -1, drawer: -1, last: [],
    phase: "between", at: now, ends: 0, left: 0,     // left: drawing time still to go, while the word is seen again
    alone: false, choices: [], ops: [], rev: 0,
    past: null, over: false, done: false,            // past: {drawer, word, got} of the turn before
  };
  upNext(g);
  return g;
}

export const teamOf = (g, seat) => sides.teamOf(seat, g.teams);
export const mates = (g, team) => sides.mates(g, team, g.teams);
export const turnOf = g => g.done ? -1 : g.drawer;
export const wordOf = g => g.choices[0] || "";
// Whether the word can be swapped for another: only while first reading it.
export const canSwap = g => g.phase === "word" && !g.left && g.choices.length > 1;

// Names who draws next, or finds that all rounds are played.
function upNext(g) {
  const next = sides.nextUp(g, g.teams);
  g.over = next.round > g.set.rounds;
  if (!g.over) Object.assign(g, next);
  else if (g.players[g.drawer].out) g.drawer = g.players.findIndex(p => !p.out);
}
function enter(g, phase, now, ms = 0) { Object.assign(g, { phase, at: now, ends: ms && now + ms }); }
function startDrawing(g, now) {
  const ms = g.left || g.set.secs * 1000;
  g.left = 0;
  enter(g, "draw", now, ms);
}
function endTurn(g, got, now) {
  g.past = { drawer: g.drawer, word: wordOf(g), got };
  if (got) g.scores[teamOf(g, g.drawer)]++;
  g.left = 0;
  g.choices = [];
  enter(g, "between", now);
  upNext(g);
}

// The phases that run on a clock: what comes when it runs out.
const NEXT = {
  away: (g, now) => enter(g, "word", now, WORD_MS),
  word: (g, now) => g.alone ? startDrawing(g, now) : enter(g, "look", now, LOOK_MS),
  look: startDrawing,
  draw: (g, now) => endTurn(g, false, now),
};
const skip = (g, a, now) => NEXT[g.phase](g, now);

// What the drawer may do in each phase; every entry changes g (a copy) and returns false to refuse. The
// view sends the turn it was looking at, so a late message can't land in the next one.
const ACTIONS = {
  between: {
    go(g, a, now) {
      if (g.over) return false;
      const turn = g.turn + 1;
      sides.drew(g, g.teams, g.drawer);
      Object.assign(g, { turn, alone: a.alone === true, choices: shuffle(deal(g.set, g.seed, turn), g.seed + turn), ops: [], rev: 0, past: null });
      if (g.alone) enter(g, "word", now, WORD_MS); else enter(g, "away", now, g.set.away * 1000);
    },
    // The last turn was called wrong: gives its point, or takes it back.
    fix(g) {
      if (!g.past) return false;
      g.past.got = !g.past.got;
      g.scores[teamOf(g, g.past.drawer)] += g.past.got ? 1 : -1;
    },
    finish(g) { if (!g.over) return false; g.done = true; },
  },
  away: { skip },
  word: {
    skip,
    swap(g, a, now) {
      if (!canSwap(g)) return false;
      g.choices.shift();
      enter(g, "word", now, WORD_MS);
    },
    // The home screen's preview draws only words it has a doodle of (demo.js).
    show(g, a) {
      if (g.left || !LANGS[g.set.lang].words.includes(a.word)) return false;
      g.choices = [a.word];
    },
  },
  look: { skip },
  draw: {
    draw: redraw,
    got: (g, a, now) => endTurn(g, true, now),
    pass: (g, a, now) => endTurn(g, false, now),
    peek(g, a, now) {
      if (g.alone) return false;
      g.left = g.ends - now;
      enter(g, "away", now, g.set.away * 1000);
    },
  },
};

export function act(g0, seat, a, now) {
  if (!g0 || g0.done || !a || typeof a !== "object" || a.turn !== g0.turn || seat !== g0.drawer) return null;
  const does = ACTIONS[g0.phase];
  if ((g0.ends && now >= g0.ends) || !Object.hasOwn(does, a.t)) return null;
  const g = JSON.parse(JSON.stringify(g0));
  return does[a.t](g, a, now) === false ? null : g;
}

export function tick(g0, now) {
  if (g0.done || !g0.ends || now < g0.ends) return null;
  const g = JSON.parse(JSON.stringify(g0));
  NEXT[g.phase](g, now);
  return g;
}

export function removePlayer(g0, seat, now) {
  if (g0.done || !g0.players[seat] || g0.players[seat].out) return g0;   // a finished game keeps its winners
  const g = JSON.parse(JSON.stringify(g0));
  g.players[seat].out = true;
  if (g.scores.some((_, k) => mates(g, k).length < 2)) g.done = true;   // nobody left to draw or to guess
  else if (seat !== g.drawer) return g;
  else if (g.phase === "between") upNext(g);
  else endTurn(g, false, now);
  return g;
}

// The teams still playing, best first, and everyone in the best ones.
export const ranking = g => g.scores.map((_, k) => k).filter(k => mates(g, k).length).sort((a, b) => g.scores[b] - g.scores[a]);
export function winners(g) {
  const best = ranking(g);
  return best.filter(k => g.scores[k] === g.scores[best[0]]).flatMap(k => mates(g, k)).sort((a, b) => a - b);
}
