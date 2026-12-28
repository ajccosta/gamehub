import { test } from "node:test";
import assert from "node:assert/strict";
import { eyeOf, lens, STAND } from "../src/games/tabletennis/lens.js";
import { place } from "../src/games/tabletennis/rules.js";

const SCREENS = [[900, 600], [1280, 800], [1920, 1080], [375, 812], [450, 600], [640, 800]];
// All of the paddle, where hand.js can put the hand at the very most.
const reach = [];
for (const f of [-.6, -.3, 0, .6]) for (const r of [-.8, -.4, 0, .4, .8]) for (const u of [-.5, -.2, 0, .3, .7]) reach.push([f, r, u]);

test("the paddle is in the picture wherever the hand goes, on any screen", () => {
  for (const [w, h] of SCREENS) for (const side of [0, 1]) for (const hand of reach) {
    const at = place(side, hand), eye = eyeOf(side, lens(side, at, w, h, 0, 16));
    for (const [y, z] of [[0, 0], [.08, 0], [-.08, 0], [0, .08], [0, -.18]]) {
      const p = eye.see([at[0] * 100, (at[1] + y) * 100, (at[2] + z) * 100]);
      assert.ok(p && Math.abs(p.x) <= w / 2 + 1e-6 && Math.abs(p.y) <= h / 2 + 1e-6, `${w}x${h}, side ${side}, hand ${hand}`);
    }
  }
});

test("the picture opens at once, and closes in again little by little", () => {
  const near = place(0, [0, 0, 0]), far = place(0, [-.6, .8, 0]), [w, h] = SCREENS[0], usual = Math.min(w * STAND.wide, h * STAND.high);
  assert.equal(lens(0, near, w, h, 0, 16), usual, "as close as it gets while the hand is in the middle");
  let f = lens(0, far, w, h, usual, 16);
  assert.ok(f < usual * .97, "opened at once");
  const back = lens(0, near, w, h, f, 16);
  assert.ok(back > f && back < f + (usual - f) * .1);
  for (let i = 0; i < 200; i++) f = lens(0, near, w, h, f, 16);
  assert.ok(Math.abs(f - usual) < 1);
});
