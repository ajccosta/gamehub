// Messages that need a game whose code isn't here yet wait for it, and those after them wait their turn. A room is
// the whole of what's going on, so when a newer one comes the ones waiting before it are dropped.
//
// `needs(msg)`: whether it has to wait. `wait(msg)` -> whether to go on after it; when not, the rest is dropped and
// `gone()` called. `handle(msg)` gets each in order.
export function inTurn({ needs, wait, handle, gone }) {
  let queue = [], turn = 0;
  async function run() {
    const me = ++turn;
    while (queue.length) {
      if (needs(queue[0])) {
        const ok = await wait(queue[0]);
        if (me !== turn) return;
        if (!ok) { queue = []; gone(); return; }
      } else handle(queue.shift());
    }
  }
  return msg => {
    if (!queue.length && !needs(msg)) { handle(msg); return; }
    const whole = msg.t === "room";
    if (whole) queue = [];
    queue.push(msg);
    if (whole) run();
  };
}
