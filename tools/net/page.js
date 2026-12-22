// Runs in each page of tools/netlab.mjs before the hub does: puts delay, jitter and loss on what the page
// sends over WebRTC, and plays and records the hockey tables. ?delay=&jitter=&loss= in the page's address
// set the link one way, so opening these pages by hand works too.
(() => {
  const q = new URLSearchParams(location.search), delay = +q.get("delay") || 0, jitter = +q.get("jitter") || 0, loss = +q.get("loss") || 0;
  const real = RTCDataChannel.prototype.send, free = new WeakMap();
  RTCDataChannel.prototype.send = function (data) {
    if (!delay) return real.call(this, data);
    const now = performance.now(), copy = ArrayBuffer.isView(data) ? data.slice() : data;
    let at = now + delay - jitter * Math.log(1 - Math.random());
    if (this.maxRetransmits === 0) { if (Math.random() < loss) return; }
    else {   // a lost message is sent again after a while, and holds up the ones behind it
      for (let wait = Math.max(120, delay * 3); Math.random() < loss; wait *= 2) at += wait;
      at = Math.max(at, free.get(this) || 0);
      free.set(this, at);
    }
    // Timers fire a little late: aim early, then keep the order.
    setTimeout(() => { try { real.call(this, copy); } catch {} }, Math.max(0, at - now - .5));
  };

  const time = () => performance.timeOrigin + performance.now();
  const lab = window.lab = {
    frames: [], flicks: [], time,
    async host(gameId, seats = 0, settings = {}) {
      const { createGame, setSetting } = await import("/src/host.js"), { state } = await import("/src/state.js");
      createGame(gameId);
      for (const [k, v] of Object.entries(settings)) setSetting(k, v);
      return state.room.code;
    },
    async opened() { return (await import("/src/state.js")).state.hostOpened; },
    async join(code) { (await import("/src/client.js")).joinGame(code); },
    async seats() { const { state } = await import("/src/state.js"); return state.room ? state.room.seats.length : 0; },
    async start() { (await import("/src/host.js")).startGame(); },
    async state() { const { state } = await import("/src/state.js"); return JSON.stringify(state.room && state.room.game); },
    async fast() { const { state } = await import("/src/state.js"), { fastReady } = await import("/src/fast.js"); return [...state.conns.values(), state.hostConn].filter(Boolean).map(fastReady); },
    // Plays `side` like a person: strikes a puck on their half, seen a moment late, else guards; now and then
    // flicks to the side, to time how soon the paddle follows.
    async play(gameId, side) {
      const R = await import(`/src/games/${gameId}/rules.js`), { W, H, home } = R, h = home(side), wander = Math.random() * 9;
      const svg = document.querySelector(".ah-table"), layer = svg.firstElementChild;
      const kids = [...layer.children], [puckEl, m0, m1] = kids.slice(-3);
      const at = el => { const m = /translate\((\S+) (\S+)\)/.exec(el.getAttribute("transform") || ""); return m ? { x: +m[1], y: +m[2] } : { x: 0, y: 0 }; };
      const score = document.querySelector(".ah-score");
      const frame = () => {
        const s = [...score.querySelectorAll("b")].map(b => b.textContent);
        lab.frames.push({ t: time(), puck: at(puckEl), mal: [at(m0), at(m1)], score: side === 0 ? `${s[1]}:${s[0]}` : `${s[0]}:${s[1]}` });
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      const p = { x: h.x, y: h.y };
      let flick = 0, off = 0, next = performance.now() + 1500;
      setInterval(() => {
        const now = performance.now(), T = now / 1000 + wander, seen = lab.frames[lab.frames.length - 7];
        if (!seen) return;
        let x = h.x + W * .1 * Math.sin(T * 2.3), y = h.y + H * .03 * Math.sin(T * 3.7), k = .2;
        const b = seen.puck;
        if (side === 0 ? b.y > H / 2 : b.y < H / 2) {
          const dir = side === 0 ? 1 : -1;
          x = b.x + W * .03 * Math.sin(T * 5);
          y = (p.y - b.y) * dir > 0 ? b.y - dir * H * .02 : b.y + dir * H * .15;
        } else if (now > next) {
          next = now + 900 + Math.random() * 600;
          off = p.x > W / 2 ? -W * .25 : W * .25; flick = now + 200;
          lab.flicks.push({ t: time(), dx: off, dy: 0 });
          p.x += off;
        }
        if (now < flick) x = p.x;
        p.x += (x - p.x) * k; p.y += (y - p.y) * k;
        const c = layer.getScreenCTM(), s = new DOMPoint(p.x, p.y).matrixTransform(c);
        svg.dispatchEvent(new PointerEvent("pointermove", { clientX: s.x, clientY: s.y, bubbles: true }));
      }, 8);
    },
  };
})();
