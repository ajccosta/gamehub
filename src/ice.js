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
// PeerJS's free relay: often down or overloaded, but costs nothing to try.
export const TURN = [
  { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp" },
];
export const TURN_URL = "";
