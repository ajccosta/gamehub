// Shared mutable app state. Modules import `state` and read/write its fields directly.
//
// room: {phase: "lobby" | "game", code, gameId, settings: {gameId: {...}}, seats: [{name, color, ctrl, online}],
//        game, chat: [{name, color, text}]}
// ctrl is who drives a seat: "host" / "local-N" on the host's device, or a remote player's token.
import { HostClock } from "./clock.js";

export const state = {
  role: null,          // "host" | "client"
  room: null,          // latest room (host: authoritative; client: as last received)
  mine: [],            // seat indexes this device controls
  peer: null,
  // host only
  conns: new Map(),    // token -> DataConnection
  dropTimers: new Map(), // token -> timer that frees an offline player's lobby seat
  hostOpened: false,   // the room code has been registered at least once (so never change it now)
  handover: null,      // {token, name, staying, timer} while handing the room to another player
  localCounter: 0,
  // client only
  clock: new HostClock(), // the host's clock, so timed games show the same time everywhere
  hostConn: null,
  joinCode: null,
  lastHeard: 0,        // when the host last sent anything
  retries: 0,
  retryTimer: null,
  nextHost: null,      // name of the player taking over as host, while we wait to reach them
  // UI
  pickedGame: null,    // game chosen on the home screen before creating a room
  resultDismissed: false,
  viewing: null,       // seat whose board is shown, for games that draw one board per player
};
