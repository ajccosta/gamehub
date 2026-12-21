// Who talks to whom in a room's voice chat, worked out the same way on every device from the roster the
// host keeps in the room: room.voice = {device token: {peer: PeerJS id, mic: true while it's sending}}.
// The host's device is "host"; a remote device is its player's token.

// The device a seat is played from: its own token, the host's for players on the host's device, none
// for computer players.
export const deviceOf = seat => !seat || seat.ai ? null : seat.ctrl === "host" || seat.ctrl.startsWith("local-") ? "host" : seat.ctrl;

// The other devices in voice chat, as seen from `me`. Each pair holds one call: the device with the
// smaller peer id rings (`dial`), the other answers.
export function links(voice, me) {
  const mine = voice && voice[me];
  if (!mine || !mine.peer) return [];
  return Object.entries(voice)
    .filter(([token, v]) => token !== me && v && v.peer && v.peer !== mine.peer)
    .map(([token, v]) => ({ token, peer: v.peer, mic: !!v.mic, dial: mine.peer < v.peer }));
}

// The voice call as seen from `me`: the other devices in it, whoever started it first (each device says
// when it joined, `since`). Nobody is in a call until they start one or pick up.
export const inCall = (voice, me) => Object.entries(voice || {})
  .filter(([token, v]) => token !== me && v && v.peer)
  .sort(([, a], [, b]) => (a.since || 0) - (b.since || 0))
  .map(([token]) => token);
