import { test } from "node:test";
import assert from "node:assert/strict";
import { ROLES, deal, knowledge, sideOf } from "../src/games/avelar/roles.js";
import { newGame, act, pending, turnOf, removePlayer, winners, SETTINGS } from "../src/games/avelar/rules.js";

const players = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const count = (list, side) => list.filter(k => ROLES[k].team === side).length;
// A game with the characters in the order given, the first seat leading.
function rigged(roles, settings = {}) {
  const g = newGame(players(roles.length), settings, 1);
  return { ...g, roles, leader: 0, lady: settings.lady ? roles.length - 1 : null, ladyPast: settings.lady ? [roles.length - 1] : [] };
}
const voteAll = (g, yes) => g.players.reduce((h, _, i) => act(h, i, { t: "vote", yes: typeof yes === "function" ? yes(i) : yes }), g);
const quest = (g, fails = []) => g.team.reduce((h, i) => act(h, i, { t: "card", fail: fails.includes(i) }), g);

test("the deal has the right sides and the chosen characters", () => {
  for (let n = 5; n <= 10; n++) {
    const d = deal(n, { percival: 1, morgana: 1, mordred: 1, oberon: 1 });
    assert.equal(d.length, n);
    assert.equal(count(d, "evil"), { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 }[n]);
    assert.ok(d.includes("merlin") && d.includes("assassin") && d.includes("percival") && d.includes("morgana"));
  }
  assert.deepEqual(deal(5, { lancelot: 1 }).sort(), ["assassin", "lancelot", "lancelotEvil", "merlin", "servant"]);
  // No room for the evil Lancelot (Assassin and Morgana take both seats): neither comes.
  assert.ok(!deal(5, { lancelot: 1, morgana: 1 }).some(k => ROLES[k].lancelot));
  assert.ok(SETTINGS.some(s => s.key === "lancelot") && !SETTINGS.some(s => s.key === "lancelotEvil"));
});

test("who knows whom", () => {
  const g = rigged(["merlin", "percival", "servant", "assassin", "morgana", "mordred", "oberon"]);
  assert.deepEqual(knowledge(g, 0), [null, null, null, "evil", "evil", null, "evil"]);
  assert.deepEqual(knowledge(g, 1), ["Merlin or Morgana", null, null, null, "Merlin or Morgana", null, null]);
  assert.deepEqual(knowledge(g, 3), [null, null, null, null, "evil", "evil", null]);
  assert.deepEqual(knowledge(g, 6), [null, null, null, null, null, null, null]);
});

test("a round: team, vote, quest", () => {
  let g = rigged(["merlin", "servant", "servant", "assassin", "minion"]);
  assert.equal(turnOf(g), 0);
  assert.equal(act(g, 0, { t: "team", team: [0, 1, 2] }), null, "quest 1 takes two");
  assert.equal(act(g, 1, { t: "team", team: [0, 1] }), null, "only the leader picks");
  g = act(g, 0, { t: "team", team: [1, 0] });
  assert.deepEqual(g.team, [0, 1]);
  assert.equal(turnOf(g), -1);
  g = voteAll(g, i => i < 2);
  assert.equal(g.phase, "team");
  assert.equal(g.rejects, 1);
  assert.equal(g.leader, 1);
  g = voteAll(act(g, 1, { t: "team", team: [1, 3] }), true);
  assert.equal(g.phase, "quest");
  assert.equal(act(g, 1, { t: "card", fail: true }), null, "good can't fail");
  g = quest(g, [3]);
  assert.deepEqual(g.results.map(r => [r.ok, r.fails]), [[false, 1]]);
  assert.equal(g.quest, 1);
  assert.equal(g.rejects, 0);
});

test("five rejected teams in a row hand evil the game", () => {
  let g = rigged(["merlin", "servant", "servant", "assassin", "minion"]);
  for (let k = 0; k < 5; k++) g = voteAll(act(g, g.leader, { t: "team", team: [0, 1] }), false);
  assert.ok(g.done);
  assert.equal(g.winner, "evil");
});

test("three successes go to the Assassin, who wins by naming Merlin", () => {
  let g = rigged(["merlin", "servant", "servant", "assassin", "minion"]);
  for (let k = 0; k < 3; k++) g = quest(voteAll(act(g, g.leader, { t: "team", team: [0, 1, 2].slice(0, g.sizes[g.quest]) }), true));
  assert.equal(g.phase, "assassin");
  assert.equal(turnOf(g), 3);
  assert.equal(act(g, 3, { t: "name", of: 1 }).winner, "good");
  assert.equal(act(g, 3, { t: "name", of: 0 }).winner, "evil");
});

test("quest 4 needs two fails with seven or more", () => {
  let g = rigged(["merlin", "servant", "servant", "servant", "assassin", "minion", "minion"]);
  g = { ...g, quest: 3 };
  g = voteAll(act(g, 0, { t: "team", team: [0, 1, 4, 5] }), true);
  assert.equal(quest(g, [4]).results[0].ok, true);
  assert.equal(quest(g, [4, 5]).results[0].ok, false);
});

test("the Lady looks, then passes to whoever she looked at", () => {
  let g = rigged(["merlin", "servant", "servant", "trickster", "minion"], { lady: 1, trickster: 1 });
  for (let k = 0; k < 2; k++) g = quest(voteAll(act(g, g.leader, { t: "team", team: [1, 2].concat(k ? [0] : []) }), true));
  assert.equal(g.phase, "lady");
  assert.deepEqual(pending(g), [4]);
  assert.equal(act(g, 4, { t: "lady", of: 4 }), null);
  g = act(g, 4, { t: "lady", of: 3 });
  assert.equal(g.lady, 3);
  assert.deepEqual(knowledge(g, 4)[3], "looks good", "the Trickster looks good");
  assert.equal(act({ ...g, phase: "lady" }, 3, { t: "lady", of: 4 }), null, "she can't go back");
});

test("characters' quest cards: Lunatic, Brute and swapping Lancelots", () => {
  let g = rigged(["merlin", "lancelot", "servant", "lancelotEvil", "lunatic", "brute", "servant"]);
  g = voteAll(act(g, 0, { t: "team", team: [4, 5] }), true);
  assert.equal(act(g, 4, { t: "card", fail: false }), null, "the Lunatic must fail");
  g = { ...g, quest: 3, phase: "quest", team: [3, 5] };
  assert.equal(act(g, 5, { t: "card", fail: true }), null, "the Brute can't fail quest 4");
  assert.equal(act(g, 3, { t: "card", fail: false }), null, "evil Lancelot must fail");
  const swapped = { ...g, swapped: true, team: [1, 3] };
  assert.equal(sideOf(swapped, 1), "evil");
  assert.ok(act(swapped, 3, { t: "card", fail: false }));
  assert.equal(act(swapped, 1, { t: "card", fail: false }), null);
});

test("a player who leaves is played for", () => {
  let g = rigged(["merlin", "servant", "servant", "assassin", "minion"]);
  g = removePlayer(g, 0);
  assert.equal(g.phase, "vote", "the leader's team was picked for them");
  g = [1, 2, 3, 4].reduce((h, i) => act(h, i, { t: "vote", yes: true }), g);
  assert.notEqual(g.phase, "vote");
});

// The leader's team goes, and these of its members play Fail.
const send = (g, team, fails = []) => quest(voteAll(act(g, g.leader, { t: "team", team }), true), fails);

test("as many against as for turns a team down", () => {
  let g = rigged(["merlin", "servant", "servant", "servant", "assassin", "minion"]);
  g = act(g, 0, { t: "team", team: [0, 1] });
  assert.equal(voteAll(g, i => i < 4).phase, "quest");
  g = voteAll(g, i => i < 3);
  assert.equal(g.phase, "team");
  assert.equal(g.rejects, 1);
});

test("the Lancelots change sides from the third quest on, and win with the side they end on", () => {
  let g = rigged(["merlin", "lancelot", "servant", "lancelotEvil", "assassin"], { lancelot: 1 });
  g.switches = ["switch", "stay", "stay", "stay", "stay"];
  g = send(g, [0, 2]);
  assert.ok(!g.swapped);
  assert.equal(sideOf(g, 1), "good");
  g = send(g, [0, 1, 2]);
  assert.ok(g.swapped);
  assert.deepEqual([sideOf(g, 1), sideOf(g, 3)], ["evil", "good"]);
  assert.deepEqual(winners({ ...g, done: true, winner: "good" }), [0, 2, 3]);
  assert.deepEqual(winners({ ...g, done: true, winner: "evil" }), [1, 4]);
});

test("the Lady doesn't look after the first quest, nor once the quests are decided", () => {
  let g = rigged(["merlin", "servant", "servant", "assassin", "minion"], { lady: 1 });
  g = send(g, [0, 1]);
  assert.equal(g.phase, "team", "not after the first");
  const second = send(g, [0, 1, 2]);
  assert.equal(second.phase, "lady");
  g = send(act(second, 4, { t: "lady", of: 0 }), [0, 1]);
  assert.equal(g.phase, "assassin", "three successes: no more looking");
});

test("leaving: the Assassin's guess and the Lady's look are made for them", () => {
  let g = rigged(["merlin", "servant", "servant", "assassin", "minion"], { lady: 1 });
  g = send(send(g, [0, 1]), [0, 1, 2]);
  const looked = removePlayer(g, 4);
  assert.notEqual(looked.phase, "lady");
  assert.equal(looked.quest, 2);
  assert.notEqual(looked.lady, 4, "she passes on");
  g = send(act(g, 4, { t: "lady", of: 0 }), [0, 1]);
  assert.equal(g.phase, "assassin");
  assert.ok(removePlayer(g, 3).done);
});
