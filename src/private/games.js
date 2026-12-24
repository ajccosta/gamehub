// Private games: a card on the home screen like any other, but the game is kept in a private repository and
// opens with a password (box.js), once on each device. room.js makes each entry a game for the hub's rooms.
//
// An entry has what its card shows, as in games/index.js (id, name, category, icon, tagline, players, rules),
// `invite` when its page makes links of its own for a friend: what they may carry, each name with its format
// (src/invite.js), and `lock`: the address of the game's package (tools/private/pack.mjs) and a token that can
// read it, scrambled with the password (crypt.js). All of it is public, so the texts and the repository's name
// shouldn't say more than anyone may know. tools/private/lock.html makes the lock; a new password or token is
// a new lock in place of the old. The texts are translated in the hub's own src/lang (`lang: ""`).
import { inRooms } from "./room.js";

const garage = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="5" fill="#2f4a7a"/>
<path d="M4 13 16 5l12 8v15H4z" fill="#e9e4d8"/><path d="M7 15h18v13H7z" fill="#27313f"/><path d="M7 15h18v2H7z" fill="#9aa5b1"/>
<path d="M12 19h8l2 4H10z" fill="#a9d3ee"/><rect x="9" y="22" width="14" height="4" rx="1" fill="#e8473f"/>
<path d="M10 26h3v2h-3zM19 26h3v2h-3z" fill="#10151c"/><path d="M10 23h2v1h-2zM20 23h2v1h-2z" fill="#ffd34d"/></svg>`;

export const PRIVATE = [
  inRooms({
    id: "garage", name: "Garage", category: "action", sub: "3d", icon: garage, lang: "",
    tagline: "Look over the cars and race a friend online.",
    minPlayers: 1, maxPlayers: 2, invite: { join: /^[A-Z0-9]{5}$/i, net: /^(relay|pipe)$/ },
    rules: [
      "This game needs a password: ask whoever told you about it. You type it once on each device.",
      "It also needs a file of your own, which it asks for when it opens. The file stays on your device.",
      "On your own you can look around and race. With a friend in the room, the first player sets up the race.",
    ],
    lock: {"id":"d7510224","url":"https://api.github.com/repos/ajccosta/hub-box/contents/package.bin","salt":"de5031e4c2bd8cb968c42374532aed42","head":"11AWFQFJQ0dFODT85rHdp1","sum":null,"secret":"5kpK1Nle039S2E6312cm1ritW7FfAQXlmNaw289Sk3dS973k24qejOC4eSr"},
  }),
];
export const privateById = id => PRIVATE.find(g => g.id === id) || null;
