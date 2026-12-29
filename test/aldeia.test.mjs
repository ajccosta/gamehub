import test from "node:test";
import assert from "node:assert/strict";
import { newGame, act, tick, removePlayer, redact, hush, wolvesFor, winners, turnOf, nightTargets, powerOf, NOBODY } from "../src/games/aldeia/rules.js";
import { ROLES, NIGHT, roleAt, roleOf } from "../src/games/aldeia/roles.js";
import { FIGURES } from "../src/games/aldeia/art.js";
import { CHOICES } from "../src/games/aldeia/choices.js";
import { hushed, newsFor } from "../src/seen.js";

const people = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i, color: "#000" }));
const start = (cards, settings = {}) => {
  const g = newGame(people(cards.length), settings, 0, 7);
  return { ...g, cards: [...cards], dealt: [...cards] };
};
// Lets the time of the phase run out.
const next = g => tick(g, g.until) || assert.fail("the clock should move on from " + g.phase);
const until = (g, ok) => { for (let i = 0; i < 60 && !g.done; i++) { if (ok(g)) return g; g = next(g); } return g; };
const role = (g, name) => until(g, x => x.phase === "night" && x.step && NIGHT[x.step - 1] === name);
const phase = (g, name) => until(g, x => x.phase === name);
const must = (g, seat, a) => act(g, seat, a, g.until === null ? 0 : g.until - g.len) || assert.fail(`refused: ${seat} ${JSON.stringify(a)}`);
const pick = (g, name, seat, to) => must(role(g, name), seat, { t: "pick", to });
const voteOut = (g, to) => {
  g = phase(g, "vote");
  for (const i of g.players.keys()) if (g.phase === "vote" && !g.players[i].out && i !== g.blinded) g = must(g, i, { t: "vote", to: i === to ? NOBODY : to });
  return g;
};
const alive = g => g.players.flatMap((p, i) => p.out ? [] : [i]);

test("the deck: the fixed cards, the wolves asked for, and numbers for the rest", () => {
  for (let n = 5; n <= 13; n++) for (const wolves of [0, 1, 2, 3]) for (const lunatic of [0, 1]) for (let seed = 0; seed < 5; seed++) {
    const g = newGame(people(n), { wolves, lunatic }, 0, seed), c = g.cards;
    assert.equal(c.length, n);
    assert.equal(c.filter(x => x === "A").length, wolvesFor(n, wolves));
    for (const x of ["J", "Q", "K"]) assert.equal(c.filter(y => y === x).length, 1);
    assert.equal(c.includes("X"), !!lunatic);
    const rest = c.filter(x => x !== "A");
    assert.equal(new Set(rest).size, rest.length, "no card twice but the Ace");
    assert.ok(c.every(roleOf));
  }
  assert.deepEqual([5, 7, 8, 13].map(n => wolvesFor(n, 0)), [1, 1, 2, 2]);
  assert.deepEqual([5, 6, 8].map(n => wolvesFor(n, 3)), [1, 2, 3]);
});

test("every role has a picture and the night runs in the written order", () => {
  for (const k of Object.keys(ROLES)) assert.ok(FIGURES[k], k);
  assert.deepEqual(NIGHT, ["companion", "blinder", "wolf", "healer", "digger"]);
});

test("the night takes the same time whoever is dead, blind, missing or done", () => {
  const times = g => { const out = []; g = until(g, x => x.phase === "night"); while (g.phase === "night") { out.push([g.step, g.until]); g = next(g); } return out; };
  const plain = start(["A", "J", "Q", "K", "2", "4"]), full = start(["A", "5", "Q", "3", "9", "J"]);
  assert.deepEqual(times(plain), times(full));
  let acted = pick(full, "companion", 1, 4);
  const at = acted.until;
  acted = next(acted);
  assert.equal(acted.until - at, 15000, "choosing early doesn't end the step");
});

test("the wolves kill, the healer may save, once", () => {
  let g = start(["A", "J", "Q", "K", "2", "4"]);
  g = pick(g, "wolf", 0, 4);
  assert.equal(act(g, 0, { t: "pick", to: 0 }, 1), null, "not themself");
  assert.equal(act(g, 1, { t: "pick", to: 0 }, 1), null, "not somebody else's turn");
  g = role(g, "healer");
  assert.deepEqual(nightTargets(g, 2), [4]);
  g = phase(must(g, 2, { t: "pick", to: 4 }), "talk");
  assert.equal(alive(g).length, 6);
  g = pick(phase(g, "dusk"), "wolf", 0, 4);
  g = role(g, "healer");
  assert.deepEqual(nightTargets(g, 2), [], "the spell is gone");
  g = phase(g, "talk");
  assert.ok(g.players[4].out);
  assert.equal(g.shown[4], "2");
});

test("two wolves who disagree: the most picked, or one of the two", () => {
  let g = start(["A", "A", "J", "Q", "K", "2", "4", "6"]);
  g = pick(g, "wolf", 0, 5);
  g = must(g, 1, { t: "pick", to: 6 });
  g = role(g, "healer");
  assert.ok([5, 6].includes(g.night.victim));
});

test("blind: no power that night, no vote the next day, and not twice in a row", () => {
  let g = start(["A", "3", "Q", "J", "K", "2", "4"]);
  g = pick(g, "blinder", 1, 0);
  g = role(g, "wolf");
  assert.equal(act(g, 0, { t: "pick", to: 5 }, 1), null);
  g = phase(g, "vote");
  assert.equal(g.blinded, 0);
  assert.equal(act(g, 0, { t: "vote", to: 1 }, 1), null);
  g = role(phase(g, "dusk"), "blinder");
  assert.equal(g.blinded, null);
  assert.ok(!nightTargets(g, 1).includes(0));
});

test("the gravedigger sees the card and may bury it", () => {
  for (const bury of [true, false]) {
    let g = pick(start(["A", "9", "Q", "J", "K", "2", "4"]), "wolf", 0, 5);
    g = role(g, "digger");
    assert.equal(redact(g, [1]).cards[5], "2");
    assert.equal(redact(g, [2]).cards[5], null);
    if (bury) g = must(g, 1, { t: "pick", to: 5 });
    g = phase(g, "talk");
    assert.equal(redact(g, [6]).cards[5], bury ? null : "2");
    assert.equal(redact(g, [5]).cards[5], "2", "their own card");
  }
  let g = pick(start(["A", "9", "Q", "J", "K", "2", "4"]), "wolf", 0, 5);
  g = role(must(role(g, "healer"), 2, { t: "pick", to: 5 }), "digger");
  assert.deepEqual(nightTargets(g, 1), [], "nobody to bury when the healer saved them");
  assert.equal(redact(g, [1]).cards[5], null);
});

test("the companion inherits the card the next night, wolf or not", () => {
  let g = pick(start(["A", "5", "Q", "J", "K", "2", "4"]), "companion", 1, 0);
  g = voteOut(g, 0);
  assert.equal(g.phase, "doomed");
  g = phase(g, "dusk");
  assert.ok(!g.done, "the pending wolf counts");
  assert.equal(redact(g, [1]).cards[1], "5", "not told before the night");
  g = role(g, "companion");
  assert.equal(g.cards[1], "A");
  g = role(g, "wolf");
  assert.ok(nightTargets(g, 1).length);
  g = phase(g, "talk");
  g = phase(voteOut(g, 1), "dusk");
  assert.equal(g.winner, "village");
  assert.deepEqual(winners(g), [2, 3, 4, 5, 6]);
});

test("the vote: most votes, ties and nobody spare everyone, the blind and the dead stay out", () => {
  let g = phase(start(["A", "J", "Q", "K", "2", "4"]), "vote");
  assert.equal(act(g, 0, { t: "vote", to: 0 }, 1), null);
  g = must(g, 0, { t: "vote", to: 4 });
  g = must(g, 0, { t: "vote", to: 5 });
  g = must(g, 1, { t: "vote", to: 4 });
  const tie = next(g);
  assert.equal(tie.phase, "dusk");
  assert.equal(alive(tie).length, 6);
  g = must(g, 2, { t: "vote", to: 4 });
  g = next(g);
  assert.deepEqual([g.phase, g.doomed, g.tally], ["doomed", 4, { 0: 5, 1: 4, 2: 4 }]);
  g = next(g);
  assert.ok(g.players[4].out);
});

test("the reaper saves once, and shows the card", () => {
  let g = voteOut(start(["A", "J", "Q", "K", "2", "4"]), 4);
  assert.equal(powerOf(g, 2), null);
  g = must(g, 1, { t: "power" });
  assert.equal(g.shown[1], "J");
  g = next(g);
  assert.ok(!g.players[4].out);
  g = voteOut(phase(g, "night"), 4);
  assert.equal(act(g, 1, { t: "power" }, 1), null);
});

test("the carabineer's last shot interrupts, and the phase goes on with the time it had", () => {
  let g = start(["A", "J", "Q", "K", "X", "4", "6"], { lunatic: 1 });
  g = phase(g, "talk");
  const left = g.until - 1000;
  g = act(g, 4, { t: "power", to: 3 }, 1000);
  assert.deepEqual([g.phase, turnOf(g), g.shown[4], g.shown[3]], ["shot", 3, "X", "K"]);
  assert.equal(act(g, 5, { t: "shoot", to: 0 }, 1500), null);
  const shot = act(g, 3, { t: "shoot", to: 5 }, 2000);
  assert.deepEqual([shot.phase, shot.until - 2000], ["talk", left]);
  assert.ok(shot.players[5].out);
  assert.equal(act(g, 3, { t: "shoot", to: 0 }, 2000).winner, "village");
  assert.equal(next(g).phase, "talk", "an absent shooter doesn't stall it");
  assert.equal(act(shot, 4, { t: "power", to: 0 }, 3000), null, "once");
});

test("the lunatic can end themself, and a death during the vote starts it again", () => {
  let g = phase(start(["A", "J", "Q", "K", "X", "4", "6"], { lunatic: 1 }), "vote");
  g = must(g, 0, { t: "vote", to: 5 });
  g = must(g, 4, { t: "power", to: 4 });
  assert.ok(g.players[4].out);
  assert.deepEqual([g.phase, g.voted], ["vote", {}]);
});

test("a dead key rattler rattles, but not all the time", () => {
  let g = start(["A", "J", "Q", "K", "7", "4", "6"]);
  assert.equal(act(g, 4, { t: "power" }, 1), null, "alive");
  g = phase(voteOut(g, 4), "dusk");
  const now = g.until - 1;
  g = act(g, 4, { t: "power" }, now);
  assert.equal(g.rattle.n, 1);
  assert.equal(act(g, 4, { t: "power" }, now + 1000), null);
  g = act(g, 4, { t: "power" }, now + CHOICES.rattleEvery * 1000);
  assert.equal(g.rattle.n, 2);
  assert.deepEqual(redact(g, [0]).used, {}, "nobody is told who");
});

test("the wolves win when they are as many as the rest", () => {
  let g = start(["A", "J", "Q", "K", "2"]);
  g = phase(pick(g, "wolf", 0, 4), "talk");
  g = phase(voteOut(g, 1), "dusk");
  g = phase(pick(g, "wolf", 0, 2), "talk");
  assert.equal(g.winner, "wolves");
  assert.deepEqual(winners(g), [0]);
  assert.equal(redact(g, []).cards.includes(null), false, "all is told at the end");
});

test("leaving: a death without a last shot; an empty chair never stalls the game", () => {
  let g = phase(start(["A", "J", "Q", "K", "2", "4", "6"]), "talk");
  g = removePlayer(g, 3, 5);
  assert.deepEqual([g.phase, g.players[3].out, g.shown[3]], ["talk", true, "K"]);
  assert.equal(removePlayer(g, 3, 6), g);
  g = removePlayer(g, 0, 6);
  assert.equal(g.winner, "village");
  let idle = start(["A", "J", "Q", "K", "2", "4", "6"]);
  for (let i = 0; i < 200; i++) idle = next(idle);
  assert.ok(idle.round > 10);
});

test("ready: everyone for the deal, more than half for the vote; a clock set ahead is brought back", () => {
  let g = start(["A", "J", "Q", "K", "2"], { talk: 0 });
  for (let i = 0; i < 5; i++) { assert.equal(g.phase, "deal"); g = act(g, i, { t: "ready", on: true }, 10); }
  assert.equal(g.phase, "night");
  g = phase(g, "talk");
  assert.equal(g.until, null);
  assert.equal(tick(g, 1e12), null);
  for (let i = 0; i < 3; i++) g = act(g, i, { t: "ready", on: true }, 10);
  assert.equal(g.phase, "vote");
  assert.equal(tick({ ...g, until: 1e12 }, 50).until, 50 + g.len);
});

// Plays whole games at random and checks what each device is sent after every change.
test("no device is ever sent a secret, and a change only shows where it may", () => {
  let nights = 0, ended = 0;
  for (let seed = 1; seed <= 60; seed++) {
    let x = seed * 7919;
    const rnd = n => { x = Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return (x >>> 8) % n; };
    const n = 5 + rnd(9);
    let now = 0, g = newGame(people(n), { lunatic: seed % 2, wolves: seed % 4, spells: seed % 3 }, 0, seed);
    for (let k = 0; k < 4000 && !g.done; k++) {
      const seat = rnd(n), before = g;
      const targets = nightTargets(g, seat), some = rnd(n);
      const a = [{ t: "pick", to: targets.length ? targets[rnd(targets.length)] : some }, { t: "vote", to: some }, { t: "ready", on: true },
        { t: "shoot", to: some }, rnd(12) ? { t: "vote", to: some } : { t: "power", to: some }][rnd(5)];
      g = act(g, seat, a, now) || g;
      if (rnd(6) === 0) { now += 5000; g = tick(g, now) || g; }
      if (g === before || g.done) continue;
      const watching = redact(g, []);
      for (let i = -1; i < n; i++) {
        const mine = i < 0 ? [] : [i], share = redact(g, mine), text = JSON.stringify(share);
        assert.ok(!("seed" in share));
        assert.deepEqual(redact(share, mine), share, "a share of a share is the same");
        assert.deepEqual([share.dealt, share.diary, share.heir, share.night.saved, share.night.buried], [null, [], null, false, false]);
        const wolf = i >= 0 && !g.players[i].out && g.cards[i] === "A";
        share.cards.forEach((c, j) => {
          const may = j === i || g.shown[j] || wolf && g.cards[j] === "A" || g.peeked && g.peeked.seat === i && g.peeked.saw.includes(j);
          assert.equal(c, may ? g.cards[j] : null, `seat ${i} and the card of ${j}`);
        });
        if (share.night.victim !== null) assert.ok(["healer", "digger"].includes(roleAt(g, i)));
        if (share.night.blind !== null) assert.equal(share.night.blind, i);
        for (const o of [share.votes, share.used]) assert.ok(Object.keys(o).every(s => Number(s) === i));
        for (const s of Object.keys(share.night.picks)) assert.ok(Number(s) === i || wolf && g.cards[s] === "A");
        if (i >= 0 && !g.players[i].out && !["A", "Q", "9", "5"].includes(g.cards[i]) && isPlain(share, i)) {
          const { cards, votes, used, night, ...rest } = share, { cards: c2, votes: v2, used: u2, night: n2, ...rest2 } = watching;
          assert.deepEqual(rest, rest2, "a villager is told no more than somebody watching");
        }
        // A night choice of somebody else's isn't even a message.
        if (a.t === "pick" && before.step === g.step && before.phase === g.phase && before.until === g.until && i !== seat && !(wolf && g.cards[seat] === "A"))
          assert.equal(newsFor({ redact }, JSON.stringify(redact(before, mine)), share).send, false, text);
      }
      nights = Math.max(nights, g.round);
    }
    if (g.done) ended++;
  }
  assert.ok(ended > 30 && nights > 2, `${ended} games ended, ${nights} nights`);
});
const isPlain = (share, i) => !share.pact && !share.peeked && !share.inherited && roleOf(share.cards[i]) !== "companion";

test("nobody chats at night, nor the dead by day", () => {
  let g = start(["A", "J", "Q", "K", "2", "4"]);
  const game = { hush };
  assert.equal(hushed(game, g, 0), null);
  assert.ok(hushed(game, g, -1));
  g = role(g, "wolf");
  assert.ok(hushed(game, g, 1));
  g = phase(must(g, 0, { t: "pick", to: 4 }), "talk");
  assert.equal(hushed(game, g, 1), null);
  assert.ok(hushed(game, g, 4));
  assert.equal(hushed({}, g, 4), null, "other games don't hush");
});

test("the healer attacked may save themself", () => {
  let g = pick(start(["A", "J", "Q", "K", "2", "4"]), "wolf", 0, 2);
  g = pick(g, "healer", 2, 2);
  assert.deepEqual(alive(phase(g, "talk")), [0, 1, 2, 3, 4, 5]);
});

test("nobody with the most votes, or level with a player, spares everyone", () => {
  // Votes by seat: a seat to execute, or NOBODY.
  const day = votes => {
    let g = phase(start(["A", "J", "Q", "K", "2", "4"]), "vote");
    votes.forEach((to, i) => { if (g.phase === "vote") g = must(g, i, { t: "vote", to }); });
    return g.phase === "vote" ? next(g) : g;
  };
  const N = NOBODY;
  for (const votes of [[4, 4, N, N, N, N], [4, 4, 4, N, N, N]]) {
    const g = day(votes);
    assert.equal(g.phase, "dusk");
    assert.deepEqual(alive(g), [0, 1, 2, 3, 4, 5]);
  }
  assert.equal(day([4, 4, 4, 4, N, N]).phase, "doomed", "most votes for a player");
});

test("a blinded healer isn't told who was attacked and can't save them", () => {
  const night = blind => {
    let g = start(["A", "3", "Q", "J", "K", "2", "4"]);
    if (blind) g = pick(g, "blinder", 1, 2);
    return role(pick(g, "wolf", 0, 5), "healer");
  };
  const g = night(true);
  assert.deepEqual(nightTargets(g, 2), []);
  assert.equal(redact(g, [2]).night.victim, null);
  assert.equal(act(g, 2, { t: "pick", to: 5 }, g.until - g.len), null);
  assert.deepEqual(alive(phase(g, "talk")), [0, 1, 2, 3, 4, 6]);
  assert.equal(redact(night(false), [2]).night.victim, 5, "one who sees is told");
});
