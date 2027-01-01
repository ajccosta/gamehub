// Each player's hidden cards on a screen of their own. A device with several players, or one everybody looks at,
// can't show them; a phone that joined it as a controller (src/pad/phones.js) can. The first phone is then the first
// player's here, the second the second's and so on, and in a game with `hands` (games/index.js) it draws the game as
// that player sees it, while this screen draws it as somebody watching would.
// A player in the room from a device of their own can be a controller of this screen too (controllers.js): their seat then
// plays here, and in a game with `hands` their device keeps their cards.
// Only the meeting point: ui.js says what's played, phones.js which phones there are, and neither brings the other.
import { TOKEN } from "./utils.js";

let phones = null, screen = null;
export const setPhones = p => { phones = p; };   // {numbers() of the phones here, show(), live(seat, data)}
// {now() -> what's played or null, redraw(), act(seat, action), live(seat, data), nameOf(a device), players() -> who else in the room can be a
// controller of this screen: [{owner: their device, name, pad: whether they are one, turn(on)}]}
export const setScreen = s => { screen = s; };
export const onScreen = () => screen;

export const phoneNumbers = () => phones ? phones.numbers() : [];
// Whether a game can be played from a controller of somebody else's screen: not when it draws one player per device
// and has no cards to put on theirs.
export const canPad = game => !game.onePerDevice || !!game.hands;
// Of the seats that play here: one whose player holds a device of their own. On that device it's simply theirs.
export const elsewhere = seat => !!seat.pad && seat.ctrl !== TOKEN;
// The players on this device who aren't computers, in their order at the table.
export const playersHere = (seats, mine) => mine.filter(i => seats[i] && !seats[i].ai && !elsewhere(seats[i]));
// By number and not by order, so that a phone that goes never moves another to somebody else's cards.
export const seatOf = (number, seats, mine) => playersHere(seats, mine)[number - 1] ?? -1;

// The seats this screen draws the game for: those here without a phone. A game with a device per player can only draw
// it for one, whoever's turn it is if several are left.
export function seatsShown(game, seats, mine, turn = -1, numbers = phoneNumbers()) {
  if (!game.hands) return mine;
  const held = [...numbers.map(n => seatOf(n, seats, mine)), ...mine.filter(i => seats[i] && elsewhere(seats[i]))];
  if (!held.length) return mine;
  if (game.hidesOwn) return [];   // what one player may see here is what another here may not
  const left = mine.filter(i => !held.includes(i));
  return game.onePerDevice && left.length > 1 ? [left.includes(turn) ? turn : left[0]] : left;
}
// Whether `n` players fit on this device in a game with a device per player: all but one need a phone, and all of them
// where each sees what the others may not (`hidesOwn`).
export const fitHere = (game, n, numbers = phoneNumbers()) => !game.onePerDevice || n < 2 || !!game.hands && n - numbers.filter(k => k <= n).length < (game.hidesOwn ? 1 : 2);

export const showHands = () => { if (phones) phones.show(); };
export const tellHands = (seat, data) => { if (phones) phones.live(seat, data); };
export const phonesChanged = () => { if (screen) screen.redraw(); };
