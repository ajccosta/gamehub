// How a device keeps what opens a private game, so its password is typed only once. The password is never
// kept, encrypted or not: only the GitHub token it gave (crypt.js), encrypted with AES-GCM, and only once
// GitHub has taken it. What the encryption key comes from is one entry of WAYS:
//  - "passkey": a secret that a passkey gives this site (WebAuthn's PRF extension) after the device has checked
//    who is using it, by fingerprint, face or code. It isn't in the browser's storage, so a copy of the
//    browser's files doesn't open the game, and neither does someone at the computer who can't use the passkey.
//  - "device": a random key the browser keeps beside the token and won't export. That keeps the token out of
//    sight and out of a plain look at the files, and no more. Anyone who can use this browser profile, or who
//    copies all of it, can open the game and get at the token.
// Neither hides the game itself: once downloaded it's in the browser's cache as it came (package.js).
// Nothing here is encrypted with a key made from the password, since that would let someone try passwords
// against it on their own computer.
const text = new TextEncoder(), random = n => crypto.getRandomValues(new Uint8Array(n));
const AES = { name: "AES-GCM", length: 256 }, USES = ["encrypt", "decrypt"];

// Each way: make(name) -> {key, about}: a new key, and what has to be kept to get it again;
// key(about) -> the key; drop(about), when it's no longer used.
const WAYS = {
  device: {
    async make() { const key = await crypto.subtle.generateKey(AES, false, USES); return { key, about: { key } }; },
    key: async about => about.key,
    drop() {},
  },
  passkey: {
    async make(name) {
      const salt = random(32);
      const made = await navigator.credentials.create({ publicKey: {
        rp: { name: location.hostname }, user: { id: random(16), name, displayName: name }, challenge: random(32),
        pubKeyCredParams: [-7, -257].map(alg => ({ type: "public-key", alg })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        extensions: { prf: { eval: { first: salt } } },
      } });
      const about = { id: made.rawId, transports: made.response.getTransports?.() ?? [], salt }, prf = made.getClientExtensionResults().prf;
      try {
        if (!prf?.enabled && !prf?.results?.first) throw new NoSecret();
        // Some only give the secret when the passkey is used, not when it's made.
        return { key: prf.results?.first ? await fromSecret(prf.results.first) : await WAYS.passkey.key(about), about };
      } catch (e) { WAYS.passkey.drop(about); throw e; }
    },
    async key({ id, transports, salt }) {
      const used = await navigator.credentials.get({ publicKey: {
        challenge: random(32), userVerification: "required", allowCredentials: [{ type: "public-key", id, transports }],
        extensions: { prf: { eval: { first: salt } } },
      } });
      const secret = used.getClientExtensionResults().prf?.results?.first;
      if (!secret) throw new NoSecret();
      return fromSecret(secret);
    },
    // Asks the password manager to put it away, where the browser can. It may stay there all the same.
    drop({ id }) {
      const credentialId = btoa(String.fromCharCode(...new Uint8Array(id))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
      try { window.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId })?.catch(() => {}); } catch {}
    },
  },
};
// The passkey was made or used, but has no secret to give.
export class NoSecret extends Error {}

async function fromSecret(secret) {
  const wide = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: text.encode("private game") }, wide, AES, false, USES);
}

// -> what to keep of `token`: {way, about, iv, data}.
export async function wrap(token, way, name) {
  const { key, about } = await WAYS[way].make(name), iv = random(12);
  return { way, about, iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, text.encode(token)) };
}
export async function unwrap({ way, about, iv, data }) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await WAYS[way].key(about), data));
}
export const drop = kept => WAYS[kept?.way]?.drop(kept.about);

// Whether to offer a passkey: this device can check who's using it, and the browser doesn't say it lacks PRF.
// Only making one tells for sure.
export async function passkeys() {
  try {
    const P = window.PublicKeyCredential;
    if (!P || !await P.isUserVerifyingPlatformAuthenticatorAvailable()) return false;
    return (await P.getClientCapabilities?.())?.["extension:prf"] !== false;
  } catch { return false; }
}
