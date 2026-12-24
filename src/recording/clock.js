// The first script of replay.html, before anything else runs: takes the page's time in hand. Date,
// performance.now, timers, animation frames and CSS animations all follow a clock that only moves when
// the player (stage.js) says so, and as fast as it likes. That's how any game's view, written without a
// thought for it, can be paused, sped up, or drawn frame by frame for a video.
// A classic script: modules would run too late.
(() => {
  const RealDate = Date, realFrame = requestAnimationFrame.bind(window), realNow = performance.now.bind(performance);
  let wall = RealDate.now(), run = 0;       // what Date.now() says; ms gone by, for everything else
  let ids = 1, timers = new Map(), frames = new Map();
  const report = e => { if (clock.onerror) clock.onerror(e); else console.error(e); };
  const call = (f, ...args) => { try { f(...args); } catch (e) { report(e); } };

  window.Date = class Date extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(wall); }
    static now() { return Math.round(wall); }
  };
  performance.now = () => run;
  const timer = again => (f, ms = 0, ...args) => {
    const id = ids++;
    ms = Math.max(again ? 4 : 0, Number(ms) || 0);
    if (typeof f === "function") timers.set(id, { at: run + ms, f, args, every: again ? ms : null });
    return id;
  };
  window.setTimeout = timer(false);
  window.setInterval = timer(true);
  window.clearTimeout = window.clearInterval = id => { timers.delete(id); };
  window.requestAnimationFrame = f => { frames.set(ids, f); return ids++; };
  window.cancelAnimationFrame = id => { frames.delete(id); };
  // A recording is silent, and leaves nothing behind.
  window.AudioContext = window.webkitAudioContext = undefined;
  if (navigator.vibrate) navigator.vibrate = () => false;
  try { Storage.prototype.setItem = () => {}; } catch {}

  // Lets what a callback set going (await sleep(…)) get to its next wait.
  const settle = async () => { for (let i = 0; i < 6; i++) await null; };
  const began = new WeakMap();
  // CSS animations and transitions, each as far as it would be by now.
  function animate() {
    let moving = false;
    for (const a of document.getAnimations()) {
      if (a.playState === "finished") continue;
      if (!began.has(a)) { began.set(a, run); a.pause(); }
      const at = run - began.get(a), end = a.effect ? a.effect.getComputedTiming().endTime : 0;
      try { if (at >= end) a.finish(); else a.currentTime = at; } catch {}
      moving = true;
    }
    return moving;
  }

  const clock = window.clock = {
    onerror: null,
    realNow, realFrame,
    get wall() { return wall; },
    set wall(at) { wall = at; },
    // Moves on `ms`, running the timers that come due, each at its own time.
    async pass(ms) {
      for (const end = run + ms; ;) {
        let id = 0, due = null;
        for (const [i, x] of timers) if (x.at <= end && (!due || x.at < due.at)) { id = i; due = x; }
        const to = due ? Math.max(run, due.at) : end;
        wall += to - run; run = to;
        if (!due) break;
        if (due.every === null) timers.delete(id); else due.at = run + due.every;
        call(due.f, ...due.args);
        await settle();
      }
    },
    // One frame of the screen. True while a CSS animation is under way.
    async frame() {
      const now = frames;
      frames = new Map();
      for (const f of now.values()) call(f, run);
      await settle();
      return animate();
    },
    // Forgets what the last view left running.
    clear() { timers.clear(); frames.clear(); },
  };
  addEventListener("error", e => report(e.error || e.message));
  addEventListener("unhandledrejection", e => report(e.reason));
})();
