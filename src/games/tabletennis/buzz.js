// What the phone does in the hand, in one table: ms of vibration, or [on, off, on …], or what gives them for
// how fast the ball leaves (m/s). A page can't say how strong, only how long, and a motor needs some 20 to
// 40 ms to get going: anything shorter is lost in a swinging hand. An iPhone's browser can't at all.
export const BUZZ = {
  hit: v => Math.round(Math.min(80, 40 + 3.5 * v)),
  toss: 30,
  centre: 60,          // also shows the player that the phone may vibrate
  tick: 20, start: 120, end: [80, 60, 80], tap: 20,          // the guided recording's
};
export function buzz(what, v = 0) {
  const ms = BUZZ[what];
  try { return !!navigator.vibrate && navigator.vibrate(typeof ms === "function" ? ms(v) : ms); } catch { return false; }
}
