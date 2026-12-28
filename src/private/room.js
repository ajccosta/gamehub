// Makes a private game's entry (games.js) a game the hub's rooms can play (see games/index.js for the
// shape). The game itself runs in its own page (view.js), so the room only knows who is in it.
import { el } from "../utils.js";
import { t } from "../i18n.js";
import { state } from "../state.js";
import { lockBox } from "./box.js";
import { asController, device } from "./device.js";
import { PAD, ROLES } from "./roles.js";
import { WHOLE } from "../pad/layouts.js";
import { roomView } from "./view.js";

export const inRooms = entry => {
  let here = {};   // the lobby's newest ctx
  const guest = () => here.seat > 0;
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
      mount(box, ctx = {}) { here = ctx; const b = el("div", "field"); box.append(b); lockBox(b, game, { guest, become: id => here.role(id) }); },
      // The seat has what was picked, by this player or the host; the device remembers it for the next room.
      render(st, ctx) {
        here = ctx;
        const role = guest() && game.controller ? state.room.seats[here.seat].role : undefined, was = device(game).controller;
        if (role === undefined) { if (guest() && was) here.role(PAD); }
        else if ((role === PAD) !== was) asController(game, role === PAD);
      },
    },
    pad: WHOLE,
    roles: entry.controller ? ROLES : undefined,
    ...entry,
  };
  game.view = roomView(game);
  return game;
};
