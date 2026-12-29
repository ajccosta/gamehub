// The mouse a controller has: it moves over and presses things on the page with the same events a mouse gives, so
// dragging, previews and press-and-hold work as they are, in every game. `hand` is the one there is.
const ID = 990;

// Pages hold on to a pointer while it drags (setPointerCapture), which the browser refuses for one it doesn't
// know. Ours is kept here instead; every other pointer goes on to the browser.
let held = null;
if (typeof Element !== "undefined" && Element.prototype && Element.prototype.setPointerCapture) {
  const P = Element.prototype, { setPointerCapture: set, releasePointerCapture: free, hasPointerCapture: has } = P;
  P.setPointerCapture = function (id) { if (id !== ID) return set.call(this, id); held = this; };
  P.releasePointerCapture = function (id) { if (id !== ID) return free.call(this, id); if (held === this) letLoose(); };
  P.hasPointerCapture = function (id) { return id === ID ? held === this : has.call(this, id); };
}
function letLoose() {
  const e = held;
  held = null;
  if (e) e.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: ID, bubbles: true }));
}

const chain = e => { const all = []; for (; e; e = e.parentElement) all.push(e); return all; };

export function makeHand() {
  let over = null, down = null, x = 0, y = 0;
  const give = (to, type, more = {}) => {
    const pointer = type.startsWith("pointer"), quiet = /enter|leave/.test(type);
    const o = { bubbles: !quiet, cancelable: !quiet, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y,
      button: 0, buttons: down ? 1 : 0, detail: type === "click" ? 1 : 0, ...more };
    return to.dispatchEvent(pointer ? new PointerEvent(type, { ...o, pointerId: ID, pointerType: "mouse", isPrimary: true, pressure: down ? .5 : 0, width: 1, height: 1 }) : new MouseEvent(type, o));
  };
  const both = (to, kind, more) => { const ok = give(to, "pointer" + kind, more); if (ok || kind !== "down") give(to, "mouse" + kind, more); };
  // What's under the point, as the page sees it.
  const under = () => document.elementFromPoint(x, y) || document.body;
  function enter(to) {
    if (to === over) return;
    const old = over && over.isConnected ? over : null, was = new Set(chain(old)), is = new Set(chain(to));
    over = to;
    if (old) { both(old, "out", { relatedTarget: to, button: -1 }); for (const e of was) if (!is.has(e)) both(e, "leave", { button: -1 }); }
    if (to) { both(to, "over", { relatedTarget: old, button: -1 }); for (const e of [...is].reverse()) if (!was.has(e)) both(e, "enter", { button: -1 }); }
  }
  return {
    get x() { return x; }, get y() { return y; }, get pressing() { return !!down; },
    // To a point, over `on` when that is known better than by looking.
    move(nx, ny, on = null) {
      const same = nx === x && ny === y;
      x = nx; y = ny;
      const at = on || under();
      if (!held) enter(at);
      if (!same || on) both(held || at, "move", { button: -1 });
    },
    press(on = null) {
      if (down) return;
      const at = on || under();
      enter(at);
      down = at;
      // As a mouse does: a tap away from what's being written ends the writing. Anything else keeps the focus: it may
      // be a board somebody is playing on with the keyboard, who would let go of every key.
      const now = document.activeElement;
      if (now && !now.contains(at) && (now.isContentEditable || now.matches("input, textarea, select"))) now.blur();
      both(at, "down", { detail: 1 });
    },
    // `click`: whether letting go counts as a click (when it's still on what it pressed).
    release(click = true, on = null) {
      if (!down) return;
      const from = down, at = on && on.isConnected ? on : under();
      down = null;
      const to = held || (at.isConnected ? at : document.body);
      both(to, "up", { detail: 1 });
      if (held) letLoose();
      if (!click) return;
      const one = chain(from).find(e => e.contains(at));
      if (one && from.isConnected) give(one, "click");
    },
    cancel() { if (down) { const to = held || down; down = null; give(to, "pointercancel"); if (held) letLoose(); } },
    away() { enter(null); },
    wheel(dy) { under().dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, deltaY: dy })); },
  };
}
export const hand = makeHand();
