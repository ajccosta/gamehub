// Avelar: the hub-facing module (see games/index.js for the shape). A hidden-role game for 5–10 in the
// manner of The Resistance: Avalon; the characters are entries in roles.js, picked as lobby chips.
import { newGame, act, removePlayer, turnOf, pending, assassinSeat, winners, SETTINGS } from "./rules.js";
import { ROLES, sideOf } from "./roles.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { SOUNDS } from "./sounds.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";
import { scope } from "../../i18n.js";

const { t, tr } = scope("avelar");
const name = (g, i) => g.players[i].name;
// The result's title for each end the rules store (g.why). A game saved before those were msgs has the
// text itself, which for a found Merlin isn't here.
const FOUND = "The Assassin found {role}.";
const ENDS = {
  "Five teams in a row were turned down.": () => t("Evil wins: five teams in a row were turned down"),
  "Three quests failed.": () => t("Evil wins: three quests failed"),
  "Three quests succeeded.": () => t("Good wins: three quests succeeded"),
  [FOUND]: g => t("Evil wins: the Assassin found {role}", { role: tr(ROLES[g.roles[g.named]].name) }),
  "Three quests succeeded, and the Assassin missed Merlin.": () => t("Good wins: three quests succeeded, and the Assassin missed Merlin"),
};

export default {
  id: "avelar",
  name: "Avelar",
  category: "together",
  emoji: "🗡️",
  icon,
  tagline: "Loyal knights and hidden traitors: send the right ones on the quest.",
  minPlayers: 5,
  maxPlayers: 10,
  hands: true,
  css: new URL("./style.css", import.meta.url).href,
  rules: [
    "Everyone gets a secret character, <b>good</b> (Arthur's servants) or <b>evil</b> (Mordred's minions). Evil players know each other; <b>Merlin</b> knows who is evil, and the <b>Assassin</b> is evil.",
    "Each round the <b>leader</b> picks a team for the quest, and everyone votes to approve or reject it. A majority sends it; otherwise leadership moves on. Five teams turned down in a row and evil wins.",
    "On the quest each member secretly plays <b>Success</b> or <b>Fail</b>; good players must play Success. One Fail sinks the quest (two on the fourth quest with 7 or more players).",
    "Three failed quests and evil wins. Three successful ones and the Assassin gets one guess at Merlin: right, and evil wins after all.",
    "Optional characters and the <b>Lady of the Lake</b> are lobby chips; each one's chip says what it does. With several players on one device, each lifts a curtain to see their card when it's their move.",
  ],
  settings: SETTINGS,
  newGame: (players, settings, now) => newGame(players, settings, now),
  act: (g, seat, a) => act(g, seat, a),
  removePlayer,
  turnOf,
  score: () => "",
  stillBoard: true,
  status(g, ctx) {
    if (g.done) return t("Game over");
    const waiting = pending(g), mine = waiting.some(i => ctx.mine.includes(i) && !(ctx.seats[i] && ctx.seats[i].ai));
    const q = g.quest + 1;
    switch (g.phase) {
      case "team": return mine ? t("Quest {q}: pick {n} players for the team", { q, n: g.sizes[g.quest] }) : t("Quest {q}: {name} is picking a team…", { q, name: name(g, g.leader) });
      case "vote": return mine ? t("Quest {q}: approve or reject the team", { q }) : t("Quest {q}: voting on the team ({n} to go)…", { q, n: waiting.length });
      case "quest": return mine ? t("Quest {q}: play your quest card", { q }) : t("Quest {q}: the team is on the quest…", { q });
      case "lady": return mine ? t("Lady of the Lake: look at a player's side") : t("{name} uses the Lady of the Lake…", { name: name(g, g.lady) });
      case "assassin": return mine ? t("Good won three quests: name Merlin") : t("The Assassin, {name}, is looking for Merlin…", { name: name(g, assassinSeat(g)) });
    }
    return "";
  },
  result(g) {
    if (!g.done) return null;
    // How it ended in the title, then everyone's character, the winning side first.
    const won = winners(g), order = [...won, ...g.players.map((_, i) => i).filter(i => !won.includes(i))];
    return {
      winners: won,
      title: (ENDS[g.why.k || g.why] || ENDS[FOUND])(g),
      lines: order.map(i => {
        const v = { name: name(g, i), role: tr(ROLES[g.roles[i]].name), side: sideOf(g, i) === "good" ? t("good") : t("evil") };
        return g.players[i].out ? t("{name}: {role} ({side}) (left)", v) : t("{name}: {role} ({side})", v);
      }),
    };
  },
  view,
  sounds: SOUNDS,
  demo,
  ai,
};
