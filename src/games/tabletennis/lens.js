// How a player sees the table on the big screen: from behind their end, far enough back that their paddle is in the
// picture wherever they carry it. The picture is as close as it can be for the reach people nearly always play in, and
// opens up for as long as the paddle goes past that.
import { TABLE } from "./physics.js";
import { dirOf } from "./rules.js";
import { camera } from "../pool/eye.js";

const CM = 100;
// back, up: m behind the table's end and above it; pitch: radians down; wide, high: `f` for each px of the picture
export const STAND = { back: 3.4, up: 1.4, pitch: .34, wide: 1.8, high: 2 };
const AROUND = [[.1, .12], [-.1, .12], [.1, -.2], [-.1, -.2]];     // m from the paddle's middle, across and up: all of it, however it's held
const AGAIN = 350;                                               // ms in which it comes most of the way back

export const eyeOf = (side, f) => camera({ x: -dirOf(side) * (TABLE.L / 2 + STAND.back) * CM, y: 0, z: STAND.up * CM, heading: side ? Math.PI : 0, pitch: STAND.pitch, f });
// The most `f` may be for the paddle at `at` to be in a picture w by h.
export function room(side, at, w, h) {
  const eye = eyeOf(side, 1);
  return Math.min(...AROUND.map(([y, z]) => {
    const p = eye.see([at[0] * CM, (at[1] + y) * CM, (at[2] + z) * CM]);
    return p ? Math.min(w / 2 / Math.abs(p.x), h / 2 / Math.abs(p.y)) : Infinity;
  }));
}
// `f` for this frame; `was` the last one's in the same picture, or 0.
export function lens(side, at, w, h, was, ms) {
  const f = Math.min(w * STAND.wide, h * STAND.high), eased = was ? was + (f - was) * (1 - Math.exp(-ms / AGAIN)) : f;
  return Math.min(f, eased, room(side, at, w, h));
}
