// Aldeia's rules: a village by day, wolves by night, and the hub as the narrator. Pure functions over
// plain JSON; `now` is the host's clock and the shuffle comes from a seed in the state. The host's device
// holds all of it; everybody else gets redact()'s share.
//
// The phases, each ending at `until` (null: when the players say so):
//   deal    everyone looks at their card
//   night   step 0 falls asleep, then NIGHT[step - 1] is called. A step always takes its full time: a
//           short one would say that its role is dead, blind, not in the deck, or done choosing.
//   talk    the news, and the village discusses it
//   vote    who to execute
//   doomed  the Reaper's chance, waited for whether or not there is a Reaper
//   dusk    what came of it
//   shot    a dying Carabineer aims (g.queue[0]); it interrupts any of the others (g.after)
import { ROLES, NIGHT, nightRole, roleAt, isWolf } from "./roles.js";
import { CHOICES } from "./choices.js";
import { t, msg, nameOf, alive, living, others, roll, most, count } from "./village.js";

const secs = s => t("{n} s", { n: s });
const mins = s => s ? t("{n} min", { n: s / 60 }) : t("No limit");
export const NOBODY = -1;   // a vote to execute nobody

export const SETTINGS = [
  { key: "wolves", label: "Wolves", hint: "Auto: one for up to 7 players, two from 8. Everyone can see how many there are.", def: 0,
    options: () => [[0, t("Auto")], [1, "1"], [2, "2"], [3, "3"]],
    summary: (v, n) => t("{n} {n|wolf|wolves}", { n: wolvesFor(n, v) }) },
  { key: "lunatic", label: "Lunatic", hint: "Adds the Joker: once, at any moment, its player can kill anybody.", def: 0,
    options: () => [[0, t("Out")], [1, t("In")]], summary: v => v ? t("with the Lunatic") : "" },
  { key: "spells", label: "Healer's spells", hint: "How many times in a game the Healer can save somebody.", def: 1,
    options: () => [[1, t("One")], [2, t("Two")], [0, t("One every night")]], summary: v => v === 1 ? "" : v ? t("two spells") : t("a spell every night") },
  { key: "step", label: "Night, each role", hint: "Every role is called for this long, even if nobody has it.", def: 15,
    options: () => [10, 15, 20, 30].map(s => [s, secs(s)]), summary: () => "" },
  { key: "talk", label: "Discussion", hint: "It also ends once more than half of the living are ready to vote.", def: 180,
    options: () => [60, 120, 180, 300, 0].map(s => [s, mins(s)]), summary: () => "" },
  { key: "vote", label: "Voting", def: 60, options: () => [30, 60, 120].map(s => [s, secs(s)]), summary: () => "" },
];

export function wolvesFor(n, wanted) {
  let w = wanted || CHOICES.autoWolves(n);
  while (w > 1 && !CHOICES.roomForWolves(n, w)) w--;
  return w;
}
const ALWAYS = ["J", "Q", "K"], REST = ["2", "3", "4", "5", "6", "7", "8", "9", "10"];
const clone = g => JSON.parse(JSON.stringify(g));
const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const shuffle = (g, a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(roll(g) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const freshNight = () => ({ picks: {}, blind: null, victim: null, saved: false, buried: false });

export function newGame(players, settings, now, seed = freshSeed()) {
  const n = players.length;
  const s = Object.fromEntries(SETTINGS.map(d => [d.key, settings[d.key] ?? d.def]));
  const g = {
    seed, settings: s, players: players.map(({ name, color }) => ({ name, color })),
    round: 0, phase: "deal", step: 0, len: 0, until: null, after: null,
    ready: {}, night: freshNight(), blinded: null, lastBlind: null, pact: null, heir: null, inherited: null, peeked: null,
    votes: {}, voted: {}, tally: {}, doomed: null, spared: false, queue: [], shown: {}, used: {}, rattle: null,
    log: [], news: 0, diary: [], done: false, winner: null, why: null,
  };
  const wolves = Array(wolvesFor(n, s.wolves)).fill("A"), joker = s.lunatic ? ["X"] : [];
  const fixed = [...wolves, ...ALWAYS, ...joker];
  g.cards = shuffle(g, [...fixed, ...shuffle(g, [...REST]).slice(0, n - fixed.length)]);
  g.dealt = [...g.cards];
  enter(g, "deal", CHOICES.deal, now);
  return g;
}

// Nobody is ever "on turn", except whoever has the last shot.
export const turnOf = g => !g.done && g.phase === "shot" ? g.queue[0] : -1;
// It's night, though a last shot may have interrupted it.
export const isNight = g => (g.phase === "shot" && g.after ? g.after.phase : g.phase) === "night";
export const canVote = (g, i) => alive(g, i) && i !== g.blinded;
export const readyNeeded = g => g.phase === "deal" ? living(g).length : Math.floor(living(g).length / 2) + 1;
export const readyCount = g => living(g).filter(i => g.ready[i]).length;
// The players of the role called now who can act: alive and not blinded tonight.
const awake = g => living(g).filter(i => roleAt(g, i) === nightRole(g) && i !== g.night.blind);
// Whom `seat` may pick now, in the night. Works on that player's share of the game.
export function nightTargets(g, seat) {
  const role = nightRole(g);
  return role && alive(g, seat) && roleAt(g, seat) === role && g.night.blind !== seat ? ROLES[role].night.targets(g, seat) : [];
}
// The power `seat` could use now, or null.
export function powerOf(g, seat) {
  const role = ROLES[roleAt(g, seat)], p = role && role.power;
  return !g.done && p && p.when(g, seat) ? p : null;
}

// --- moving on ---
const say = (g, m, seat = null) => g.log.push({ r: g.round, m, s: seat });

function enter(g, phase, seconds, now) {
  g.phase = phase;
  g.len = seconds ? Math.round(seconds * 1000) : null;
  g.until = g.len === null ? null : now + g.len;
}
function nightStep(g, step, now) {
  g.step = step;
  const def = step && ROLES[NIGHT[step - 1]].night;
  enter(g, "night", step ? g.settings.step * (def.pace ? def.pace(g) : 1) : CHOICES.asleep, now);
  if (def && def.starts) def.starts(g, awake(g));
}
function nightfall(g, now) {
  Object.assign(g, { round: g.round + 1, night: freshNight(), lastBlind: g.blinded, blinded: null, votes: {}, voted: {}, tally: {}, doomed: null, spared: false, ready: {}, news: g.log.length });
  nightStep(g, 0, now);
}
function dawn(g, now) {
  const { victim, saved, buried, blind } = g.night;
  g.step = 0;
  g.ready = {};
  enter(g, "talk", g.settings.talk, now);
  if (victim !== null && !saved && alive(g, victim)) {
    say(g, buried ? msg("The wolves killed {name}. The Gravedigger buried the card.", { name: nameOf(g, victim) }) : msg("The wolves killed {name}.", { name: nameOf(g, victim) }), victim);
    die(g, victim, !buried);
  } else say(g, msg("The wolves killed nobody."));
  if (blind !== null && alive(g, blind)) {
    g.blinded = blind;
    say(g, msg("{name} is blind today and can't vote.", { name: nameOf(g, blind) }), blind);
  }
  settle(g, now);
}
function openVote(g, now) {
  g.votes = {}; g.voted = {}; g.ready = {};
  enter(g, "vote", g.settings.vote, now);
  if (!living(g).some(i => canVote(g, i))) closeVote(g, now);
}
function closeVote(g, now) {
  const votes = Object.entries(g.votes).filter(([i, to]) => canVote(g, Number(i)) && (to === NOBODY || alive(g, to)));
  g.tally = Object.fromEntries(votes);
  const n = count(votes.map(([, to]) => to)), top = most(n);
  if (top.length === 1 && top[0] !== NOBODY) {
    g.doomed = top[0];
    say(g, msg("The village votes to execute {name} ({n} {n|vote|votes}).", { name: nameOf(g, g.doomed), n: n[g.doomed] }), g.doomed);
    enter(g, "doomed", CHOICES.doomed, now);
    return;
  }
  say(g, !top.length ? msg("Nobody voted, so nobody is executed.") : top.length > 1 ? msg("The vote is tied, so nobody is executed.") : msg("The village votes to execute nobody."));
  enter(g, "dusk", CHOICES.dusk, now);
}
function execute(g, now) {
  const to = g.doomed;
  enter(g, "dusk", CHOICES.dusk, now);
  if (!g.spared && alive(g, to)) {
    say(g, msg("{name} was executed.", { name: nameOf(g, to) }), to);
    die(g, to);
  }
  settle(g, now);
}
// What comes when the time of the phase is up, or everyone it waits for is done.
function advance(g, now) {
  switch (g.phase) {
    case "deal": case "dusk": nightfall(g, now); break;
    case "night": {
      const def = g.step && ROLES[NIGHT[g.step - 1]].night;
      if (def && def.ends) def.ends(g, awake(g));
      if (g.step < NIGHT.length) nightStep(g, g.step + 1, now); else dawn(g, now);
      break;
    }
    case "talk": g.news = g.log.length; openVote(g, now); break;
    case "vote": closeVote(g, now); break;
    case "doomed": execute(g, now); break;
    case "shot":
      say(g, msg("{name} takes nobody along.", { name: nameOf(g, g.queue[0]) }));
      g.queue.shift();
      settle(g, now);
  }
  return g;
}

// --- deaths ---
// `seat` dies; `show`: everyone sees the card; `shoots`: a last shot is allowed.
function die(g, seat, show = true, shoots = true) {
  g.players[seat].out = true;
  if (show) g.shown[seat] = g.cards[seat];
  if (g.heir && g.heir.seat === seat) g.heir = null;
  if (g.pact && g.pact.to === seat && alive(g, g.pact.seat)) g.heir = { seat: g.pact.seat, from: seat, card: g.cards[seat] };
  if (shoots && ROLES[roleAt(g, seat)].lastShot) g.queue.push(seat);
}
// The side `seat` is on; a card already on its way to the Companion counts.
export const sideOf = (g, i) => ROLES[roleAt(g, i)].side === "wolves" || g.heir && g.heir.seat === i && isWolf(g, g.heir.from) ? "wolves" : "village";

// After any death: last shots first, then whether somebody won, then back to what was going on.
function settle(g, now) {
  if (g.queue.length) {
    const seat = g.queue[0];
    if (!g.after) g.after = { phase: g.phase, len: g.len, left: g.until === null ? null : Math.max(0, g.until - now) };
    g.shown[seat] = g.cards[seat];
    enter(g, "shot", CHOICES.shot, now);
    return;
  }
  if (g.after) {
    const { phase, len, left } = g.after;
    Object.assign(g, { phase, len, until: left === null ? null : now + left, after: null });
  }
  const all = living(g), wolves = all.filter(i => sideOf(g, i) === "wolves").length;
  if (!all.length) end(g, null, msg("Nobody is left alive."));
  else if (!wolves) end(g, "village", msg("Every wolf is dead."));
  else if (wolves >= all.length - wolves) end(g, "wolves", msg("There are as many wolves as villagers."));
  // A death during the vote starts it again, or whoever had voted for the dead would be given away.
  else if (g.phase === "vote") openVote(g, now);
  else unstick(g, now);
}
function end(g, winner, why) {
  Object.assign(g, { done: true, winner, why, until: null });
  say(g, why);
}
// Whether the players a phase was waiting for are now all done.
function unstick(g, now) {
  if ((g.phase === "deal" || g.phase === "talk") && readyCount(g) >= readyNeeded(g)) advance(g, now);
  else if (g.phase === "vote" && living(g).every(i => !canVote(g, i) || g.voted[i])) advance(g, now);
}
export const winners = g => g.players.map((_, i) => i).filter(i => g.winner && sideOf(g, i) === g.winner);

// --- what the players do ---
//   ready {on}   deal, talk
//   pick {to}    the night: whom the role called now chooses (null: nobody after all)
//   vote {to}    a seat, or NOBODY; it can change until everyone has voted
//   power {to?}  the role's power
//   shoot {to}   the last shot (null: nobody)
//   next {seed}  on to the next phase, for the home screen's preview: only who holds the whole game knows
//                the seed
const ACTS = {
  ready(g, seat, a, now) {
    if (!["deal", "talk"].includes(g.phase) || !alive(g, seat) || !!g.ready[seat] === !!a.on) return false;
    if (a.on) g.ready[seat] = true; else delete g.ready[seat];
    unstick(g, now);
  },
  pick(g, seat, a) {
    const to = a.to ?? null;
    if (to !== null && !nightTargets(g, seat).includes(to) || to === null && !nightTargets(g, seat).length) return false;
    if (to === null) delete g.night.picks[seat]; else g.night.picks[seat] = to;
  },
  vote(g, seat, a, now) {
    if (g.phase !== "vote" || !canVote(g, seat) || a.to !== NOBODY && !others(g, seat).includes(a.to)) return false;
    g.votes[seat] = a.to;
    g.voted[seat] = true;
    unstick(g, now);
  },
  power(g, seat, a, now) {
    const p = powerOf(g, seat);
    if (!p || p.targets && !p.targets(g, seat).includes(a.to)) return false;
    const dead = [], line = p.use(g, seat, a.to, now, i => dead.push(i));
    if (line === false) return false;
    g.used[seat] = (g.used[seat] || 0) + 1;
    if (line) say(g, line, dead[0] ?? seat);
    for (const i of dead) die(g, i);
    if (dead.length) settle(g, now);
  },
  shoot(g, seat, a, now) {
    if (g.phase !== "shot" || g.queue[0] !== seat || a.to !== null && !living(g).includes(a.to)) return false;
    if (a.to === null) { advance(g, now); return; }
    say(g, msg("{name} is the Carabineer and takes {target} along.", { name: nameOf(g, seat), target: nameOf(g, a.to) }), a.to);
    g.queue.shift();
    die(g, a.to);
    settle(g, now);
  },
  next(g, seat, a, now) {
    if (a.seed !== g.seed) return false;
    advance(g, now);
  },
};
export function act(game, seat, a, now) {
  if (game.done || !a || !Object.hasOwn(ACTS, a.t) || !game.players[seat]) return null;
  const g = clone(game);
  return ACTS[a.t](g, seat, a, now) === false ? null : g;
}
export function tick(game, now) {
  if (game.done || game.until === null) return null;
  // A new host's clock may be behind the one that set the time: never wait longer than the phase lasts.
  if (game.until - now > game.len + 1000) return { ...game, until: now + game.len };
  return now >= game.until ? advance(clone(game), now) : null;
}
// Leaving the game is a death with nothing left to do: the card is shown, and there's no last shot.
export function removePlayer(game, seat, now) {
  if (game.done || !game.players[seat]) return game;
  const g = clone(game);
  if (g.players[seat].left) return game;
  g.players[seat].left = true;
  const aiming = g.phase === "shot" && g.queue[0] === seat;
  g.queue = g.queue.filter(i => i !== seat);
  if (alive(g, seat)) {
    say(g, msg("{name} left the village.", { name: nameOf(g, seat) }), seat);
    die(g, seat, true, false);
  } else if (!aiming) return g;
  // Somebody else is aiming: the rest waits for that.
  if (g.phase !== "shot" || aiming) settle(g, now);
  return g;
}

// --- secrets ---
// The game as the players at `seats` may see it ([]: somebody watching); at the end everything but the
// seed. What nobody here may know is empty, as if it hadn't happened.
export function redact(g, seats) {
  const { seed, ...open } = g;
  if (g.done) return open;
  const own = i => seats.includes(i), mine = o => Object.fromEntries(Object.entries(o).filter(([k]) => own(Number(k))));
  const blind = g.night.blind !== null && own(g.night.blind) ? g.night.blind : null;
  const wolf = seats.some(i => alive(g, i) && isWolf(g, i));
  const healer = seats.some(i => alive(g, i) && roleAt(g, i) === "healer" && blind !== i);
  const peeked = g.peeked && own(g.peeked.seat) ? g.peeked : null;
  const victim = healer || peeked && peeked.saw.includes(g.night.victim) ? g.night.victim : null;
  return {
    ...open,
    cards: g.cards.map((c, i) => g.shown[i] ?? (own(i) || wolf && c === "A" || peeked && peeked.saw.includes(i) ? c : null)),
    dealt: null,
    night: { picks: Object.fromEntries(Object.entries(g.night.picks).filter(([i]) => own(Number(i)) || wolf && isWolf(g, Number(i)))), blind, victim, saved: false, buried: false },
    pact: g.pact && own(g.pact.seat) ? g.pact : null,
    heir: null,
    inherited: g.inherited && own(g.inherited.seat) ? g.inherited : null,
    peeked,
    votes: mine(g.votes),
    used: mine(g.used),
    queue: g.queue.slice(0, 1),
    diary: [],
  };
}

// Nobody chats while the village sleeps, and the dead and those watching never do until the end.
export function hush(g, seat) {
  if (g.done) return null;
  if (!g.players[seat]) return t("Only the village may talk");
  if (!alive(g, seat)) return t("The dead don't talk");
  return isNight(g) ? t("The village is asleep") : null;
}
