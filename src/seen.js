// What a device may know of a game with secrets (the optional `redact` and `hush` of games/index.js).
// The host's tab keeps the whole game; every other device is sent only its own share of it, and the
// host's own screen is drawn from its share too.

// The game as the devices playing `seats` may see it; no seats: somebody watching.
export const seenBy = (game, g, seats) => g && game.redact ? game.redact(g, seats) : g;

// Why nobody at `seat` (-1: watching) may use the chat now, or null when they may.
export const hushed = (game, g, seat) => g && game.hush && game.hush(g, seat) || null;

// The message to send a device, or null when a game with secrets has nothing new for it: a message that
// changes nothing would still tell a watchful player that somebody did something just then.
export function newsFor(game, last, msg) {
  const text = game.redact ? JSON.stringify(msg) : null;
  return { text, send: text === null || text !== last };
}
