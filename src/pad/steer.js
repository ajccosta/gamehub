// Steering with two keys, for the phone's page and Kart's: how far the wheel is turned after a touch of either. A quick
// tap is a small correction, holding turns it on to the lock, and letting go brings it back to the middle.
export const START = .3;                 // at once: past the dead middle of any stick (pads.js), or a tap would do nothing
export const LOCK = 350, BACK = 100;     // ms from there to the lock, and from the lock to the middle
const GROWS = Math.log(1 / START) / LOCK;

export function makeSteer() {
  const held = [];                       // -1 left, 1 right; the newer one last, and that one steers
  let x = 0;
  const drop = way => { const i = held.indexOf(way); if (i >= 0) held.splice(i, 1); };
  return {
    press(way) { drop(way); held.push(way); },
    release: drop,
    letGo() { held.length = 0; x = 0; },
    // `ms` later: where it is, -1 (left) to 1.
    step(ms) {
      const way = held.at(-1);
      if (way) x = way * Math.min(1, x * way < START ? START : x * way * Math.exp(GROWS * ms));
      else x = Math.sign(x) * Math.max(0, Math.abs(x) - ms / BACK);
      return x;
    },
    // Nothing changes until the next touch.
    get still() { return held.length ? x === held.at(-1) : !x; },
  };
}

// The same, going by itself: `turn(x)` hears where it is, some 60 times a second while it moves.
export function runSteer(turn) {
  const wheel = makeSteer();
  let timer = 0, at = 0;
  const next = () => {
    const now = performance.now();
    turn(wheel.step(now - at));
    at = now;
    if (wheel.still) { clearInterval(timer); timer = 0; }
  };
  const go = f => way => { if (timer) next(); f(way); at = performance.now(); timer ||= setInterval(next, 16); next(); };
  return {
    press: go(wheel.press), release: go(wheel.release),
    letGo() { clearInterval(timer); timer = 0; wheel.letGo(); turn(0); },
  };
}

// Whoever would rather have the stick says so once on their phone.
const KEY = "gh-phone-steer";
export const likesStick = () => { try { return localStorage.getItem(KEY) === "stick"; } catch { return false; } };
export const likeStick = yes => { try { localStorage.setItem(KEY, yes ? "stick" : "keys"); } catch {} };
