// Taps made before the hub's code is here. The page shows long before that on a slow line, and its buttons do nothing
// until main.js has wired them. This small plain script comes first: it keeps the last tap (or Enter in a box), marks
// what was tapped as busy, and main.js has it done when it calls `earlyTaps.replay()`. It works for any button in
// index.html, with nothing to add for a new one.
(() => {
  const KINDS = {
    click: { on: e => e.target.closest("button"), again: b => b.click() },
    keydown: { on: e => e.key === "Enter" && e.target.closest("input"),
      again: box => box.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })) },
  };
  let held = null;   // {on, again}
  const drop = () => { if (held) held.on.removeAttribute("aria-busy"); held = null; };
  function hold(e) {
    const kind = KINDS[e.type], on = kind.on(e);
    if (!on) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    drop();
    held = { on, again: kind.again };
    on.setAttribute("aria-busy", "true");
  }
  for (const type in KINDS) addEventListener(type, hold, true);
  window.earlyTaps = {
    // From now on taps go straight to the buttons. The one kept is done if what was tapped is still on screen and
    // `wanted(element)` agrees.
    replay(wanted = () => true) {
      for (const type in KINDS) removeEventListener(type, hold, true);
      const tap = held;
      drop();
      if (tap && tap.on.isConnected && tap.on.getClientRects().length && wanted(tap.on)) tap.again(tap.on);
    },
  };
})();
