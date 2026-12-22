// Private games: played from this page, but kept in private repositories. An entry has the address of the
// game's package (tools/private/pack.mjs) and a token that can read it, scrambled with a password (crypt.js).
// The address is there for all to see, so the repository's name shouldn't say what's in it.
// Make an entry with tools/private/lock.html. A new password or token is a new entry in place of the old.
export const LOCKED = [
  {"id":"d7510224","url":"https://api.github.com/repos/ajccosta/hub-box/contents/package.bin","salt":"de5031e4c2bd8cb968c42374532aed42","head":"11AWFQFJQ0dFODT85rHdp1","sum":null,"secret":"5kpK1Nle039S2E6312cm1ritW7FfAQXlmNaw289Sk3dS973k24qejOC4eSr"},
];
