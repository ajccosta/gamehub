// How peers find a way to each other (WebRTC "ICE servers"). Host and client both read this.
//
// STUN tells a device its public address; that's enough on most home Wi-Fi. Phones on mobile data
// usually sit behind carrier NAT that blocks direct links, and then the data has to go through a
// TURN relay. Relays need credentials, so add yours in one of two ways:
//   TURN: static entries, e.g. { urls: "turn:host:3478", username: "…", credential: "…" }
//   TURN_URL: a URL that returns a JSON array of ICE servers (e.g. Metered's credentials API:
//     https://<app>.metered.live/api/v1/turn/credentials?apiKey=<key>), fetched once per page load.
export const STUN = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  { urls: "stun:stun.cloudflare.com:3478" },
];
// Our own relay (coturn on the Oracle VM that also runs The High Way's lobby server), set up by
// relay/deploy-relay.sh, which reads these values. The browser only uses a relay when a direct
// link can't be made. The credential is public anyway (it ships in this file); the relay caps
// bandwidth and refuses to reach private addresses, so it's only good for relaying games.
export const RELAY = { host: "89.168.67.133", port: 3478, username: "gamehub", credential: "2ea8f68454da835c04bae991" };

export const TURN = [
  { urls: [`turn:${RELAY.host}:${RELAY.port}?transport=udp`, `turn:${RELAY.host}:${RELAY.port}?transport=tcp`], username: RELAY.username, credential: RELAY.credential },
  // PeerJS's free relay: often down or overloaded, but costs nothing to try.
  { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp" },
];
export const TURN_URL = "";
