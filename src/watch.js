// "Just watch": a room where nobody plays and computers take every seat. The people in the room are
// parked (`room.parked`, seats like any other) while `room.seats` holds only computers, so the rest
// of the hub sees a normal game that this device, and every other, is only looking at.
//
// Any game with computer players (`ai`) can be watched. A game may declare `watch`:
//   "own"  its computers live inside its rules and fill the places nobody took, so it starts with no
//          seats at all; how many there are and how good is up to its settings
//   false  it can't be watched
export const ownComputers = game => game.watch === "own";
export const canWatch = game => !!game && game.watch !== false && (!!game.ai || ownComputers(game));

// The room's people, playing or watching.
export const people = room => room.parked || room.seats;
export const isWatched = room => !!(room && room.parked);

// How many computers a watched game starts with: enough to have an opponent, or a full table where the game needs one.
export const watchSeats = game => ownComputers(game) ? 0 : game.fillSeats ? game.maxPlayers : Math.min(game.maxPlayers, Math.max(2, game.minPlayers));
// The fewest seats the room's game starts with.
export const fewestSeats = (room, game) => isWatched(room) && ownComputers(game) ? 0 : game.minPlayers;

// How long a move stays on the table before the next computer answers it (ai/driver.js). The host
// picks one while watching. Real-time games, and those that play their own computers, keep their pace.
export const SPEEDS = [
  { id: "slow", name: "Slow", ms: 3500 },
  { id: "normal", name: "Normal", ms: 1600, def: true },
  { id: "fast", name: "Fast", ms: 400 },
];
export const speedOf = room => SPEEDS.find(s => s.id === room.speed) || SPEEDS.find(s => s.def);
export const hasSpeed = game => !!(game.ai && (game.ai.encode || game.ai.decide));
const PLAYING_WAIT = 700;   // the same, for a game somebody plays in
export const moveWait = room => isWatched(room) ? speedOf(room).ms : PLAYING_WAIT;

// True when only automatic players sit here (a watched game, its recording, the home screen's preview),
// so a view may lay hidden hands open: there is nobody to keep them from.
export const allAutomatic = seats => seats.every(s => s.ai || s.ctrl === "demo");
