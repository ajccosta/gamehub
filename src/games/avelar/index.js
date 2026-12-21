// Avelar: the hub-facing module (see games/index.js for the shape). A hidden-role game for 5–10 in the
// manner of The Resistance: Avalon; the characters are entries in roles.js, picked as lobby chips.
import { newGame, act, removePlayer, turnOf, pending, assassinSeat, winners, SETTINGS } from "./rules.js";
import { ROLES, sideOf } from "./roles.js";
import { icon } from "./art.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const name = (g, i) => g.players[i].name;

export default {
  id: "avelar",
  name: "Avelar",
  category: "together",
  emoji: "🗡️",
  icon,
  tagline: "Loyal knights and hidden traitors: send the right ones on the quest.",
  minPlayers: 5,
  maxPlayers: 10,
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
    if (g.done) return "Game over";
    const waiting = pending(g), mine = waiting.some(i => ctx.mine.includes(i) && !(ctx.seats[i] && ctx.seats[i].ai));
    const q = `Quest ${g.quest + 1}`;
    switch (g.phase) {
      case "team": return mine ? `${q}: pick ${g.sizes[g.quest]} players for the team` : `${q}: ${name(g, g.leader)} is picking a team…`;
      case "vote": return mine ? `${q}: approve or reject the team` : `${q}: voting on the team (${waiting.length} to go)…`;
      case "quest": return mine ? `${q}: play your quest card` : `${q}: the team is on the quest…`;
      case "lady": return mine ? "Lady of the Lake: look at a player's side" : `${name(g, g.lady)} uses the Lady of the Lake…`;
      case "assassin": return mine ? "Good won three quests: name Merlin" : `The Assassin, ${name(g, assassinSeat(g))}, is looking for Merlin…`;
    }
    return "";
  },
  result(g) {
    if (!g.done) return null;
    // How it ended in the title, then everyone's character, the winning side first.
    const won = winners(g), order = [...won, ...g.players.map((_, i) => i).filter(i => !won.includes(i))];
    return {
      winners: won,
      title: `${g.winner === "good" ? "Good" : "Evil"} wins: ${g.why.charAt(0).toLowerCase()}${g.why.slice(1, -1)}`,
      lines: order.map(i => `${g.players[i].name}: ${ROLES[g.roles[i]].name} (${sideOf(g, i)})${g.players[i].out ? " (left)" : ""}`),
    };
  },
  view,
  demo,
  ai,
};
