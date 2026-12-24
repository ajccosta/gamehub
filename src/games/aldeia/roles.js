// Aldeia's roles, one entry each; the deck, the night, the powers, the pictures (art.js FIGURES, by the
// same key) and the texts all follow from this table.
//   cards      the playing cards that are this role
//   side       "wolves" or "village"
//   does       what it does, for the card its player looks at
//   night      its step of the night, if it has one:
//     order              when it's called, lowest first
//     call               what the narrator says, every night, whoever is in the deck, dead or blind
//     pace(g)?           its length, in parts of the lobby's seconds for a night step (default 1)
//     ask(g, seat)       what its player reads while looking at the card
//     targets(g, seat)   whom they may pick ([]: nothing to do)
//     starts?(g, seats)  as the step begins; `seats` are the role's players who are awake
//     ends?(g, seats)    as it ends, with their picks in g.night.picks ({seat: whom})
//     mates?             true when its players see each other, and each other's picks
//   power      something to use once out of turn, if it has one:
//     when(g, seat)      whether it can be used now
//     targets?(g, seat)  whom to pick for it
//     ask, button        what its player reads, and the button that does it
//     use(g, seat, to, now, kill)  does it; kill(seat) is a death by this power
//   lastShot   true when dying lets it take somebody along
// Every text here is a msg(), drawn with tr(). The functions change the copy of the game that rules.js hands them. ask, targets and when are given one
// player's share of the game too, so they go only by what that player may know.
import { t, msg, nameOf, alive, living, others, oneOf, most, count } from "./village.js";
import { CHOICES } from "./choices.js";

const tell = (g, line) => g.diary.push({ r: g.round, m: line });
const picked = (g, seats) => seats.filter(i => g.night.picks[i] != null).map(i => [i, g.night.picks[i]]);
const spellsLeft = (g, seat) => (g.settings.spells || Infinity) - (g.used[seat] || 0);

export const ROLES = {
  wolf: {
    cards: ["A"], side: "wolves", name: msg("Wolf"),
    does: msg("Every night the wolves choose somebody to kill."),
    night: {
      order: 3, mates: true, call: msg("Wolves, wake up and choose who to kill."),
      targets: (g, seat) => others(g, seat).filter(i => !isWolf(g, i)),
      ask(g, seat) {
        const mates = others(g, seat).filter(i => isWolf(g, i)), to = i => g.night.picks[i];
        const said = mates.filter(i => to(i) != null).map(i => t("{name} chose {target}.", { name: nameOf(g, i), target: nameOf(g, to(i)) }));
        return [t("Tap who to kill."), ...said, mates.length ? t("If you don't agree, the most picked dies, or one of them at random.") : ""].filter(Boolean).join(" ");
      },
      ends(g, seats) {
        const picks = picked(g, seats).filter(([, to]) => alive(g, to));
        for (const [i, to] of picks) tell(g, msg("{name} (Wolf) chose {target}.", { name: nameOf(g, i), target: nameOf(g, to) }));
        const top = most(count(picks.map(([, to]) => to)));
        g.night.victim = top.length ? oneOf(g, top) : null;
      },
    },
  },
  villager: {
    cards: ["2", "4", "6", "8", "10"], side: "village", name: msg("Villager"),
    does: msg("No special power: find the wolves and vote them out."),
  },
  blinder: {
    cards: ["3"], side: "village", name: msg("Blinder"),
    does: msg("At night you may blind somebody: no night power that night, and no vote the next day."),
    night: {
      order: 2, call: msg("Blinder, wake up and choose who to blind."),
      targets: (g, seat) => others(g, seat).filter(i => i !== g.lastBlind),
      ask: () => t("Tap who to blind for a round, or nobody."),
      ends(g, seats) {
        for (const [i, to] of picked(g, seats)) {
          g.night.blind = to;
          tell(g, msg("{name} (Blinder) blinded {target}.", { name: nameOf(g, i), target: nameOf(g, to) }));
        }
      },
    },
  },
  companion: {
    cards: ["5"], side: "village", name: msg("Companion"),
    does: msg("On the first night, choose somebody. When they die, their card becomes yours the next night."),
    night: {
      order: 1, call: msg("Companion, wake up."),
      pace: g => g.round === 1 ? 1 : CHOICES.laterCompanion,
      targets: (g, seat) => g.round === 1 ? others(g, seat) : [],
      ask: g => g.round === 1 ? t("Tap whose card you'll inherit when they die.") : t("Nothing to do tonight."),
      starts(g) {
        if (!g.heir) return;
        const { seat, from, card } = g.heir;
        g.heir = null;
        if (!alive(g, seat)) return;
        g.cards[seat] = card;
        delete g.used[seat];
        g.inherited = { seat, from, card, r: g.round };
        tell(g, msg("{name} (Companion) inherited the card of {target}.", { name: nameOf(g, seat), target: nameOf(g, from) }));
      },
      ends(g, seats) {
        for (const [seat, to] of picked(g, seats)) {
          g.pact = { seat, to };
          tell(g, msg("{name} (Companion) chose {target}.", { name: nameOf(g, seat), target: nameOf(g, to) }));
          if (!alive(g, to)) g.heir = { seat, from: to, card: g.cards[to] };
        }
      },
    },
  },
  rattler: {
    cards: ["7"], side: "village", name: msg("Key rattler"),
    does: msg("Once dead, rattle your keys whenever you like to disturb the game."),
    power: {
      when: (g, seat) => !alive(g, seat) && (g.used[seat] || 0) < CHOICES.rattles,
      ask: () => t("Everyone hears it, once every {n} seconds at most. Nobody is told who did it.", { n: CHOICES.rattleEvery }),
      button: msg("Rattle the keys"),
      use(g, seat, to, now) {
        const last = g.rattle;
        if (last && now >= last.at && now < last.at + CHOICES.rattleEvery * 1000) return false;
        g.rattle = { n: (last ? last.n : 0) + 1, at: now };
      },
    },
  },
  digger: {
    cards: ["9"], side: "village", name: msg("Gravedigger"),
    does: msg("When the wolves kill somebody, you see the card and choose whether to bury it unseen."),
    night: {
      order: 5, call: msg("Gravedigger, wake up."),
      starts(g, seats) {
        const { victim } = g.night;
        if (victim !== null && alive(g, victim) && !g.night.saved) for (const i of seats) if (i !== victim) g.peeked = { seat: i, saw: [...(g.peeked && g.peeked.seat === i ? g.peeked.saw : []), victim] };
      },
      targets: (g, seat) => g.night.victim !== null && alive(g, g.night.victim) && g.peeked && g.peeked.seat === seat && g.peeked.saw.includes(g.night.victim) ? [g.night.victim] : [],
      ask(g, seat) {
        const [v] = this.targets(g, seat);
        return v === undefined ? t("Nobody to bury tonight.") : t("The wolves killed {name}. Tap {name} to bury the card so nobody else sees it, or leave it to be shown.", { name: nameOf(g, v) });
      },
      ends(g, seats) {
        for (const [i, to] of picked(g, seats)) {
          g.night.buried = true;
          tell(g, msg("{name} (Gravedigger) buried {target}.", { name: nameOf(g, i), target: nameOf(g, to) }));
        }
      },
    },
  },
  reaper: {
    cards: ["J"], side: "village", name: msg("Reaper"),
    does: msg("Once, save somebody the village is about to execute. It shows your card."),
    power: {
      when: (g, seat) => alive(g, seat) && g.phase === "doomed" && !g.spared && alive(g, g.doomed) && !g.used[seat],
      ask: g => t("Save {name}? It shows everyone your card.", { name: nameOf(g, g.doomed) }),
      button: msg("Save them"),
      use(g, seat) {
        g.shown[seat] = g.cards[seat];
        g.spared = true;
        return msg("{name} is the Reaper and saves {target}.", { name: nameOf(g, seat), target: nameOf(g, g.doomed) });
      },
    },
  },
  healer: {
    cards: ["Q"], side: "village", name: msg("Healer"),
    does: msg("At night you learn who the wolves attacked and may use your spell to save them, or yourself."),
    night: {
      order: 4, call: msg("Healer, wake up."),
      targets: (g, seat) => g.night.victim !== null && alive(g, g.night.victim) && spellsLeft(g, seat) > 0 ? [g.night.victim] : [],
      ask(g, seat) {
        const v = g.night.victim, step = g.phase === "night" && nightRole(g) === "healer";
        if (!step) return t("Nothing to do now.");
        if (v === null) return t("The wolves attacked nobody.");
        const hit = v === seat ? t("The wolves attacked you.") : t("The wolves attacked {name}.", { name: nameOf(g, v) });
        if (spellsLeft(g, seat) <= 0) return hit + " " + t("You have no spells left.");
        return hit + " " + (v === seat ? t("Tap yourself to use your spell.") : t("Tap {name} to use your spell.", { name: nameOf(g, v) }));
      },
      ends(g, seats) {
        for (const [i, to] of picked(g, seats)) {
          g.night.saved = true;
          g.used[i] = (g.used[i] || 0) + 1;
          tell(g, msg("{name} (Healer) saved {target}.", { name: nameOf(g, i), target: nameOf(g, to) }));
        }
      },
    },
  },
  carabineer: {
    cards: ["K"], side: "village", name: msg("Carabineer"), lastShot: true,
    does: msg("When you die, you may take somebody with you."),
  },
  lunatic: {
    cards: ["X"], side: "village", name: msg("Lunatic"),
    does: msg("Once, at any moment, kill anybody, even yourself. It shows your card."),
    power: {
      when: (g, seat) => alive(g, seat) && !g.used[seat] && !["deal", "shot"].includes(g.phase),
      targets: g => living(g),
      ask: () => t("Choose who to kill. It shows everyone your card."),
      button: msg("Kill"),
      use(g, seat, to, now, kill) {
        g.shown[seat] = g.cards[seat];
        const line = to === seat ? msg("{name} is the Lunatic, and that was the end of {name}.", { name: nameOf(g, seat) })
          : msg("{name} is the Lunatic and kills {target}.", { name: nameOf(g, seat), target: nameOf(g, to) });
        kill(to);
        return line;
      },
    },
  },
};

const BY_CARD = Object.fromEntries(Object.entries(ROLES).flatMap(([k, r]) => r.cards.map(c => [c, k])));
export const roleOf = card => BY_CARD[card];
// The role of whoever sits at `i`, or undefined when their card isn't known here.
export const roleAt = (g, i) => roleOf(g.cards[i]);
export const isWolf = (g, i) => { const r = roleAt(g, i); return !!r && ROLES[r].side === "wolves"; };
// The night, in order: every role with a step, whether or not anybody has it.
export const NIGHT = Object.keys(ROLES).filter(k => ROLES[k].night).sort((a, b) => ROLES[a].night.order - ROLES[b].night.order);
// The role being called now; undefined while the village falls asleep.
export const nightRole = g => g.phase === "night" && g.step > 0 ? NIGHT[g.step - 1] : undefined;
