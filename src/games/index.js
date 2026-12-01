// The game catalogue. Adding a game is one new folder plus one entry here; the home screen, the lobby
// picker, settings, networking and the player strip all work from this list.
//
// A game module exports:
//   id, name, tagline, emoji, minPlayers, maxPlayers
//   css: URL of the game's stylesheet (optional)
//   rules: [html string]                      shown on the home screen and in the lobby
//   settings: [{key, label, def, options(n), summary(v, n, st), hidden?(st)}]
//   newGame(players [{name, color}], settings) -> game state (plain JSON)
//   act(game, seat, action) -> next state, or null if the action isn't allowed
//   turnOf(game) -> seat index whose move it is, or -1
//   score(game, seat) -> short text for the player strip ("" for none)
//   status(game, {mine, you}) -> one line describing what's going on
//   result(game) -> null while playing, else {winners: [seat], title?: string}
//   removePlayer(game, seat) -> state with that seat out (they left or were removed)
//   view: {mount(el, ctx), render(game, ctx)} where ctx = {mine: [seat], act(action), players: seats}
import charlatan from "./charlatan/index.js";

export const GAMES = [charlatan];
for (const g of GAMES) if (g.css && typeof document !== "undefined") {
  const link = document.createElement("link");
  link.rel = "stylesheet"; link.href = g.css;
  document.head.append(link);
}
export const gameById = id => GAMES.find(g => g.id === id) || GAMES[0];
