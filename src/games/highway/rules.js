// The High Way: a racing game of its own (~/Projects/thehighway), played in its web build. The hub
// only seats the players: the first seat's device asks the race server for a lobby (`room`), every
// player's device opens the web build in that lobby, and the first seat's device reports the finish
// order the build posts back. So the rules here are just who is in which race and how it ended.

export const MAX_PLAYERS = 8;

export function newGame(players, settings, now) {
  return { players: players.map(p => ({ name: p.name, color: p.color, out: false })), seed: Math.floor(now) % 2147483647,
    room: null, a: null, places: null, error: null, done: false };
}

const ACTIONS = {
  // The lobby the race server made: {room, a}, a being the server address the build connects to.
  room: (g, a) => g.room === null && Number.isInteger(a.room) && typeof a.a === "string" ? { ...g, room: a.room, a: a.a.slice(0, 200) } : null,
  // The finish order, by name, fastest first.
  result: (g, a) => g.room !== null && Array.isArray(a.places) ? { ...g, places: a.places.map(n => String(n).slice(0, 24)).slice(0, 32), done: true } : null,
  // The race couldn't be set up (no server): the game ends with nobody winning.
  failed: (g, a) => ({ ...g, error: String(a.why || "The race server didn't answer.").slice(0, 120), done: true }),
};

// Only the first seat's device speaks for the race.
export function act(g, seat, a, now) {
  if (g.done || seat !== 0 || !a || !Object.hasOwn(ACTIONS, a.t)) return null;
  return ACTIONS[a.t](g, a);
}

export function removePlayer(g, seat) {
  const players = g.players.map((p, i) => i === seat ? { ...p, out: true } : p);
  return { ...g, players, done: g.done || players.every(p => p.out) };
}

// Winners: the seat whose name came in first.
export function winners(g) {
  if (!g.places || !g.places.length) return [];
  const i = g.players.findIndex(p => p.name === g.places[0]);
  return i >= 0 ? [i] : [];
}
