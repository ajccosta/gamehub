// Counts how Avelar's computer players behave in their own games and writes the counts to
// src/games/avelar/model.js, which the players then read to judge each other. Their play depends on
// the model, so run it a few times until the numbers settle:
//   node tools/avelar-fit.mjs [games=3000]
import { writeFileSync } from "node:fs";
import { newGame, act, pending } from "../src/games/avelar/rules.js";
import { decide } from "../src/games/avelar/brain.js";
import { ROLES } from "../src/games/avelar/roles.js";
import { FIT } from "../src/games/avelar/model.js";

const GAMES = +process.argv[2] || 3000;
const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "" }));
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);

// Counts, each cell [hits, out of] or a row of hits.
const sides = ["good", "evil", "merlin"];
const vote = Object.fromEntries(sides.map(s => [s, [[[0, 0], [0, 0]], [[0, 0], [0, 0]]]]));
const lead = Object.fromEntries(sides.map(s => [s, [0, 0, 0, 0]]));
const fail = [0, 1].map(() => [0, 1, 2, 3].map(k => Array(k + 1).fill(0)));
const won = { good: 0, evil: 0 };

for (let game = 0; game < GAMES; game++) {
  const n = 5 + Math.floor(rand() * 6);
  const settings = { percival: rand() < .7 ? 1 : 0, morgana: rand() < .6 ? 1 : 0, mordred: rand() < .3 ? 1 : 0, oberon: rand() < .2 ? 1 : 0, lady: rand() < .5 ? 1 : 0 };
  let g = newGame(players(n), settings, Math.floor(rand() * 1e9));
  while (!g.done) { const s = pending(g)[0]; g = act(g, s, decide(g, s)); }
  won[g.winner]++;
  const side = i => ROLES[g.roles[i]].target ? "merlin" : ROLES[g.roles[i]].team;
  const evil = g.roles.map((k, i) => ROLES[k].team === "evil" ? i : -1).filter(i => i >= 0);
  g.proposals.forEach((p, k) => {
    const bad = p.team.filter(i => evil.includes(i)).length, d = bad ? 1 : 0;
    lead[side(p.leader)][Math.min(bad, 3)]++;
    if (g.proposals.slice(0, k).filter(q => q.quest === p.quest && !q.ok).length >= 4) return;
    p.votes.forEach((yes, i) => { const c = vote[side(i)][d][p.team.includes(i) ? 1 : 0]; c[0] += yes ? 1 : 0; c[1]++; });
  });
  for (const r of g.results) {
    const k = Math.min(r.team.filter(i => evil.includes(i)).length, 3);
    fail[r.quest ? 1 : 0][k][Math.min(r.fails, k)]++;
  }
}

// Smoothed shares, rounded; "good" counts every good player but Merlin, as the Assassin compares them.
const r3 = x => Math.round(x * 1000) / 1000;
const share = (row, i) => r3((row[i] + 1) / (row.reduce((a, b) => a + b, 0) + row.length));
const fit = {
  vote: Object.fromEntries(sides.map(s => [s, vote[s].map(d => d.map(([y, t]) => r3((y + 1) / (t + 2))))])),
  lead: Object.fromEntries(sides.map(s => [s, lead[s].map((_, i) => share(lead[s], i))])),
  fail: fail.map(q => q.map(row => row.map((_, i) => share(row, i)))),
};
const moved = Math.max(...["good", "evil", "merlin"].flatMap(s => fit.vote[s].flat().map((v, i) => Math.abs(v - FIT.vote[s].flat()[i]))));
const row = a => JSON.stringify(a).replace(/,/g, ", ");
writeFileSync(new URL("../src/games/avelar/model.js", import.meta.url), `// How often each side does what, counted from the computer players' own games by tools/avelar-fit.mjs
// (which rewrites this file). The brain reads it to weigh the ways evil could be seated, and the
// Assassin to tell Merlin from the other good players.
//   vote[side][dirty][onTeam]  the chance of approving a team (dirty: evil on it), side good | evil | merlin
//   lead[side][k]              the chance a leader of that side puts forward a team with k evil (3: 3 or more)
//   fail[later][k][f]          the chance k evil on a quest (first quest: later 0) play f Fails
export const FIT = {
  vote: {
${sides.map(s => `    ${s}: ${row(fit.vote[s])},`).join("\n")}
  },
  lead: {
${sides.map(s => `    ${s}: ${row(fit.lead[s])},`).join("\n")}
  },
  fail: [
${fit.fail.map(q => `    ${row(q)},`).join("\n")}
  ],
};
`);
console.log(`${GAMES} games, good won ${(100 * won.good / GAMES).toFixed(1)}%; votes moved by up to ${moved.toFixed(3)}`);
