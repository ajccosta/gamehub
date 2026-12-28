// Choosing with a controller: a highlight that goes from one thing to the next among those that can be chosen
// right now, wherever the page is. It finds them by itself: buttons, lists, links and boxes, and whatever a game
// shows the pointing hand over (`cursor: pointer`), which is how a mouse tells too. So a game that can be
// played with a mouse needs nothing here; one that shows its choices some other way names them (`pad.pick`).
const FIELDS = ["button", "select", "input", "textarea", "a[href]", "summary", '[role="button"]', '[contenteditable="true"]'].join();
const ART = new Set(["path", "g", "rect", "circle", "ellipse", "polygon", "polyline", "line", "text", "use", "svg", "image"]);

// The place a thing takes, or null when it isn't on the page.
export function rectOf(e) {
  const r = e.getBoundingClientRect();
  return r.width > 1 && r.height > 1 || (ART.has(e.localName) && r.width + r.height > 4) ? r : null;
}
const mid = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const inside = (e, box) => e === box || box.contains(e);

// A point of `e` where it is on top, or null when something covers it all.
export function pointOn(e, r = rectOf(e)) {
  if (!r) return null;
  const c = mid(r), W = document.documentElement.clientWidth, H = innerHeight;
  const hits = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const at = document.elementFromPoint(x, y);
    return !!at && (inside(at, e) || at.localName === "label" && at.contains(e));
  };
  if (hits(c.x, c.y)) return c;
  for (const [fx, fy] of [[.5, .25], [.5, .75], [.25, .5], [.75, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8], [.5, .08], [.5, .92], [.08, .5], [.92, .5]]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    if (hits(x, y)) return { x, y };
  }
  // A ring or a thin line: somewhere on its own outline.
  if (e.getPointAtLength && e.getScreenCTM) try {
    const m = e.getScreenCTM(), len = e.getTotalLength();
    for (let i = 0; i < 6; i++) { const p = e.getPointAtLength(len * i / 6).matrixTransform(m); if (hits(p.x, p.y)) return { x: p.x, y: p.y }; }
  } catch {}
  return null;
}
const offscreen = r => { const c = mid(r); return c.x < 0 || c.y < 0 || c.x >= innerWidth || c.y >= innerHeight; };
// Whether scrolling can bring it: it's in a box that scrolls, or the page itself does.
const reachable = (e, r) => {
  const c = mid(r);
  for (let p = e.parentElement; p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (!/auto|scroll/.test(s.overflowY + s.overflowX)) { if (s.position === "fixed") return false; continue; }
    if (p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2) {
      const b = p.getBoundingClientRect();
      if (c.x < b.left || c.x > b.right || c.y < b.top || c.y > b.bottom) return true;
    }
  }
  const root = document.scrollingElement;
  return root.scrollHeight > root.clientHeight + 2 && offscreen(r) && c.x >= 0 && c.x < innerWidth;
};

// Everything that can be chosen inside `layer`, with where it is. `pick`: a game's own selector, for its stage.
export function choices(layer, { pick = null, stage = null, skip = null } = {}) {
  const found = new Set();
  const usable = e => !e.disabled && !(skip && e.closest(skip)) && e.type !== "hidden" && e.type !== "file" && e.getAttribute("aria-disabled") !== "true";
  for (const e of layer.querySelectorAll(FIELDS)) if (usable(e)) found.add(e);
  if (pick && stage) for (const e of stage.querySelectorAll(pick)) if (usable(e)) found.add(e);
  // The topmost thing with the pointing hand: what's in it only takes it over.
  const walk = (e, parent) => {
    for (const c of e.children) {
      if (c.hidden || skip && c.matches(skip)) continue;
      const s = getComputedStyle(c);
      if (s.display === "none") continue;
      const hand = s.cursor === "pointer";
      if (hand && !parent && s.pointerEvents !== "none" && !found.has(c) && !(c.localName === "label" && c.control && rectOf(c.control)) && usable(c) && !c.querySelector(FIELDS)) found.add(c);
      if (c.localName !== "iframe") walk(c, hand);
    }
  };
  if (!(pick && stage)) walk(layer, getComputedStyle(layer).cursor === "pointer");
  const out = [];
  for (const e of found) {
    const r = rectOf(e);
    if (!r || getComputedStyle(e).visibility === "hidden") continue;
    const at = pointOn(e, r);
    if (at || reachable(e, r)) out.push({ e, r, at });
  }
  return out;
}

// The best of `all` ([{r}]) from `from` (a rect) going (dx, dy), or null. Things in line come first, then near.
// Sideways from a button (`at`), the others of its own row come before all else, however far apart they are: a
// board just above them is nearer.
export function toward(from, all, dx, dy, at = null) {
  if (dx && at && at.tagName === "BUTTON") {
    const row = all.filter(({ e, r }) => e && e.tagName === "BUTTON" && e.parentElement === at.parentElement && r.top < from.bottom && r.bottom > from.top);
    const next = row.length ? toward(from, row, dx, 0) : null;
    if (next) return next;
  }
  let best = null, least = Infinity;
  const c = mid(from);
  for (const it of all) {
    const r = it.r, m = mid(r);
    const ahead = dx ? (m.x - c.x) * dx : (m.y - c.y) * dy;
    if (ahead < 2) continue;
    const gap = Math.max(0, dx ? (dx > 0 ? r.left - from.right : from.left - r.right) : (dy > 0 ? r.top - from.bottom : from.top - r.bottom));
    const side = dx ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right);
    const off = Math.abs(dx ? m.y - c.y : m.x - c.x);
    // Nearly sideways isn't ahead.
    if (off > ahead * 3.2 && side > 0) continue;
    const cost = gap + ahead * .25 + side * 2.2 + off * .45;
    if (cost < least) { least = cost; best = it; }
  }
  return best;
}
export const nearest = (all, x, y) => all.reduce((b, it) => {
  const m = mid(it.r), d = Math.hypot(m.x - x, m.y - y);
  return !b || d < b.d ? { it, d } : b;
}, null)?.it || null;

// The box to scroll for `e`: the nearest around it that has more to show.
export function scrollerOf(e) {
  for (let p = e; p && p !== document.body; p = p.parentElement)
    if (p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  const root = document.scrollingElement;
  return root && root.scrollHeight > root.clientHeight + 4 ? root : null;
}
