// Which kills are worth a home run. This only looks at what an action did, in its recording (rules.js
// play), once it's settled: the rules know nothing of it, and no earthworm flies or dies differently for it.
//
// COOL is the one table, the best first: a new reason is one more entry. An action gets one show, for the
// first that fits. Keep them special: a plain kill isn't one, nor is a slip or a plop beside the shore.
//   k       its name
//   who     the earthworms it's about, given the action's kills (kills); none: not that reason
//   flies   the show follows a flight into the water; without, it closes in on where the earthworm goes
//   color   behind the call
//   call    what the umpire shouts    lines: what's added; {name} played, {n} is how many
import { scope } from "../../i18n.js";

const { msg } = scope("minhocas");

export const FAR = 500;               // how far across from the hit to the water makes it more than a plop

export const COOL = [
  { k: "walkoff", who: s => s.far.includes(s.last) ? s.far : [], flies: true, color: "#e07a2c", call: msg("WALK-OFF HOME RUN!"),
    lines: [msg("{name} sends everybody home!"), msg("Out of the park, and that's the game!")] },
  { k: "win", who: s => s.last ? [s.last] : [], flies: false, color: "#2f7fc4", call: msg("THAT'S THE GAME!"),
    lines: [msg("{name} sends everybody home!"), msg("The last earthworm is out!")] },
  { k: "many", who: s => s.far.length > 1 ? s.far : [], flies: true, color: "#7a4fb0", call: msg("HOME RUNS!"),
    lines: [msg("{n} earthworms out of the park!"), msg("It's raining earthworms!")] },
  { k: "own", who: s => s.far.filter(f => f.own), flies: true, color: "#333a44", call: msg("HOME RUN!"),
    lines: [msg("{name}, that was one of yours!"), msg("Right distance, wrong earthworm!")] },
  { k: "yeet", who: s => s.far, flies: true, color: "#d6453d", call: msg("HOME RUN!"),
    lines: [msg("Out of the garden, over the fence, gone!"), msg("Hope it packed a snorkel!"), msg("The birds are asking for its autograph!")] },
];

// The earthworms a hit finished off in what an action (from game g) recorded, each {k: its place in the
// frames, team, own: one of the player's, from: the step it was hit, or knocked into the air, out: the step
// it was gone, at: where it was on each, across: how far it flew into the water, or 0}. far are those
// that went a long way, last the one whose end won the game, if one did. The rising sea's don't count.
export function kills(g, rec) {
  const { frames, events, walked } = rec, end = frames[frames.length - 1], all = [], alive = new Set();
  const rise = events.find(e => e.k === "rise"), foes = [];
  let k = -1;
  g.worms.forEach((team, t) => team.forEach((b, i) => {
    k++;
    if (b.hp <= 0 || !end) return;
    if (!end.worms[k][5]) { alive.add(t); return; }
    const out = frames.findIndex(f => f.worms[k][5]), place = f => frames[f].worms[k];
    const hits = events.filter(e => e.k === "hurt" && e.team === t && e.i === i && e.at >= walked && e.at <= out);
    const v = { k, team: t, own: t === g.turn, out, hit: hits.length > 0 && !(rise && rise.at <= out) };
    if (!v.own) foes.push(v);
    if (!v.hit) return;
    // The flight it ended on, if a hit sent it there.
    let up = out;
    while (up > walked && place(up - 1)[4]) up--;
    const sent = place(out)[1] >= g.water && hits.find(e => e.at >= up);
    v.from = sent ? sent.at : hits[0].at;
    v.at = frames.slice(v.from, out + 1).map(f => [f.worms[k][0], f.worms[k][1]]);
    v.across = sent ? Math.abs(v.at[v.at.length - 1][0] - v.at[0][0]) : 0;
    all.push(v);
  }));
  const won = foes.length && alive.size === 1 && alive.has(g.turn), last = won && foes.reduce((a, b) => b.out >= a.out ? b : a);
  return { all, far: all.filter(v => v.across >= FAR), last: last && last.hit ? last : null };
}

// The reason an action's kills were cool, with the earthworms to show as `list`; or null.
export function cool(g, rec) {
  const s = kills(g, rec);
  for (const c of COOL) { const list = c.who(s); if (list.length) return { ...c, list }; }
  return null;
}
