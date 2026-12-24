import { test } from "node:test";
import assert from "node:assert/strict";
import { camera, hull, outside, path } from "../src/games/space.js";
import { boxSides, parlour } from "../src/games/parlour.js";

const cam = camera({ x: 10, y: -20, z: 170, heading: .3, pitch: .2, f: 500 });

test("the camera: what's ahead is in the middle, further is smaller, behind isn't seen", () => {
  const flat = camera({ x: 0, y: 0, z: 100, heading: 0, pitch: 0, f: 500 });
  const m = flat.see([200, 0, 100]);
  assert.ok(Math.abs(m.x) < 1e-9 && Math.abs(m.y) < 1e-9 && m.k === 2.5 && m.far === 200);
  const p = flat.see([200, 10, 110]);
  assert.ok(p.x === 25 && p.y === -25, "right is right and up is up");
  assert.equal(flat.see([-200, 0, 100]), null);
});

test("from the picture back to a wall and the floor", () => {
  const w = cam.see([300, 40, 150]), on = cam.wall(w.x, w.y, 300);
  assert.ok(Math.abs(on.y - 40) < 1e-6 && Math.abs(on.z - 150) < 1e-6);
  const f = cam.see([200, 30, 0]), at = cam.ground(f.x, f.y);
  assert.ok(Math.abs(at.x - 200) < 1e-6 && Math.abs(at.y - 30) < 1e-6);
});

test("a polygon that passes behind the eye is cut, not turned inside out", () => {
  const pts = cam.clip([[-500, -500, 0], [500, -500, 0], [500, 500, 0], [-500, 500, 0]]);
  assert.ok(pts.length >= 3 && pts.every(p => p.far >= 6 - 1e-9));
  assert.match(path(pts), /^M[-\d. L]+Z$/);
});

test("the hull keeps only the outline", () => {
  const h = hull([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 2, y: 2 }]);
  assert.equal(h.length, 4);
});

test("a parlour is faces with points and a fill, and its sides point out of it", () => {
  const box = [0, -200, 300, 200];
  for (const s of boxSides(box, 0)) assert.ok(outside({ x: 150, y: 0 }, { at: s.a, n: s.n }) < 0);
  const faces = parlour({ box, height: 260, panel: 90 });
  assert.ok(faces.length > 5);
  for (const f of faces) assert.ok(f.points.length > 1 && f.points.every(p => p.length === 3 && p.every(Number.isFinite)) && (f.fill || f.line));
});
