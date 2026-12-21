// How Avelar's computer players think. A seat weighs every way the evil players could be seated (at
// most 210 of them) by how well it explains what the seat knows (its character's start-of-game
// knowledge, what the Lady showed it) and the public record (who failed which quest, who put forward
// and voted for which team), with FIT (model.js, counted from the computer's own games) saying how
// often each side does what. Good picks and approves the teams most likely to be clean; evil plays to
// look like good, gets onto quests and fails them when it counts, and the Assassin names whoever voted
// most like Merlin. These rules of thumb are the Easy and Normal players; Hard and Strongest play the
// game out ahead with them (plan.js). The players who left and the hover preview play through decide().
import { ROLES, EVIL, sideOf, allowed, knowledge } from "./roles.js";
import { FIT } from "./model.js";

// A number in [0, 1) that every device works out the same for the same game, seat and question.
export function chance(g, me, salt) {
  let h = (g.seed ^ Math.imul(me + 1, 0x9e3779b1) ^ Math.imul(g.proposals.length + 7 * g.results.length + 1, 0x85ebca6b) ^ salt) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const seats = g => g.players.map((_, i) => i);
export const maskOf = list => list.reduce((m, i) => m | 1 << i, 0);
const bits = x => { let c = 0; for (; x; x &= x - 1) c++; return c; };
const comb = (a, b) => b < 0 || b > a ? 0 : b === 0 ? 1 : comb(a - 1, b - 1) * a / b;
const startEvil = (g, i) => ROLES[g.roles[i]].team === "evil";

// The computer's habits that aren't counted from play, and how far it trusts what it was shown.
export const STYLE = {
  merlin: 0.55,        // how much Merlin lets on that he knows: the weight of a world his sight rules out
  goodBar: 0.7,        // good approves a team at least this share as likely to be clean as its own pick
  evilDirtyYes: 0.95,  // evil approving a team with one of its own on it
  evilCleanLead: 0.1,  // evil putting forward a clean first team, to look loyal
  holdBack: 0.45,      // evil playing Success on the first quest
  lady: 0.1,           // the Lady being wrong (the Trickster, a Lancelot who swapped)
  lancelot: 0.05,      // the other Lancelot no longer being on the other side
  never: 1e-4,         // a world the record rules out, kept faintly alive for swapped Lancelots
};
// The levels, by the hub's level ids: how much a seat reads into votes and teams (trust, 0-1), how
// often it votes against its own judgement (slip), whether evil gives itself away (blunt: turns down
// every clean team, fails every quest it can, all of it at once), and for how long it plays the game out
// before each choice (search, ms; plan.js).
export const LEVELS = {
  easy: { trust: 0.3, slip: 0.2, blunt: true },
  normal: { trust: 1 },
  hard: { trust: 1, search: 300 },
  max: { trust: 1, search: 1200 },
};
export const levelOf = id => LEVELS[id] || LEVELS.normal;

// Every way to seat evil at a table of n: masks with EVIL[n] bits.
const MASKS = {};
function masksOf(n) {
  if (MASKS[n]) return MASKS[n];
  const out = [], pick = (from, left, m) => { if (!left) return out.push(m); for (let i = from; i <= n - left; i++) pick(i + 1, left - 1, m | 1 << i); };
  pick(0, EVIL[n], 0);
  return MASKS[n] = out;
}

// What the public record says about each mask, as log-likelihoods: `hard` from the quests (who could
// have played the Fails), `soft` from the teams and votes (scaled by a seat's trust). Every seat at a
// table reads the same record, so it's worked out once and kept.
const records = new Map();
function record(g) {
  const n = g.players.length, key = n + JSON.stringify([g.proposals.map(p => [p.leader, p.team, p.votes]), g.results.map(r => [r.quest, r.team, r.fails])]);
  if (records.has(key)) return records.get(key);
  const masks = masksOf(n), E = EVIL[n], never = Math.log(STYLE.never);
  const props = g.proposals.map((p, k) => {
    const s = p.team.length, count = [0, 1, 2, 3].map(j => comb(E, j) * comb(n - E, s - j));
    for (let j = 4; j <= s; j++) count[3] += comb(E, j) * comb(n - E, s - j);
    return { team: maskOf(p.team), yes: maskOf(seats(g).filter(i => p.votes[i])), leader: p.leader, count,
      forced: g.proposals.slice(0, k).filter(q => q.quest === p.quest && !q.ok).length >= 4 };
  });
  const quests = g.results.map(r => ({ team: maskOf(r.team), fails: r.fails, rows: FIT.fail[r.quest ? 1 : 0] }));
  const hard = new Float64Array(masks.length), soft = new Float64Array(masks.length);
  masks.forEach((evil, j) => {
    for (const q of quests) {
      const k = bits(evil & q.team), row = q.rows[Math.min(k, 3)];
      hard[j] += k < q.fails ? never : Math.log(row[Math.min(q.fails, row.length - 1)]);
    }
    for (const p of props) {
      const k = Math.min(bits(evil & p.team), 3), d = k ? 1 : 0;
      soft[j] += Math.log(FIT.lead[evil >> p.leader & 1 ? "evil" : "good"][k] / p.count[k]);
      if (p.forced) continue;
      for (let i = 0; i < n; i++) {
        const y = FIT.vote[evil >> i & 1 ? "evil" : "good"][d][p.team >> i & 1];
        soft[j] += Math.log(p.yes >> i & 1 ? y : 1 - y);
      }
    }
  });
  if (records.size > 256) records.clear();
  const out = { masks, hard, soft };
  records.set(key, out);
  return out;
}

// The ways evil could be seated as `me` sees them: [{evil, w}], evil a seat mask and w the weight.
// me = -1 is the table, knowing nothing; `asGood` is what `me` would believe as a plain servant (how
// evil works out what the good players think).
export function worlds(g, me = -1, trust = 1, asGood = false) {
  const { masks, hard, soft } = record(g), mine = me >= 0 && !asGood;
  const known = mine ? knowledge(g, me) : [], merlin = mine && ROLES[g.roles[me]].target, bad = mine && startEvil(g, me);
  const twins = maskOf(known.map((k, i) => k === "Merlin or Morgana" ? i : -1).filter(i => i >= 0));
  const out = [];
  masks.forEach((evil, j) => {
    if (me >= 0 && !!(evil >> me & 1) !== bad) return;
    let lw = hard[j] + trust * soft[j];
    known.forEach((k, i) => {
      const e = !!(evil >> i & 1);
      if (k === "evil" && !e) lw += Math.log(merlin ? STYLE.merlin : STYLE.never);
      else if ((k === "looks evil" && !e) || (k === "looks good" && e)) lw += Math.log(STYLE.lady);
      else if (k === "the other Lancelot" && e === bad) lw += Math.log(STYLE.lancelot);
    });
    if (twins && bits(evil & twins) !== bits(twins) - 1) lw += Math.log(STYLE.never);
    out.push({ evil, lw });
  });
  const top = Math.max(...out.map(o => o.lw));
  return out.map(o => ({ evil: o.evil, w: Math.exp(o.lw - top) }));
}
// How likely each seat is to be evil, and a team to be clean, over those worlds.
export const evilOdds = (g, ws) => { const t = ws.reduce((s, o) => s + o.w, 0); return seats(g).map(i => ws.reduce((s, o) => s + (o.evil >> i & 1 ? o.w : 0), 0) / t); };
export const clean = (ws, team) => { const m = maskOf(team); let c = 0, t = 0; for (const o of ws) { t += o.w; if (!(o.evil & m)) c += o.w; } return c / t; };

// The seats `me` knows are on evil's side (themselves included when evil).
export const knownEvil = (g, me) => seats(g).filter(i => i === me ? sideOf(g, me) === "evil" : knowledge(g, me)[i] === "evil");
// `first`, then the seats least likely to be evil by `odds` until the team is full, ties by `me`'s roll.
export function trusted(g, me, odds, size, first = [], skip = []) {
  const rest = seats(g).filter(i => !first.includes(i) && !skip.includes(i)).sort((a, b) => odds[a] - odds[b] || chance(g, me, a * 31) - chance(g, me, b * 31));
  return [...first, ...rest].slice(0, size);
}
const wins = (g, ok) => g.results.filter(r => r.ok === ok).length;

// What seat `me` does now, by the rules of thumb at `level` (a hub level id).
export function decide(g, me, level = "normal") {
  const L = levelOf(level), a = sideOf(g, me) === "evil" ? evilMove(g, me, L) : goodMove(g, me, L);
  if (L.slip && a && a.t === "vote" && g.rejects < 4 && chance(g, me, 9) < L.slip) return { t: "vote", yes: !a.yes };
  return a;
}

function goodMove(g, me, L) {
  const size = g.sizes[g.quest], ws = worlds(g, me, L.trust), odds = evilOdds(g, ws);
  switch (g.phase) {
    case "team": return { t: "team", team: trusted(g, me, odds, size, [me]) };
    case "vote": {
      if (g.rejects === 4 || g.leader === me) return { t: "vote", yes: true };
      // Approve a team nearly as likely to be clean as the best one I could pick myself.
      return { t: "vote", yes: clean(ws, g.team) >= STYLE.goodBar * clean(ws, trusted(g, me, odds, size, [me])) };
    }
    case "quest": return { t: "card", fail: false };
    case "lady": {
      // Look at whoever I'm least sure of.
      const open = seats(g).filter(i => i !== me && !g.ladyPast.includes(i));
      const of = open.sort((a, b) => Math.abs(odds[a] - 0.5) - Math.abs(odds[b] - 0.5) || chance(g, me, a) - chance(g, me, b))[0];
      return { t: "lady", of };
    }
  }
  return null;
}

function evilMove(g, me, L) {
  const evil = knownEvil(g, me), dirty = g.team.some(i => evil.includes(i)), size = g.sizes[g.quest];
  // What the good players make of everyone, judged as a servant in my seat would.
  const table = () => { const ws = worlds(g, me, L.trust, true); return { ws, odds: evilOdds(g, ws) }; };
  switch (g.phase) {
    case "team": {
      const { odds } = table(), allies = evil.filter(i => i !== me);
      if (g.quest === 0 && g.rejects < 4 && chance(g, me, 5) < STYLE.evilCleanLead) return { t: "team", team: trusted(g, me, odds, size, [], evil) };
      // Myself (and the least suspected ally when one Fail won't do), with whoever the table trusts most.
      const first = g.need[g.quest] > 1 && allies.length ? [me, ...trusted(g, me, odds, 1, [], seats(g).filter(i => !allies.includes(i)))] : [me];
      return { t: "team", team: trusted(g, me, odds, size, first, evil) };
    }
    case "vote": {
      // The fifth team goes through anyway: no point standing out against it.
      if (g.rejects === 4) return { t: "vote", yes: true };
      if (dirty) return { t: "vote", yes: chance(g, me, 1) < STYLE.evilDirtyYes };
      // A clean team that would give good its third quest: turn it down. Otherwise vote as a servant
      // would, from what the table has seen.
      if (wins(g, true) === 2 || L.blunt) return { t: "vote", yes: false };
      const { ws, odds } = table();
      return { t: "vote", yes: clean(ws, g.team) >= STYLE.goodBar * clean(ws, trusted(g, me, odds, size, [me])) };
    }
    case "quest": {
      const may = allowed(g, me);
      if (may.length === 1) return { t: "card", fail: may[0] === "fail" };
      if (g.need[g.quest] > 1 || L.blunt) return { t: "card", fail: true };
      // Hold back on the first quest now and then, unless a quest now decides the game; leave the
      // failing to the first known ally on the team when one Fail is enough.
      const must = wins(g, true) === 2 || wins(g, false) === 2;
      if (!must && g.quest === 0 && chance(g, me, 3) < STYLE.holdBack) return { t: "card", fail: false };
      const allies = g.team.filter(i => i !== me && evil.includes(i) && allowed(g, i).includes("fail"));
      return { t: "card", fail: !allies.some(i => i < me) };
    }
    case "lady": {
      const open = seats(g).filter(i => i !== me && !g.ladyPast.includes(i));
      return { t: "lady", of: open[Math.floor(chance(g, me, 4) * open.length)] };
    }
    case "assassin": {
      const score = merlinOdds(g, me);
      const pick = seats(g).filter(i => !evil.includes(i)).sort((a, b) => score[b] - score[a] || chance(g, me, a) - chance(g, me, b));
      return { t: "name", of: pick[0] };
    }
  }
  return null;
}

// How much more each seat's votes and teams look like Merlin's than a servant's, as a log-likelihood
// ratio, with evil as `me` knows it. The Assassin names the highest.
export function merlinOdds(g, me) {
  const evil = maskOf(knownEvil(g, me)), score = seats(g).map(() => 0);
  g.proposals.forEach((p, k) => {
    const team = maskOf(p.team), kk = Math.min(bits(evil & team), 3), d = kk ? 1 : 0;
    if (!(evil >> p.leader & 1)) score[p.leader] += Math.log(FIT.lead.merlin[kk] / FIT.lead.good[kk]);
    if (g.proposals.slice(0, k).filter(q => q.quest === p.quest && !q.ok).length >= 4) return;
    p.votes.forEach((yes, i) => {
      const m = FIT.vote.merlin[d][team >> i & 1], s = FIT.vote.good[d][team >> i & 1];
      score[i] += Math.log(yes ? m / s : (1 - m) / (1 - s));
    });
  });
  return score;
}
