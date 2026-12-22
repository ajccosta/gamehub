// Avelar's rules: pure functions over a plain-JSON game. Every player's character is in the state; the
// view shows each device only its own seats' secrets. The phases run team → vote → quest (→ lady) and
// round again, with the Assassin's last chance when good has three quests.
import { ROLES, MODULES, SIZES, deal, chipOf, sideOf, allowed, looksOf } from "./roles.js";
import { decide } from "./brain.js";
import { scope } from "../../i18n.js";

const { t, msg, tr } = scope("avelar");

const chip = (key, label, hint, group) => ({ key, label, hint, group, def: 0, options: () => [[0, t("Off")], [1, t("On")]], summary: v => v ? tr(label) : "" });
export const SETTINGS = [
  ...[...new Set(Object.keys(ROLES).map(chipOf).filter(Boolean))].map(k => chip(k, ROLES[k].name, ROLES[k].chip.hint, "Characters")),
  ...Object.entries(MODULES).map(([k, m]) => chip(k, m.name, m.hint, "Rules")),
];

// A seeded generator kept in `box.seed`, so every device deals the same.
function rand(box) {
  let t = (box.seed = (box.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(list, box) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(box) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function newGame(players, settings = {}, now = 0) {
  const n = Math.min(10, Math.max(5, players.length)), box = { seed: Math.floor(Math.abs(now || 0)) % 2147483646 + 1 };
  const roles = shuffle(deal(n, settings), box), leader = Math.floor(rand(box) * n);
  const lady = settings.lady ? (leader + n - 1) % n : null;
  return {
    players: players.slice(0, n).map(p => ({ name: p.name, color: p.color })),
    roles, sizes: SIZES[n], need: SIZES[n].map((_, q) => q === 3 && n >= 7 ? 2 : 1),
    quest: 0, leader, phase: "team", team: [], votes: {}, cards: {}, rejects: 0,
    proposals: [], results: [],
    lady, ladyPast: lady === null ? [] : [lady], checks: [],
    switches: roles.includes("lancelot") ? shuffle(["switch", "switch", "stay", "stay", "stay"], box) : null, flips: [], swapped: false,
    seed: box.seed, done: false, winner: null, why: "",
  };
}

const n = g => g.players.length;
export const assassinSeat = g => g.roles.findIndex(k => ROLES[k].assassin);
export const wins = (g, side) => g.results.filter(r => r.ok === (side === "good")).length;

// Who the game is waiting on.
export function pending(g) {
  if (g.done) return [];
  const all = g.players.map((_, i) => i);
  switch (g.phase) {
    case "team": return [g.leader];
    case "vote": return all.filter(i => !(i in g.votes));
    case "quest": return g.team.filter(i => !(i in g.cards));
    case "lady": return [g.lady];
    case "assassin": return [assassinSeat(g)];
  }
  return [];
}
// One seat at a time picks (the leader, the Lady, the Assassin); everyone votes and the team plays
// cards at once, so those phases have nobody on turn.
export const turnOf = g => !g.done && ["team", "lady", "assassin"].includes(g.phase) ? pending(g)[0] : -1;

const end = (g, winner, why) => Object.assign(g, { done: true, winner, why, phase: "done" });
const other = (g, i) => Number.isInteger(i) && i >= 0 && i < n(g);

function nextQuest(g) {
  g.quest++;
  Object.assign(g, { phase: "team", team: [], votes: {}, cards: {} });
  if (g.switches && g.quest >= 2) {
    const card = g.switches.shift();
    g.flips.push(card);
    if (card === "switch") g.swapped = !g.swapped;
  }
}

// Applies one seat's action to g (a copy); false if it isn't allowed.
function step(g, seat, a) {
  if (!a || !pending(g).includes(seat)) return false;
  switch (g.phase) {
    case "team": {
      const team = a.t === "team" && Array.isArray(a.team) ? [...new Set(a.team)].sort((x, y) => x - y) : [];
      if (team.length !== g.sizes[g.quest] || !team.every(i => other(g, i))) return false;
      Object.assign(g, { team, votes: {}, phase: "vote" });
      return true;
    }
    case "vote": {
      if (a.t !== "vote") return false;
      g.votes[seat] = !!a.yes;
      if (Object.keys(g.votes).length < n(g)) return true;
      const votes = g.players.map((_, i) => g.votes[i]), ok = votes.filter(Boolean).length * 2 > n(g);
      g.proposals.push({ quest: g.quest, leader: g.leader, team: g.team, votes, ok });
      g.leader = (g.leader + 1) % n(g);
      if (ok) Object.assign(g, { phase: "quest", cards: {} });
      else if (++g.rejects >= 5) end(g, "evil", msg("Five teams in a row were turned down."));
      else Object.assign(g, { phase: "team", team: [] });
      return true;
    }
    case "quest": {
      const card = a.t === "card" ? (a.fail ? "fail" : "success") : null;
      if (!card || !allowed(g, seat).includes(card)) return false;
      g.cards[seat] = card;
      if (Object.keys(g.cards).length < g.team.length) return true;
      const fails = Object.values(g.cards).filter(c => c === "fail").length;
      g.results.push({ quest: g.quest, team: g.team, fails, ok: fails < g.need[g.quest] });
      g.rejects = 0;
      if (wins(g, "evil") === 3) end(g, "evil", msg("Three quests failed."));
      else if (wins(g, "good") === 3) {
        if (assassinSeat(g) >= 0) g.phase = "assassin";
        else end(g, "good", msg("Three quests succeeded."));
      } else if (g.lady !== null && g.quest >= 1 && g.quest <= 3) g.phase = "lady";
      else nextQuest(g);
      return true;
    }
    case "lady": {
      if (a.t !== "lady" || !other(g, a.of) || a.of === seat || g.ladyPast.includes(a.of)) return false;
      g.checks.push({ by: seat, of: a.of, looks: looksOf(g, a.of), quest: g.quest });
      g.ladyPast.push(a.of);
      g.lady = a.of;
      nextQuest(g);
      return true;
    }
    case "assassin": {
      if (a.t !== "name" || !other(g, a.of) || a.of === seat) return false;
      g.named = a.of;
      if (ROLES[g.roles[a.of]].target) end(g, "evil", msg("The Assassin found {role}.", { role: ROLES[g.roles[a.of]].name }));
      else end(g, "good", msg("Three quests succeeded, and the Assassin missed Merlin."));
      return true;
    }
  }
  return false;
}

// Players who left are played by the computer's rules of thumb, so the game never waits on them.
function settle(g) {
  for (let guard = 0; guard < 500; guard++) {
    const i = pending(g).find(s => g.players[s].out);
    if (i === undefined || !step(g, i, decide(g, i))) return;
  }
}

export function act(g0, seat, a) {
  if (!g0 || g0.done) return null;
  const g = JSON.parse(JSON.stringify(g0));
  if (!step(g, seat, a)) return null;
  settle(g);
  return g;
}

export function removePlayer(g0, seat) {
  const g = JSON.parse(JSON.stringify(g0));
  if (!g.players[seat]) return g0;
  g.players[seat].out = true;
  settle(g);
  return g;
}

export const winners = g => g.done ? g.players.map((_, i) => i).filter(i => sideOf(g, i) === g.winner) : [];
export { sideOf, allowed };
