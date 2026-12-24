// Rabisco's rules: pure functions over a plain-JSON game. A turn runs pick (the drawer takes one of
// three words) → draw (the others guess) → reveal, once for every player in each round. With teams, only
// the drawer's team guesses, the first right guess ends the turn and its points are the team's. The word is in
// the state, as other games' secrets are; the view shows it only to those who may see it. ink.js says
// how the drawing is kept.
import { LANGS, judge } from "./words.js";
import { WORD_SETTINGS, choice, shuffle, newSeed, deal } from "./deck.js";
import { redraw } from "./ink.js";
import * as teams from "./teams.js";
import { readSettings } from "../../settings.js";
import { scope } from "../../i18n.js";

const { t: tx } = scope("rabisco");

export const PICK_MS = 15000, REVEAL_MS = 6000;
export const GUESS_MAX = 40, LOG_KEEP = 40;
const BEST = 300, LEAST = 100;   // points for a right guess at the start and at the very end
export const TEAMS = 2, TEAMS_FROM = 4;   // teams, and the players it takes for each to have a guesser
const DRAWER = 200;              // the drawer's points when everyone guessed it, and less in proportion

export const SETTINGS = [
  choice("rounds", "Rounds", 2, [1, 2, 3, 4, 5], n => tx("{n} {n|round|rounds}", { n })),
  choice("secs", "Drawing time", 80, [40, 60, 80, 100, 120, 180], n => tx("{n} s to draw", { n })),
  ...WORD_SETTINGS,
  choice("teams", "Teams", 0, [0, 1], v => v ? tx("Two teams (4 players or more)") : tx("No teams")),
];

export function newGame(players, settings = {}, now = 0) {
  const g = {
    players: players.map(p => ({ name: p.name, color: p.color })), set: readSettings(SETTINGS, settings),
    scores: players.map(() => 0), seed: newSeed(now),
    round: 1, turn: -1, drawer: -1, done: false,
  };
  g.teams = !!g.set.teams && players.length >= TEAMS_FROM;
  nextTurn(g, now);
  return g;
}

const active = g => g.players.map((_, i) => i).filter(i => !g.players[i].out);
export const hasGot = (g, seat) => g.got.some(x => x.s === seat);
// Teams take every other seat. Without teams a player is only on their own side.
export const teamOf = (g, seat) => g.teams ? teams.teamOf(seat, TEAMS) : seat;
// Whether a seat is one of this turn's guessers, whatever the phase.
export const isGuesser = (g, seat) => seat >= 0 && seat !== g.drawer && !g.players[seat].out && (!g.teams || teamOf(g, seat) === teamOf(g, g.drawer));
// Who can still guess this turn: with teams, nobody once one of them has it.
export const guessing = g => g.phase === "draw" && !(g.teams && g.got.length) ? active(g).filter(i => isGuesser(g, i) && !hasGot(g, i)) : [];
// Adds points to a seat or, with teams, to everyone on its team, so a seat's score is its team's.
const award = (g, seat, pts) => g.scores.forEach((_, i) => { if (teamOf(g, i) === teamOf(g, seat)) g.scores[i] += pts; });
export const turnOf = g => !g.done && g.phase !== "reveal" ? g.drawer : -1;

// The next seat to draw and its round: in seat order, or with teams each team in turn (teams.js).
function nextDrawer(g) {
  if (g.teams) return teams.nextUp(g, TEAMS);
  let { drawer, round } = g;
  do if (++drawer >= g.players.length) { drawer = 0; round++; } while (g.players[drawer].out);
  return { drawer, round };
}
// The next player's turn to draw, or the end of the game.
function nextTurn(g, now) {
  const { drawer, round } = nextDrawer(g), turn = g.turn + 1;
  if (round > g.set.rounds) { g.done = true; return; }
  if (g.teams) teams.drew(g, TEAMS, drawer);
  Object.assign(g, {
    round, drawer, turn, phase: "pick", at: now, ends: now + PICK_MS,
    choices: deal(g.set, g.seed, turn), word: "", hints: [],
    got: [], drew: 0, log: [], ops: [], rev: 0,
  });
}
function startDrawing(g, word, now) {
  const letters = [...word].map((c, i) => /[\p{L}\p{N}]/u.test(c) ? i : -1).filter(i => i >= 0);
  Object.assign(g, {
    phase: "draw", at: now, ends: now + g.set.secs * 1000, word, choices: [],
    hints: shuffle(letters, g.seed + g.turn + 1).slice(0, Math.floor(letters.length * .4)),
  });
}
function endTurn(g, now) {
  const could = g.players.filter((p, i) => i !== g.drawer && (!p.out || hasGot(g, i))).length;
  g.drew = !g.teams && could && !g.players[g.drawer].out ? Math.round(DRAWER * g.got.length / could / 10) * 10 : 0;
  g.scores[g.drawer] += g.drew;
  Object.assign(g, { phase: "reveal", at: now, ends: now + REVEAL_MS });
}

// The word as a guesser sees it at `now`: a list of its characters, null for a letter still hidden. The
// letters in g.hints come up one by one, spread over the middle of the time.
export function hint(g, now) {
  const part = (now - g.at) / (g.ends - g.at), n = g.hints.length;
  const open = g.hints.filter((_, k) => part >= .3 + .6 * (k + 1) / (n + 1));
  return [...g.word].map((c, i) => open.includes(i) || !/[\p{L}\p{N}]/u.test(c) ? c : null);
}

// What each player may do in each phase; every entry changes g (a copy) and returns false to refuse.
// The view sends the turn it was looking at, so a late message can't land in the next one.
const ACTIONS = {
  pick: {
    pick(g, seat, a, now) {
      if (seat !== g.drawer || !Number.isInteger(a.i) || !g.choices[a.i]) return false;
      startDrawing(g, g.choices[a.i], now);
    },
    // The home screen's preview draws only words it has a doodle of (demo.js).
    show(g, seat, a, now) {
      if (seat !== g.drawer || !LANGS[g.set.lang].words.includes(a.word)) return false;
      startDrawing(g, a.word, now);
    },
  },
  draw: {
    draw: (g, seat, a) => seat === g.drawer && redraw(g, a),
    guess(g, seat, a, now) {
      if (!guessing(g).includes(seat) || typeof a.x !== "string") return false;
      const x = a.x.replace(/[\s\p{C}]+/gu, " ").trim().slice(0, GUESS_MAX);
      const before = g.log.filter(l => l.s === seat).pop();
      if (!x || (before && before.x === x)) return false;
      const k = judge(x, g.word, g.set.lang), n = g.log.length ? g.log[g.log.length - 1].n + 1 : 1;
      g.log = [...g.log, k === "right" ? { n, s: seat, k } : { n, s: seat, k, x }].slice(-LOG_KEEP);
      if (k !== "right") return;
      const pts = Math.round((LEAST + (BEST - LEAST) * (g.ends - now) / (g.ends - g.at)) / 10) * 10;
      g.got.push({ s: seat, pts });
      award(g, seat, pts);
      if (!guessing(g).length) endTurn(g, now);
    },
  },
  reveal: {
    next(g, seat, a, now) {
      if (seat !== g.drawer) return false;
      nextTurn(g, now);
    },
  },
};

export function act(g0, seat, a, now) {
  if (!g0 || g0.done || !a || typeof a !== "object" || a.turn !== g0.turn || !g0.players[seat] || g0.players[seat].out) return null;
  const does = ACTIONS[g0.phase];
  if (now >= g0.ends || !Object.hasOwn(does, a.t)) return null;
  const g = JSON.parse(JSON.stringify(g0));
  return does[a.t](g, seat, a, now) === false ? null : g;
}

export function tick(g0, now) {
  if (g0.done || now < g0.ends) return null;
  const g = JSON.parse(JSON.stringify(g0));
  if (g.phase === "pick") startDrawing(g, g.choices[0], now);
  else if (g.phase === "draw") endTurn(g, now);
  else nextTurn(g, now);
  return g;
}

export function removePlayer(g0, seat, now) {
  if (g0.done || !g0.players[seat] || g0.players[seat].out) return g0;   // a finished game keeps its winners
  const g = JSON.parse(JSON.stringify(g0));
  g.players[seat].out = true;
  if (g.teams ? Array.from({ length: TEAMS }, (_, k) => k).some(k => teams.mates(g, k, TEAMS).length < 2) : active(g).length < 2) g.done = true;
  else if (g.phase === "pick" && seat === g.drawer) nextTurn(g, now);
  else if (g.phase === "draw" && (seat === g.drawer || !guessing(g).length)) endTurn(g, now);
  return g;
}

export function winners(g) {
  const best = Math.max(...active(g).map(i => g.scores[i]));
  return active(g).filter(i => g.scores[i] === best);
}
