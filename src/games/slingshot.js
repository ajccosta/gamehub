// Pull back and let go: the flick shared by the games where you shoot a piece across a table (Button
// Soccer's discs, Mini Golf's ball), and the replay of the roll that follows.
//
// slingshot(board, opts) listens on the board (../board.js) for a press near one of the pieces that may
// be flicked now, follows the pull and, let go, calls fire(id, vx, vy): away from where the pointer was
// pulled to, harder the further. Its aim line shows where it goes and how hard.
//   opts.pieces() -> [{id, x, y}]  what this device may flick now (none when it isn't its turn)
//   opts.fire(id, vx, vy)           the flick, at most `max` fast
//   opts.grab, pull, max, aim, color: how near a press picks a piece, speed per unit pulled back,
//     the fastest flick, the aim line's length at full power and its colour
import { group, toBoard } from "./board.js";

export function slingshot(board, { pieces, fire, grab, pull, max, aim = 40, color = "#fff", dead = grab * .3 }) {
  const line = group(board.layer, `<line stroke="${color}" stroke-width="1.6" stroke-dasharray="3 2.4" stroke-linecap="round"/>`);
  let drag = null;
  const flick = () => {
    if (!drag) return null;
    const dx = drag.from.x - drag.x, dy = drag.from.y - drag.y, len = Math.sqrt(dx * dx + dy * dy);
    if (len < dead) return null;
    const speed = Math.min(len * pull, max);
    return { vx: dx / len * speed, vy: dy / len * speed };
  };
  function pointer(e) {
    const can = pieces();
    if (!can.length) { drag = null; return; }
    const p = toBoard(board, e);
    if (!p) return;
    if (e.type === "pointerdown") {
      let best = null, bd = grab;
      for (const o of can) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd) { best = o; bd = d; } }
      if (!best) return;
      e.preventDefault();
      board.svg.setPointerCapture(e.pointerId);
      drag = { from: best, x: p.x, y: p.y };
    } else if (!drag) return;
    else if (e.type === "pointermove") { drag.x = p.x; drag.y = p.y; }
    else {
      const v = flick(), id = drag.from.id;
      drag = null;
      if (e.type === "pointerup" && v) fire(id, v.vx, v.vy);
    }
  }
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) board.svg.addEventListener(type, pointer);
  return {
    line,
    // The piece being pulled back ({id, x, y}), or null.
    held: () => drag && drag.from,
    cancel() { drag = null; },
    // Redraws the aim line: from the piece the way it will go, as long as it is hard.
    draw() {
      const v = flick();
      line.style.display = v ? "" : "none";
      if (!v) return;
      const o = drag.from, k = aim / max, l = line.firstChild;
      l.setAttribute("x1", o.x); l.setAttribute("y1", o.y);
      l.setAttribute("x2", o.x + v.vx * k); l.setAttribute("y2", o.y + v.vy * k);
    },
  };
}

// A roll to show again frame by frame. run(each) rolls, calling each(frame) at every step and returning
// how many ms it took; every `every`-th step is kept. at(now) is the frame to show at `now`, or null once
// the roll is over.
export function replay(run, { every = 4, dt, start }) {
  const frames = [];
  let n = 0;
  const ms = run(f => { if (n++ % every === 0) frames.push(f()); });
  return { frames, ms, start, at: now => frames[Math.floor((now - start) / (every * dt))] || null };
}
