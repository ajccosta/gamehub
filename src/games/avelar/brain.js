// How Avelar's computer players think. A good seat weighs every way the evil players could be seated
// (at most 210 of them) by how well it explains what the seat knows (its character's start-of-game
// knowledge, what the Lady showed it) and the public record (who failed which quest, who put forward
// and voted for which team), with MODEL saying how often each side does what. Teams and votes follow
// from how likely a team is to be clean. Evil seats know their allies and play to look like good.
// The computer seats, the players who left and the hover preview all play through decide().
import { ROLES, EVIL, sideOf, allowed, knowledge } from "./roles.js";

// A number in [0, 1) that every device works out the same for the same game, seat and question.
function chance(g, me, salt) {
  let h = (g.seed ^ Math.imul(me + 1, 0x9e3779b1) ^ Math.imul(g.proposals.length + 7 * g.results.length + 1, 0x85ebca6b) ^ salt) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const seats = g => g.players.map((_, i) => i);
const maskOf = list => list.reduce((m, i) => m | 1 << i, 0);
const bits = x => { let c = 0; for (; x; x &= x - 1) c++; return c; };

// How the computer players expect each side to behave, and how far they trust what they were shown.
// [a, b] pairs are for a clean team and for a team with evil on it.
const MODEL = {
  evilYes: [0.6, 0.95], goodYes: [0.75, 0.4],   // approving a team
  evilLeads: [0.1, 0.9], goodLeads: [0.6, 0.4], // putting one forward
  holdBack: [0.45, 0.2],                        // evil on a quest playing Success (first quest, later)
  merlin: 0.55,    // how much Merlin lets on that he knows, the weight of a world his sight rules out
  lady: 0.1,       // the Lady being wrong (the Trickster, a Lancelot who swapped)
  lancelot: 0.05,  // the other Lancelot no longer being evil
  never: 1e-4,     // a world the record rules out, kept faintly alive for swapped Lancelots
  sharp: 0.05,     // how much good reads into votes and proposals (1: all MODEL says, 0: nothing)
};
// merlin and sharp set the balance: sharper good players or a bolder Merlin win more quests, and a
// bolder Merlin is found more often. In self-play with these, good wins 35-60% of games with Percival,
// Morgana and the Lady, depending on the number of players (fewer players favour evil, as at a table).
const L = (p, k) => k * Math.log(p);

// The ways evil could be seated as `me` sees them (me = -1: the table, knowing nothing): [{evil, w}],
// evil a seat mask and w the weight.
export function worlds(g, me = -1) {
  const n = g.players.length, all = (1 << n) - 1, known = me >= 0 ? knowledge(g, me) : [];
  const merlin = me >= 0 && ROLES[g.roles[me]].target;
  // Each proposal once, with how many were turned down before it that quest (the fifth is forced).
  const props = g.proposals.map((p, k) => ({ team: maskOf(p.team), yes: maskOf(seats(g).filter(i => p.votes[i])), leader: p.leader,
    forced: g.proposals.slice(0, k).filter(q => q.quest === p.quest && !q.ok).length >= 4 }));
  const out = [];
  const add = evil => {
    let lw = 0;
    known.forEach((k, i) => {
      const bad = !!(evil >> i & 1);
      if (k === "evil" && !bad) lw += Math.log(merlin ? MODEL.merlin : MODEL.never);
      else if (k === "looks evil" && !bad) lw += Math.log(MODEL.lady);
      else if (k === "looks good" && bad) lw += Math.log(MODEL.lady);
      else if (k === "the other Lancelot" && !bad) lw += Math.log(MODEL.lancelot);
    });
    const twins = known.map((k, i) => k === "Merlin or Morgana" ? i : -1).filter(i => i >= 0);
    if (twins.length && bits(evil & maskOf(twins)) !== twins.length - 1) lw += Math.log(MODEL.never);
    for (const r of g.results) {
      const k = bits(evil & maskOf(r.team));
      if (k < r.fails) lw += Math.log(MODEL.never);
      else if (!r.fails) lw += L(MODEL.holdBack[r.quest ? 1 : 0], k);
      else lw -= 0.3 * (k - r.fails);
    }
    let soft = 0;
    for (const p of props) {
      const d = p.team & evil ? 1 : 0, lead = evil >> p.leader & 1;
      soft += Math.log(lead ? MODEL.evilLeads[d] : MODEL.goodLeads[d]);
      if (p.forced) continue;
      const ey = bits(evil & p.yes), en = bits(evil & ~p.yes & all), gy = bits(~evil & p.yes & all), gn = bits(~evil & ~p.yes & all);
      soft += L(MODEL.evilYes[d], ey) + L(1 - MODEL.evilYes[d], en) + L(MODEL.goodYes[d], gy) + L(1 - MODEL.goodYes[d], gn);
    }
    out.push({ evil, lw: lw + MODEL.sharp * soft });
  };
  const pick = (from, left, mask) => {
    if (!left) return add(mask);
    for (let i = from; i <= n - left; i++) if (i !== me) pick(i + 1, left - 1, mask | 1 << i);
  };
  pick(0, EVIL[n], 0);
  const top = Math.max(...out.map(o => o.lw));
  return out.map(o => ({ evil: o.evil, w: Math.exp(o.lw - top) }));
}
// How likely each seat is to be evil, and a team to be clean, over those worlds.
const evilOdds = (g, ws) => { const t = ws.reduce((s, o) => s + o.w, 0); return seats(g).map(i => ws.reduce((s, o) => s + (o.evil >> i & 1 ? o.w : 0), 0) / t); };
const clean = (ws, team) => { const m = maskOf(team); let c = 0, t = 0; for (const o of ws) { t += o.w; if (!(o.evil & m)) c += o.w; } return c / t; };

// The seats `me` knows are on evil's side (themselves included when evil).
const knownEvil = (g, me) => seats(g).filter(i => i === me ? sideOf(g, me) === "evil" : knowledge(g, me)[i] === "evil");
// `first`, then the seats least likely to be evil by `odds` until the team is full, ties by `me`'s roll.
function trusted(g, me, odds, size, first = [], skip = []) {
  const rest = seats(g).filter(i => !first.includes(i) && !skip.includes(i)).sort((a, b) => odds[a] - odds[b] || chance(g, me, a * 31) - chance(g, me, b * 31));
  return [...first, ...rest].slice(0, size);
}

export function decide(g, me) {
  const side = sideOf(g, me), size = g.sizes[g.quest];
  if (side === "evil") return evilMove(g, me, size);
  const ws = worlds(g, me), odds = evilOdds(g, ws);
  switch (g.phase) {
    case "team": return { t: "team", team: trusted(g, me, odds, size, [me]) };
    case "vote": {
      if (g.rejects === 4) return { t: "vote", yes: true };
      // Approve a team nearly as likely to be clean as the best one I could pick myself.
      const best = clean(ws, trusted(g, me, odds, size, [me]));
      return { t: "vote", yes: clean(ws, g.team) >= 0.7 * best };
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

function evilMove(g, me, size) {
  const evil = knownEvil(g, me), dirty = g.team.some(i => evil.includes(i));
  switch (g.phase) {
    case "team": {
      // Myself (and an ally when one fail won't do) with whoever the table trusts most.
      const odds = evilOdds(g, worlds(g)), allies = evil.filter(i => i !== me);
      const first = g.need[g.quest] > 1 && allies.length ? [me, trusted(g, me, odds, 1, [], [me, ...seats(g).filter(i => !allies.includes(i))])[0]] : [me];
      return { t: "team", team: trusted(g, me, odds, size, first, evil) };
    }
    case "vote":
      // Approve a team with one of ours on it, and now and then a clean one to look loyal; the fifth
      // team goes through anyway, so no point standing out against it.
      if (g.rejects === 4) return { t: "vote", yes: dirty || chance(g, me, 1) < 0.7 };
      return { t: "vote", yes: dirty || chance(g, me, 1) < MODEL.evilYes[0] };
    case "quest": {
      const may = allowed(g, me);
      if (may.length === 1) return { t: "card", fail: may[0] === "fail" };
      // Hold back on the first quest now and then, and leave the failing to the first known ally on
      // the team when one fail is enough.
      if (g.quest === 0 && chance(g, me, 3) < MODEL.holdBack[0]) return { t: "card", fail: false };
      const allies = g.team.filter(i => i !== me && evil.includes(i) && allowed(g, i).includes("fail"));
      return { t: "card", fail: g.need[g.quest] > 1 || !allies.some(i => i < me) };
    }
    case "lady": {
      const open = seats(g).filter(i => i !== me && !g.ladyPast.includes(i));
      return { t: "lady", of: open[Math.floor(chance(g, me, 4) * open.length)] };
    }
    case "assassin": {
      // Merlin turns down teams with evil on them and leaves evil off their own: score each good-looking
      // seat on that, and name the best fit.
      const score = seats(g).map(() => 0);
      for (const p of g.proposals) {
        const bad = p.team.some(i => evil.includes(i));
        p.votes.forEach((yes, i) => { score[i] += bad ? (yes ? -1 : 1) : (yes ? 0.2 : -0.3); });
        score[p.leader] += bad ? -1 : 0.5;
      }
      for (const r of g.results) if (!r.fails) for (const i of r.team) score[i] += 0.2;
      const pick = seats(g).filter(i => !evil.includes(i)).sort((a, b) => score[b] - score[a] || chance(g, me, a) - chance(g, me, b));
      return { t: "name", of: pick[0] };
    }
  }
  return null;
}

