// Makes a private game's entry (games.js) a game the hub's rooms can play (see games/index.js for the
// shape). The game itself runs in its own page (view.js), so the room only knows who is in it.
import { el } from "../utils.js";
import { t } from "../i18n.js";
import { lockBox } from "./box.js";
import { roomView } from "./view.js";

export const inRooms = entry => {
  const game = {
    settings: [],
    css: new URL("./style.css", import.meta.url).href,
    onePerDevice: true,
    recording: false,   // it plays in a frame of its own, not in the state
    stageFullscreen: {},
    newGame: players => ({ players }),
    act: () => null,
    removePlayer: (g, seat) => ({ ...g, players: g.players.map((p, i) => i === seat ? { ...p, out: true } : p) }),
    turnOf: () => -1,
    score: () => "",
    status: () => t("Playing"),
    result: () => null,   // the game tells its players itself; the host stops it when they've had enough
    // Everyone opens the game on their own device while they wait in the lobby.
    setup: {
      mount(box, { host } = {}) { const b = el("div", "field"); box.append(b); lockBox(b, game, { guest: () => !host }); },
      render() {},
    },
    ...entry,
  };
  game.view = roomView(game);
  return game;
};
