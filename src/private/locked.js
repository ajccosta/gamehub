// Private games: played from this page, but kept in private repositories. An entry has the address of the
// game's package (tools/private/pack.mjs) and a token that can read it, scrambled with a password (crypt.js).
// The address is there for all to see, so the repository's name shouldn't say what's in it.
// Make an entry with tools/private/lock.html. A new password or token is a new entry in place of the old.
export const LOCKED = [
];
