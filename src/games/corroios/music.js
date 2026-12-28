// Corroios' music: the song's four parts and when each one plays (src/music.js says what the entries mean).
// The gains bring the parts back to how loud they are beside each other in the whole song.
import { solo } from "./rules.js";

// Named this way it stays out of the copy kept for offline (src/offline.js): too big for everybody to fetch.
const file = name => new URL(name, import.meta.url).href;

export const MUSIC = {
  file: file("music.m4a"),
  artist: "lonz",
  bpm: 120, phrase: 4, first: "intro",
  parts: {
    intro: { bars: 8, gain: .488, every: 4, by: "build" },
    build: { bars: 8, gain: .904, every: 8 },
    main: { bars: 8, gain: .949 },
    quiet: { bars: 8, gain: .65 },
  },
  // The intro goes round until the first run starts and again once the game is over. Then the drums build
  // up to the main part, which quietens between rounds and while everybody at this device is out.
  want(g, { mine, now }) {
    if (g.done || g.round === 1 && now < g.startAt) return "intro";
    if (g.end || now < g.startAt) return solo(g) ? "intro" : "quiet";
    return mine.length && mine.every(i => g.p[i] && g.p[i].out) ? "quiet" : "main";
  },
};
