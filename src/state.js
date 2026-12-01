// Shared mutable app state. Modules import `state` and read/write its fields directly.
//
// room: {phase: "lobby" | "game", code, gameId, settings: {gameId: {...}}, seats: [{name, color, ctrl, online}],
//        game, chat: [{name, color, text}]}
// ctrl is who drives a seat: "host" / "local-N" on the host's device, or a remote player's token.
export const state = {
  role: null,          // "host" | "client"
  room: null,          // latest room (host: authoritative; client: as last received)
  mine: [],            // seat indexes this device controls
  peer: null,
  hostConn: null,
  conns: new Map(),    // host only: token -> DataConnection
  localCounter: 0,
  joinCode: null,
  pickedGame: null,    // game chosen on the home screen before creating a room
  resultDismissed: false,
};
