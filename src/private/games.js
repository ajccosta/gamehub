// Private games: a card on the home screen like any other, but the game is kept in a private repository and
// opens with a password (box.js), once on each device. room.js makes each entry a game for the hub's rooms.
//
// An entry has what its card shows, as in games/index.js (id, name, category, icon, tagline, players, rules),
// `invite` when its page makes links of its own for a friend: what they may carry, each name with its format
// (src/invite.js), `controller` when a device can be only a controller, for somebody else's screen: that page's
// address, kept here in the open, as it needs no password (view.js), and `lock`: the address of the game's package (tools/private/pack.mjs) and a token that can
// read it, scrambled with the password (crypt.js). All of it is public, so the texts and the repository's name
// shouldn't say more than anyone may know. tools/private/lock.html makes the lock; a new password or token is
// a new lock in place of the old. The texts are translated in the hub's own src/lang (`lang: ""`).
import { msg } from "../i18n.js";
import { inRooms } from "./room.js";

const garage = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="5" fill="#2f4a7a"/>
<path d="M4 13 16 5l12 8v15H4z" fill="#e9e4d8"/><path d="M7 15h18v13H7z" fill="#27313f"/><path d="M7 15h18v2H7z" fill="#9aa5b1"/>
<path d="M12 19h8l2 4H10z" fill="#a9d3ee"/><rect x="9" y="22" width="14" height="4" rx="1" fill="#e8473f"/>
<path d="M10 26h3v2h-3zM19 26h3v2h-3z" fill="#10151c"/><path d="M10 23h2v1h-2zM20 23h2v1h-2z" fill="#ffd34d"/></svg>`;

const kart = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="5" fill="#3f8f4f"/>
<path d="M0 20h32v7a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5z" fill="#5b6472"/><path d="M3 25h6v2H3zM13 25h6v2h-6zM23 25h6v2h-6z" fill="#e9e4d8"/>
<circle cx="15" cy="8" r="4" fill="#ffd34d"/><path d="M14 8h5v2h-5z" fill="#27313f"/><path d="M12 12h6l2 5h-9z" fill="#3f6fd1"/>
<path d="M4 13h5l2 4h10l1-3h2l5 4v3H4z" fill="#e8473f"/><circle cx="9" cy="21" r="4" fill="#10151c"/><circle cx="24" cy="21" r="4" fill="#10151c"/>
<circle cx="9" cy="21" r="1.5" fill="#e9e4d8"/><circle cx="24" cy="21" r="1.5" fill="#e9e4d8"/></svg>`;

// The packages kept in one repository open with one password: the lock is on the token, which reads them all.
// Each game has a file and an id of its own there.
const box = (id, file) => ({"id":id,"url":"https://api.github.com/repos/ajccosta/hub-box/contents/"+file,"salt":"de5031e4c2bd8cb968c42374532aed42","head":"11AWFQFJQ0dFODT85rHdp1","sum":null,"secret":"5kpK1Nle039S2E6312cm1ritW7FfAQXlmNaw289Sk3dS973k24qejOC4eSr"});

export const PRIVATE = [
  inRooms({
    id: "garage", name: "Garage", category: "action", sub: "3d", icon: garage, lang: "",
    tagline: "Look over the cars and race up to seven others, on one screen or on many.",
    minPlayers: 1, maxPlayers: 8, invite: { join: /^[A-Z0-9]{5}$/i, net: /^(relay|pipe)$/ },
    rules: [
      "This game needs a password: ask whoever told you about it. You type it once on each device.",
      "It also needs a file of your own, which it asks for when it opens. The file stays on your device.",
      "On your own you can look around and race. With others in the room, the first player sets up the race.",
      "Up to eight can race, sharing screens, each on their own, or both. Players on one screen use the keyboard and controllers. A phone can be a controller too, with no password and no file.",
    ],
    pad: [
      { on: "move", steer: true, name: msg("Steer") }, { on: "a", name: msg("Go##kart") }, { on: "x", name: msg("Brake##kart") },
      { on: "l1", name: msg("Look back"), more: true }, { on: ["l2", "r2"], name: msg("Change gear"), more: true },
      { on: "start", name: msg("Pause##kart") },
    ],
    lock: box("d7510224", "package.bin"),
  }),
  inRooms({
    id: "kart", name: "Kart", category: "action", sub: "3d", icon: kart, lang: "",
    tagline: "Kart races for up to four, each on their own device.",
    minPlayers: 1, maxPlayers: 5,   // four karts, and a screen for players with only a controller
    controller: new URL("./kart/controller.html", import.meta.url).href,
    pad: [   // as in kart/pads.js
      { on: "move", steer: true, name: msg("Steer") }, { on: "a", name: msg("Go##kart") }, { on: ["b", "x"], name: msg("Brake##kart") },
      { on: ["l1", "l2"], name: msg("Item##kart") }, { on: ["r1", "r2"], name: msg("Hop and drift##kart"), show: "r1" },
      { on: "y", name: msg("Change view##kart"), more: true }, { on: "start", name: msg("Pause##kart") },
    ],
    rules: [
      "This game needs a password: ask whoever told you about it. You type it once on each device.",
      "It also needs your own cartridge file, which it asks for when it opens. The file stays on your device.",
      "Everyone opens the game on their own device, and presses something there to take a seat. Then the first player picks the race.",
      "A phone can be just a controller, with no password and no file: create the room on the computer, join it with the phone and choose Use as a controller. You look at the computer's screen. Four phones and a screen fit in one room.",
      "Beside each player in the room is what their device does. With a phone as the controller the computer is only the screen, so one person can play alone. To drive on the computer too, pick Plays here for it.",
    ],
    lock: box("6b1e93c8", "kart.bin"),
  }),
];
export const privateById = id => PRIVATE.find(g => g.id === id) || null;
