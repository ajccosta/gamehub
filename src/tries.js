// Things to try, on the home page. Ours are one table here, so another is one new entry, and they show
// without any server. The rest are players' feedback the hub's owner approved (relay/shown.cjs), which join
// them when the server answers. tries-box.js draws them; which ones were tried is kept on this device.
import { store } from "./utils.js";
import { msg } from "./i18n.js";
import { readShown } from "./feedback-rules.js";

// Pictures on a 24×24 grid.
const pic = shapes => `<svg viewBox="0 0 24 24" aria-hidden="true">${shapes}</svg>`;
const BLUE = "#5a6b94", PALE = "#f4f6fb", GREEN = "#2fa36b", RED = "#e0564a", GOLD = "#f2b417";
const face = (x, c) => `<circle cx="${x}" cy="8" r="4" fill="${c}"/><path d="M${x - 6} 21c0-5 2-8 6-8s6 3 6 8z" fill="${c}"/>`;
const ART = {
  cards: pic(`<rect x="1" y="3" width="10" height="18" rx="2" fill="${BLUE}"/><rect x="3" y="6" width="6" height="9" rx="1" fill="${PALE}"/><path d="M6 8l2 2.5L6 13l-2-2.5z" fill="${RED}"/>
    <rect x="13" y="3" width="10" height="18" rx="2" fill="${BLUE}"/><rect x="15" y="6" width="6" height="9" rx="1" fill="${PALE}"/><circle cx="18" cy="10.5" r="2" fill="${GREEN}"/>`),
  sound: pic(`<rect x="1" y="3" width="9" height="18" rx="2" fill="${BLUE}"/><rect x="3" y="6" width="5" height="10" fill="${PALE}"/>
    <path d="M13 9c1.6 2 1.6 4 0 6M16.5 6.5c3 3.5 3 7.5 0 11M20 4c4.2 5 4.2 11 0 16" fill="none" stroke="${GOLD}" stroke-width="2.2" stroke-linecap="round"/>`),
  offline: pic(`<path d="M6 19a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8z" fill="${BLUE}"/><path d="M4 21L20 4" stroke="${PALE}" stroke-width="5"/><path d="M4 21L20 4" stroke="${RED}" stroke-width="2.6" stroke-linecap="round"/>`),
  friends: pic(face(7, BLUE) + face(17, GREEN)),
  said: pic(`<path d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-5 5v-5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="${BLUE}"/><path d="M6 8h12M6 12h8" stroke="${PALE}" stroke-width="2" stroke-linecap="round"/>`),
};
export const SAID = ART.said;   // a player's note that isn't about a game

// `id` is what a tried note is remembered by and what feedback about it names, so it never changes.
export const TRIES = [
  { id: "hidden-hands", icon: ART.cards, title: msg("Hidden hands"),
    text: msg("Play Sueca or Avelar with two people here and pair a phone for each: “Use a phone as a controller”, in the room. Does each phone show only its own player's cards?") },
  { id: "pair-by-sound", icon: ART.sound, title: msg("Pair by sound"),
    text: msg("The host opens “Play nearby” in the room and taps “Pair by sound”. Then a friend beside them, on the same Wi-Fi, taps “Listen” on the home page. Try it with an iPhone as the host too.") },
  { id: "no-internet", icon: ART.offline, title: msg("Playing without internet"),
    text: msg("Open Game Hub once online, switch the internet off and open it again. Then link two devices on the same Wi-Fi or phone hotspot with “Play nearby”.") },
  { id: "friends", icon: ART.friends, title: msg("Friends online"),
    text: msg("Two people sign in with Google, each on their own device, and add each other in “Friends”. Can you both see who's online?") },
];

// The server's answer -> the notes in it that are right, whatever else it holds.
export function readNotes(answer, known) {
  const ids = new Set(TRIES.map(n => n.id)), out = [];
  for (const v of Array.isArray(answer) ? answer.slice(0, 100) : []) {
    const n = readShown(v, known);
    if (!n || ids.has(n.id)) continue;
    ids.add(n.id);
    out.push(n);
  }
  return out;
}

const KEY = "gh-tried", MOST = 300;   // ids remembered; the oldest go first
const readTried = () => { try { const l = JSON.parse(store.get(KEY)); return Array.isArray(l) ? l.filter(id => typeof id === "string") : []; } catch { return []; } };
let tried = readTried();
export const isTried = id => tried.includes(id);
export function setTried(id, on) {
  tried = readTried().filter(x => x !== id);   // another tab may have added some
  if (on) tried.push(id);
  tried = tried.slice(-MOST);
  store.set(KEY, JSON.stringify(tried));
}
