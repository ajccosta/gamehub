// The lock on a private game (games.js): a GitHub token, scrambled with a password. Entries are public,
// so anyone can copy one and try passwords on their own computer, where nothing can slow them down. So
// nothing in an entry says whether a password was right: every password unscrambles to something that
// looks like a token, and only GitHub, which refuses to answer after a few bad ones, knows which is real.
//  - Only the token's random characters are scrambled, by shifting each along the alphabet they come from.
//    There is no checksum, padding or readable text in there. The rest of the token and the package's
//    address are in the clear, and the game's name is in the package.
//  - A token ends in a checksum of itself, which would give a wrong one away. It's left out and worked out again.
// Passwords are random (newPassword, 79 bits) and slow to try (ROUNDS) all the same.
export const ROUNDS = 1_000_000;
const CHARS = "abcdefghjkmnpqrstuvwxyz23456789"; // none that look alike: no i, l, o, 0 or 1
const LENGTH = 16, GROUP = 4;
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"; // what tokens are made of
const TOKEN = /^github_pat_([0-9A-Za-z]{22})_([0-9A-Za-z]{59})$/, SUM = 6;

const bytes = text => new TextEncoder().encode(text);

export function newPassword() {
  let s = "";
  // Bytes past the last whole multiple are dropped, so every character is as likely as the others.
  while (s.length < LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(LENGTH)))
    if (b < 256 - 256 % CHARS.length && s.length < LENGTH) s += CHARS[b % CHARS.length];
  return s.match(new RegExp(`.{${GROUP}}`, "g")).join("-");
}
// As typed: capitals, spaces and dashes don't matter. The key can't be read back out of the browser. What a
// device keeps for later is the token, and only once GitHub has taken it (keep.js).
export const keyFor = password => crypto.subtle.importKey("raw", bytes(password.toLowerCase().replace(/[\s-]/g, "")), "PBKDF2", false, ["deriveBits"]);

// Moves each character along DIGITS by an amount that depends on the key: way 1 scrambles, -1 undoes it.
async function shift(text, key, salt, way) {
  const slow = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations: ROUNDS }, key, 256);
  const wide = await crypto.subtle.importKey("raw", slow, "HKDF", false, ["deriveBits"]);
  // 32 bits a character, so that the remainder is as good as even.
  const by = new DataView(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: bytes("token") }, wide, text.length * 32));
  return [...text].map((c, i) => DIGITS[(DIGITS.indexOf(c) + way * (by.getUint32(i * 4) % 62) + 62) % 62]).join("");
}

function crc32(text) {
  let c = ~0;
  for (const b of bytes(text)) { c ^= b; for (let i = 0; i < 8; i++) c = c >>> 1 ^ (c & 1 && 0xEDB88320); }
  return ~c >>> 0;
}
export function checksum(text) {
  let n = crc32(text), s = "";
  for (; s.length < SUM; n = Math.floor(n / 62)) s = DIGITS[n % 62] + s;
  return s;
}
// What the checksum is taken over. GitHub doesn't say, so lock() looks which of these fits the token.
const SUMS = {
  tail: (head, tail) => tail,
  both: (head, tail) => `${head}_${tail}`,
  joined: (head, tail) => head + tail,
  whole: (head, tail) => `github_pat_${head}_${tail}`,
};

export const isToken = token => TOKEN.test(token);
// -> a `lock` for games.js. `sum` is null if no checksum was found: the token's end is then scrambled
// with the rest, and a check in there that this file doesn't know about could give wrong passwords away.
export async function lock({ url, token }, password) {
  const [, head, tail] = token.match(TOKEN), body = tail.slice(0, -SUM);
  const sum = Object.keys(SUMS).find(k => checksum(SUMS[k](head, body)) === tail.slice(-SUM)) ?? null;
  const [id, salt] = [4, 16].map(n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, "0")).join(""));
  return { id, url, salt, head, sum, secret: await shift(sum ? body : tail, await keyFor(password), salt, 1) };
}
// The token a key makes of an entry: the real one only if the password was right.
export async function tokenFrom({ salt, head, sum, secret }, key) {
  const tail = await shift(secret, key, salt, -1);
  return `github_pat_${head}_${tail}${sum ? checksum(SUMS[sum](head, tail)) : ""}`;
}
