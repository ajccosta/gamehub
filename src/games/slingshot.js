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
import { group, screenDir, toBoard } from "./board.js";

export function slingshot(board, { pieces, fire, grab, pull, max, aim = 40, color = "#fff", dead = grab * .3 }) {
  const line = group(board.layer, `<line stroke="${color}" stroke-width="1.6" stroke-dasharray="3 2.4" stroke-linecap="round"/>`);
  let drag = null;
  let stick = null;   // a controller's aim: {id, x, y: the way it goes, power: 0..1}, kept until the flick
  // The piece a controller aims with, where it is now, if it may still be flicked.
  const aimed = () => stick && !drag && pieces().find(o => o.id === stick.id) || null;
  const flick = () => {
    if (aimed()) return { vx: stick.x * stick.power * max, vy: stick.y * stick.power * max };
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
      drag = { from: best, x: p.x, y: p.y }; stick = null;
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
    held: () => drag ? drag.from : aimed(),
    cancel() { drag = null; },
    // For a controller (flickPad below): takes aim, if it hasn't yet, and gives it to change, or null.
    stick() {
      const can = pieces();
      if (!can.length || drag) return null;
      if (!aimed()) {
        const up = screenDir(board, 0, -1), len = Math.hypot(up.x, up.y) || 1;
        stick = { id: can[can.length >> 1].id, x: up.x / len, y: up.y / len, power: stick ? stick.power : .5 };
      }
      return stick;
    },
    // The next piece (by 1 or -1) from the one aimed with.
    next(by) {
      const s = this.stick(), can = pieces();
      if (s) s.id = can[(can.findIndex(o => o.id === s.id) + by + can.length) % can.length].id;
    },
    shoot() {
      const v = aimed() && flick(), id = v && stick.id;
      if (!v) return false;
      stick = { ...stick, id: null };
      fire(id, v.vx, v.vy);
      return true;
    },
    // The screen's direction in the board's units, one long.
    dir(x, y) { const d = screenDir(board, x, y), len = Math.hypot(d.x, d.y) || 1; return { x: d.x / len, y: d.y / len }; },
    letGo() { stick = null; },
    // Redraws the aim line: from the piece the way it will go, as long as it is hard.
    draw() {
      const v = flick();
      line.style.display = v ? "" : "none";
      if (!v) return;
      const o = drag ? drag.from : aimed(), k = aim / max, l = line.firstChild;
      l.setAttribute("x1", o.x); l.setAttribute("y1", o.y);
      l.setAttribute("x2", o.x + v.vx * k); l.setAttribute("y2", o.y + v.vy * k);
    },
  };
}

// The controller's side of it, for a view's `pad`: the left stick points where the piece goes, the right one
// or the D-pad turns it finely and sets how hard, a button lets go. It stays as it is until then, on the
// aim line. `names` are the game's words: {aim, fine, fire, cancel, next?}, `next` only with several pieces.
const TURN = 1.1, FILL = .8, WEAK = .06;   // radians and shares of the power a second; the softest flick
export function flickPad(shot, names, more) {
  const to = (_, v) => { const s = shot() && shot().stick(), l = Math.hypot(v.x, v.y); if (s && l > .5) { const d = shot().dir(v.x / l, v.y / l); s.x = d.x; s.y = d.y; } };
  const fine = (_, v, { dt }) => {
    const s = shot() && shot().stick();
    if (!s) return;
    const a = v.x * TURN * dt, c = Math.cos(a), n = Math.sin(a), { x, y } = s;
    s.x = x * c - y * n; s.y = x * n + y * c;
    s.power = Math.max(WEAK, Math.min(1, s.power - v.y * FILL * dt));
  };
  const press = f => (_, on) => { if (on && shot()) f(shot()); };
  return {
    turns: true,
    controls: [
      { on: "lstick", name: names.aim, do: to },
      { on: "aim", name: names.fine, show: ["aim", "dpad"], do: fine },
      { on: "dpad", name: names.fine, more: true, do: fine },
      ...names.next ? [{ on: ["r1"], name: names.next, show: ["l1", "r1"], do: press(s => s.next(1)) }, { on: "l1", name: names.next, more: true, do: press(s => s.next(-1)) }] : [],
      { on: ["a", "r2"], name: names.fire, do: press(s => { if (!s.shoot()) s.stick(); }) },
      { on: "b", name: names.cancel, more: true, do: press(s => s.letGo()) },
    ],
    ...more,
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
