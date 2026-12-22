// Looking ahead in a game of hidden characters: the Hard and Strongest players, and the review. A seat
// can't see the other characters, so it deals them out one way they could be (a seating of evil drawn
// by how well it explains what the seat has seen, the characters shuffled within each side until they
// agree with what the seat knows), plays the game to the end with every seat on the Normal rules of
// thumb, and does that many times. Each choice it weighs is played out from the same deals, and the one
// that wins most often is its move; the review rates a move by the wins it gave up against the best.
import { ROLES, sideOf, allowed, knowledge, looksOf } from "./roles.js";
import { act, pending } from "./rules.js";
import { decide, worlds, evilOdds, clean, knownEvil, levelOf, merlinOdds, seats } from "./brain.js";
import { scope, many } from "../../i18n.js";

const { t: tx } = scope("avelar");

function random(seed) {
  let s = seed | 0;
  return () => {
    let t = (s = (s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (list, rand) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const copy = g => JSON.parse(JSON.stringify(g));

// The game as it might really be, for seat `me`: the other characters dealt again from `ws` (worlds()),
// the switch cards and the dice reshuffled, and the votes and cards still face down taken back.
export function determinize(g, me, rand, ws = worlds(g, me)) {
  // A seating weighed as merely unlikely (Merlin hedging what he saw) may admit no dealing that agrees
  // with what the seat knows; after a few failed shuffles it is dropped and another drawn.
  const mine = JSON.stringify(knowledge(g, me)), live = ws.slice();
  const others = side => g.roles.filter((k, i) => i !== me && ROLES[k].team === side);
  let out = null;
  for (let tries = 0, failed = 0; tries < 60 && live.length; tries++) {
    const total = live.reduce((s, o) => s + o.w, 0);
    let x = rand() * total, at = live.length - 1;
    for (let j = 0; j < live.length; j++) if ((x -= live[j].w) <= 0) { at = j; break; }
    const world = live[at], evil = shuffle(others("evil"), rand), good = shuffle(others("good"), rand);
    out = copy(g);
    out.roles = g.roles.map((k, i) => i === me ? k : world.evil >> i & 1 ? evil.pop() : good.pop());
    out.checks = g.checks.map(c => c.by === me ? c : { ...c, looks: looksOf(out, c.of) });
    if (JSON.stringify(knowledge(out, me)) === mine && g.checks.every(c => c.by !== me || looksOf(out, c.of) === c.looks)) break;
    if (++failed >= 4) { live.splice(at, 1); failed = 0; }
  }
  out.seed = Math.floor(rand() * 2147483646) + 1;
  if (out.switches) out.switches = shuffle(out.switches, rand);
  for (const key of ["votes", "cards"]) out[key] = me in g[key] ? { [me]: g[key][me] } : {};
  return out;
}

// Plays g to the end on the Normal rules of thumb: 1 if `me`'s side wins, 0 if not.
export function rollout(g, me) {
  for (let guard = 0; guard < 600 && !g.done; guard++) {
    const s = pending(g)[0], next = act(g, s, decide(g, s));
    if (!next) return 0.5;
    g = next;
  }
  return g.done ? (g.winner === sideOf(g, me) ? 1 : 0) : 0.5;
}

// The choices worth weighing for `me` now, the rules of thumb's own first.
export function options(g, me) {
  const base = decide(g, me), out = [base];
  switch (g.phase) {
    case "team": {
      // The teams with me on them most likely to be clean (good), or with as much evil on them as the
      // quest needs and most trusted by the table (evil).
      const evil = sideOf(g, me) === "evil", ws = evil ? worlds(g, me, 1, true) : worlds(g, me), size = g.sizes[g.quest];
      const allies = evil ? knownEvil(g, me) : [], need = g.need[g.quest];
      const teams = [];
      const pick = (from, team) => {
        if (team.length === size) return teams.push(team);
        for (let i = from; i < g.players.length; i++) pick(i + 1, [...team, i]);
      };
      pick(0, []);
      const fit = teams.filter(t => t.includes(me) && (!evil || t.filter(i => allies.includes(i)).length <= Math.max(need, 1)))
        .map(t => ({ t, p: clean(ws, t) })).sort((a, b) => b.p - a.p).slice(0, 5);
      out.push(...fit.map(f => ({ t: "team", team: f.t })));
      break;
    }
    case "vote": out.push({ t: "vote", yes: !base.yes }); break;
    case "quest": out.push(...allowed(g, me).map(c => ({ t: "card", fail: c === "fail" }))); break;
    case "lady": {
      const odds = evilOdds(g, worlds(g, me));
      out.push(...seats(g).filter(i => i !== me && !g.ladyPast.includes(i)).sort((a, b) => Math.abs(odds[a] - 0.5) - Math.abs(odds[b] - 0.5)).slice(0, 3).map(of => ({ t: "lady", of })));
      break;
    }
  }
  return unique(out);
}
export const keyOf = a => JSON.stringify(a.t === "team" ? { t: "team", team: [...new Set(a.team)].sort((x, y) => x - y) } : a.t === "vote" ? { t: a.t, yes: !!a.yes } : a.t === "card" ? { t: a.t, fail: !!a.fail } : { t: a.t, of: a.of });
const unique = list => list.filter((a, i) => list.findIndex(b => keyOf(b) === keyOf(a)) === i);

// Plays each option out from the same deals: rounds of them, or as many as fit in ms. Per option, the
// list of 0/1 results.
function compare(g, me, opts, { ms = 0, rounds = 0, seed = 1 }) {
  const rand = random(seed), ws = worlds(g, me), results = opts.map(() => []), t0 = Date.now();
  for (let r = 0; rounds ? r < rounds : r < 4 || Date.now() - t0 < ms; r++) {
    const deal = determinize(g, me, rand, ws), s = Math.floor(rand() * 2147483646) + 1;
    opts.forEach((a, j) => {
      const next = act(deal, me, a);
      if (!next) { results[j].push(0); return; }
      next.seed = s;
      results[j].push(next.done ? (next.winner === sideOf(next, me) ? 1 : 0) : rollout(next, me));
    });
  }
  return results;
}
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;

// The move a computer at `level` makes: Easy and Normal on the rules of thumb, Hard and Strongest after
// playing their options out. The Assassin goes by merlinOdds either way: every deal of the characters
// is as likely as any other to put Merlin in a given good seat, so playing out can't tell them apart.
export function choose(g, me, level = "normal") {
  const L = levelOf(level);
  if (!L.search || g.done || g.phase === "assassin") return decide(g, me, level);
  const opts = options(g, me);
  if (opts.length < 2) return opts[0];
  const means = compare(g, me, opts, { ms: L.search, seed: g.seed ^ (me + 1) * 7919 ^ g.proposals.length * 104729 }).map(mean);
  let best = 0;
  means.forEach((m, j) => { if (m > means[best]) best = j; });
  return opts[best];
}

// The review's rating of step k of a finished game (history as review.js keeps it), as reviewMove
// returns it: the played move's winning chances against the best of the options, from the mover's seat
// and what it knew then. The gap is counted only past what the play-outs' own noise could explain.
export function rate(history, k, o = {}) {
  const step = history.steps[k], g = k ? history.steps[k - 1].state : history.start;
  if (!step || !step.action || !g || g.done || !pending(g).includes(step.seat)) return null;
  const me = step.seat, n = g.players.length;
  const opts = g.phase === "assassin" ? seats(g).filter(i => !knownEvil(g, me).includes(i)).map(of => ({ t: "name", of })) : options(g, me);
  let played = opts.findIndex(a => keyOf(a) === keyOf(step.action));
  if (played < 0) { opts.push(step.action); played = opts.length - 1; }
  let means, noise = () => 0;
  if (g.phase === "assassin") {
    // How likely each seat is to be Merlin by its votes and teams, as the Assassin could judge them.
    const s = merlinOdds(g, me), top = Math.max(...opts.map(a => s[a.of])), w = opts.map(a => Math.exp(s[a.of] - top)), t = w.reduce((a, b) => a + b, 0);
    means = w.map(x => x / t);
  } else {
    const rounds = o.rounds || (n <= 6 ? 32 : n <= 8 ? 24 : 16);
    const res = compare(g, me, opts, { rounds, seed: (g.seed ^ (k + 1) * 2654435761) | 0 });
    means = res.map(mean);
    noise = j => { const d = res[j].map((v, r) => v - res[played][r]), m = mean(d); return Math.sqrt(d.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, d.length - 1) / d.length); };
  }
  let best = played;
  means.forEach((m, j) => { if (m > means[best]) best = j; });
  const loss = Math.max(0, means[best] - means[played] - noise(best));
  if (!loss) best = played;
  return { k, seat: me, played: codeOf(opts[played]), best: codeOf(opts[best]), legal: opts.length, value: 2 * means[best] - 1, playedValue: 2 * means[played] - 1, loss, depth: 0,
    playedName: describe(g, opts[played]), bestName: describe(g, opts[best]) };
}

// A move as one number, so a review (and a link to it) can name it again in the reader's language: its
// kind's place here in the thousands of 1024, from one up, and below that the team as bits or the choice.
const KINDS = [
  { t: "team", code: a => a.team.reduce((m, i) => m | 1 << i, 0), read: c => ({ team: Array.from({ length: 10 }, (_, i) => i).filter(i => c >> i & 1) }) },
  { t: "vote", code: a => +!!a.yes, read: c => ({ yes: !!c }) },
  { t: "card", code: a => +!!a.fail, read: c => ({ fail: !!c }) },
  { t: "lady", code: a => a.of, read: of => ({ of }) },
  { t: "name", code: a => a.of, read: of => ({ of }) },
];
export const codeOf = a => { const k = KINDS.findIndex(x => x.t === a.t); return (k + 1) * 1024 + KINDS[k].code(a); };
export const actionOf = m => { const k = KINDS[Math.floor(m / 1024) - 1]; return { t: k.t, ...k.read(m % 1024) }; };

// A move in words, for the review.
export function describe(g, a) {
  const name = i => g.players[i] ? g.players[i].name : "?";
  switch (a.t) {
    case "team": return tx("a team of {names}", { names: many([...a.team].sort((x, y) => x - y).map(name), ", ", tx(" and ")) });
    case "vote": return a.yes ? tx("Approve") : tx("Reject");
    case "card": return a.fail ? tx("Fail") : tx("Success");
    case "lady": return tx("the Lady on {name}", { name: name(a.of) });
    case "name": return tx("{name} as Merlin", { name: name(a.of) });
  }
  return a.t;
}
