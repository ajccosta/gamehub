// The phone's own vibration: a short one when a key goes down, a lighter one when it comes up, and the game's. Off with
// "Controller vibration" (prefs.js), on the screen or on this phone. iPhones have none.
const DOWN = 12, UP = 5;                 // ms

let until = 0, allowed = true;
const here = () => { try { return JSON.parse(localStorage.getItem("gh-prefs") || "{}").rumble !== false; } catch { return true; } };
export const allowBuzz = yes => { allowed = yes; };
const buzz = ms => { if (allowed && here()) try { navigator.vibrate?.(ms); } catch {} };
// A new vibration ends the one before, so a key's doesn't cut a crash short.
export const tick = down => { if (performance.now() >= until) buzz(down ? DOWN : UP); };
export const shakeFor = ms => { until = performance.now() + ms; buzz(ms); };
