// Whose instructions a game shows: the keyboard's (or the mouse's, or a finger's), the controllers', or both when
// two people play side by side. No page here: pad.js tells it what was touched and when, and asks what to show.
//
// What's touched is shown at once. What was shown before goes only once it has been left alone for a while: a short
// one (SOON) for somebody changing from one to the other. Two people taking turns look the same at first, so with
// several people playing here, or once the two have alternated, it's a long one (LONG), and a pause in the game
// doesn't count towards it.
export const HANDS = "hands";                    // the keyboard, mouse and touch, as one device; the others are controllers
export const SOON = 4000, LONG = 120000;         // ms left alone before its instructions go: one person, two people
export const TURNS = 3, APART = 400;             // changes that make two people of it, counting one every so many ms

export function makeUsing() {
  let used = new Map(), last = null, turns = 0, counted = -Infinity, people = 1;
  const shared = () => used.size > 1 && (people > 1 || turns >= TURNS);
  function tidy(t) {
    // Left alone: since the others went on without it, for two people; since then, for one.
    const latest = used.get(last), until = shared() ? latest : t, wait = shared() ? LONG : SOON;
    for (const [who, at] of [...used]) if (who !== last && until - at > wait) used.delete(who);
    if (used.size < 2) turns = 0;
  }
  function touch(who, t) {
    if (last !== null && who !== last && t - counted >= APART) { turns++; counted = t; }
    last = who;
    used.set(who, t);
    tidy(t);
  }
  return {
    // A game starts: who has something in hand already (HANDS or a controller's index).
    begin(t, holding = []) { used = new Map(); last = null; turns = 0; counted = -Infinity; for (const who of holding) { used.set(who, t); last = who; } },
    // How many people play on this screen.
    set people(n) { people = n; },
    touch,
    // The keyboard, mouse or a finger was used in a game -> whether the controllers' highlight and all they hold
    // give way. `playing`: with nothing open over the game. Never then: somebody else may be holding them.
    handsUsed(t, playing) { touch(HANDS, t); return !playing && !shared(); },
    // A controller that's gone takes its instructions along.
    drop(who) { used.delete(who); if (last === who) last = [...used.keys()].pop() ?? null; if (used.size < 2) turns = 0; },
    // -> {hands, pads}: whether to show the keyboard's, and the controllers whose to show, in the order they're plugged in.
    shown(t) {
      if (last !== null) tidy(t);
      const pads = [...used.keys()].filter(who => who !== HANDS).sort((a, b) => a - b);
      return { hands: used.has(HANDS) || !pads.length, pads };
    },
  };
}
