// Minhocas' camera: keeps whatever is going on in view, until the player drags (one finger or the
// mouse), pinches or turns the wheel to look round; follow() goes back to it.
import { W, H } from "./land.js";

const MIN = .25, MAX = 3, SKY = 700, WIDE = .8;
// front: the <svg> that takes the pointer   svgs, canvas: what the camera moves
// grab(x, y): asked about each press (map units): a function to give the pointer's moves to, or null
// tap(x, y): a press that didn't move
export function look(front, svgs, canvas, { grab, tap }) {
  const c = { x: W / 2, y: H / 2, s: 0 };
  let follow = true, jolt = 0, view = "", kept = null, own = false;   // own: the player has moved a wide shot, so it's left to them
  const size = () => [front.clientWidth || 300, front.clientHeight || 300];
  // A phone sees a third of the land, a big screen most of it.
  const usual = () => { const [w, h] = size(); return Math.max(.75, Math.min(1.7, w / 1000, h / 480)); };
  const clamp = () => {
    const [w, h] = size(), hw = w / 2 / c.s, hh = h / 2 / c.s, low = H + 30, side = kept ? 600 : 100;   // closing in, it goes after what flew off the land
    c.x = hw * 2 > W + side * 2 ? W / 2 : Math.max(hw - side, Math.min(W + side - hw, c.x));
    c.y = hh * 2 > low + SKY ? low - hh : Math.max(hh - SKY, Math.min(low - hh, c.y));
  };
  function apply() {
    clamp();
    const [w, h] = size(), j = jolt > .3 ? jolt : 0, x = c.x - w / 2 / c.s + (Math.random() - .5) * j, y = c.y - h / 2 / c.s + (Math.random() - .5) * j;
    const next = `${x} ${y} ${w / c.s} ${h / c.s}`;
    if (next === view) return;
    view = next;
    for (const s of svgs) s.setAttribute("viewBox", next);
    canvas.style.transform = `scale(${c.s}) translate(${-x}px,${-y}px)`;
  }
  // Through the SVG's own transform, so it holds when the hub has turned the screen toward a player.
  const toMap = (px, py) => { const m = front.getScreenCTM().inverse(); return [m.a * px + m.c * py + m.e, m.b * px + m.d * py + m.f]; };
  // Looking round during a wide shot, or on the way back from one, ends it.
  const take = () => { if (kept && kept.wide) { kept = null; own = true; } };
  function zoomAt(mx, my, f) {
    take();
    const s = Math.max(MIN, Math.min(MAX, c.s * f));
    c.x = mx - (mx - c.x) * c.s / s; c.y = my - (my - c.y) * c.s / s; c.s = s;
    apply();
  }

  const pts = new Map();
  let start = null, moved = false, held = null;
  front.addEventListener("pointerdown", e => {
    if (e.button) return;
    front.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { start = [e.clientX, e.clientY]; moved = false; held = grab(...toMap(...start)); }
    else { moved = true; held = null; }
  });
  front.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    const was = pts.get(e.pointerId), now = [e.clientX, e.clientY];
    if (!moved && Math.hypot(now[0] - start[0], now[1] - start[1]) < 7) return;
    moved = true;
    pts.set(e.pointerId, now);
    if (held) return held(...toMap(...now));
    take();
    follow = false;
    const a = toMap(...was), b = toMap(...now), k = pts.size === 1 ? 1 : .5;
    c.x -= (b[0] - a[0]) * k; c.y -= (b[1] - a[1]) * k;
    apply();
    if (pts.size === 2) {
      const o = [...pts].find(([id]) => id !== e.pointerId)[1], d0 = Math.hypot(was[0] - o[0], was[1] - o[1]), d1 = Math.hypot(now[0] - o[0], now[1] - o[1]);
      if (d0 > 0) zoomAt(...toMap((now[0] + o[0]) / 2, (now[1] + o[1]) / 2), d1 / d0);
    }
  });
  for (const t of ["pointerup", "pointercancel"]) front.addEventListener(t, e => {
    if (!pts.delete(e.pointerId)) return;
    if (t === "pointerup" && !pts.size && !moved) tap(...toMap(e.clientX, e.clientY));
    if (!pts.size) held = null;
  });
  front.addEventListener("wheel", e => { e.preventDefault(); zoomAt(...toMap(e.clientX, e.clientY), Math.exp(-e.deltaY * .0015)); }, { passive: false });

  return {
    follow() { follow = true; if (kept) kept.follow = true; },
    scale: () => c.s,
    // Whether what's this far to the side of the middle is in the picture.
    reaches: n => front.clientWidth / 2 / c.s >= n,
    zoom(f) { zoomAt(c.x, c.y, f); },
    shake(n) { jolt = Math.max(jolt, n); },
    // Each frame: toward `at` ([x, y], or null to stay), dt ms on (Infinity: there at once). With `close`,
    // so many times the usual size, whatever the player had chosen, which is back once it's left out; or,
    // for a wide shot, [width, height] to have in the picture: always further out than it was, and coming
    // back from it takes a moment.
    move(at, dt, close = 0) {
      if (!c.s) { c.s = usual(); if (at) [c.x, c.y] = at; }
      jolt *= Math.exp(-dt / 90);
      const wide = Array.isArray(close), ease = 1 - Math.exp(-dt / 220);
      if (!close) own = false;
      if (close && !(wide && own)) {
        // Straight from a wide shot into a close one: what the player had chosen is still the one before.
        kept = kept ? { ...kept, wide } : { s: c.s, follow, wide };
        follow = true;
        const [w, h] = size(), s = wide ? Math.max(MIN, Math.min(w / close[0], h / close[1], Math.min(kept.s, usual()) * WIDE)) : Math.min(MAX, usual() * close);
        c.s += (s - c.s) * ease;
      } else if (kept && kept.wide && Math.abs(kept.s / c.s - 1) > .01) {
        c.s += (kept.s - c.s) * ease;
        follow = kept.follow;
      } else if (kept) { c.s = kept.s; follow = kept.follow; kept = null; if (at) [c.x, c.y] = at; }
      if (follow && at) { const k = 1 - Math.exp(-dt / 170); c.x += (at[0] - c.x) * k; c.y += (at[1] - c.y) * k; }
      apply();
    },
  };
}
