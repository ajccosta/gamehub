// Pictures of the page replay.html is showing, one after another, for a video. The page is copied into
// an SVG with the styles and fonts it uses, which the browser draws as an image; canvases, whose
// contents a copy doesn't have, are drawn from the originals in between.
//
// Nothing is drawn again that hasn't changed: `shoot` says whether the picture is a new one.
const XHTML = "http://www.w3.org/1999/xhtml";
const MARK = "data-frozen";

const dataUrl = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });

// A stylesheet's text with the files it names inside it.
async function inlined(href) {
  let css = await (await fetch(href)).text();
  const names = [...new Set([...css.matchAll(/url\((["']?)([^"')]+)\1\)/g)].map(m => m[2]).filter(u => !/^(data:|#)/.test(u)))];
  for (const u of names) css = css.replaceAll(u, await dataUrl(await (await fetch(new URL(u, href))).blob()));
  return css;
}

export class Picture {
  // `frame`: the iframe.
  constructor(frame) {
    this.win = frame.contentWindow;
    this.doc = frame.contentDocument;
    this.w = this.win.innerWidth; this.h = this.win.innerHeight;
    this.under = this.over = null;
  }
  async prepare() {
    const links = [...this.doc.querySelectorAll("link[rel=stylesheet]")].filter(l => !l.disabled).map(l => l.href);
    const css = (await Promise.all(links.map(h => inlined(h)))).join("\n");
    // Everything stands still: what was moving is given its place by hand.
    this.css = encodeURIComponent(esc(css + "\n*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}"));
    this.flat = await minds();
    this.watch = new this.win.MutationObserver(() => { this.stale = true; });
    this.watch.observe(this.doc.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    this.stale = true;
  }
  close() { if (this.watch) this.watch.disconnect(); this.under = this.over = null; }

  // Draws the page as it is now, `scale` pixels to one of its own, at `x`, `y`. `moving`: a CSS
  // animation is under way. False when it's the same picture as before.
  async shoot(g, { moving = true, scale = 1, x = 0, y = 0 } = {}) {
    if (this.watch.takeRecords().length) this.stale = true;
    const canvases = [...this.doc.querySelectorAll("canvas")].filter(c => c.width && c.offsetWidth);
    if (!this.stale && !moving && !canvases.length) return false;
    if (this.stale || moving || !this.under) {
      this.stale = false;
      const frozen = this.freeze();
      [this.under, this.over] = await Promise.all([this.image(frozen), canvases.length ? this.image(frozen, true) : null]);
      frozen.undo();
      this.watch.takeRecords();
    }
    const page = img => g.drawImage(this.flat ? this.flatten(img) : img, x, y, this.w * scale, this.h * scale);
    page(this.under);
    for (const c of canvases) {
      const r = c.getBoundingClientRect(), s = this.win.getComputedStyle(c);
      if (!r.width || s.visibility === "hidden") continue;
      g.save();
      // Only where it shows: inside the page, and whatever it sits in that cuts off what sticks out.
      const cut = box => { g.beginPath(); g.rect(x + box.x * scale, y + box.y * scale, box.width * scale, box.height * scale); g.clip(); };
      cut({ x: 0, y: 0, width: this.w, height: this.h });
      for (let p = c.parentElement; p; p = p.parentElement) if (this.win.getComputedStyle(p).overflowX !== "visible") cut(p.getBoundingClientRect());
      const round = Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.width / 2) * scale, at = [x + r.x * scale, y + r.y * scale, r.width * scale, r.height * scale];
      if (round && g.roundRect) { g.beginPath(); g.roundRect(...at, round); g.clip(); }
      g.drawImage(c, ...at);
      page(this.over);
      g.restore();
    }
    return true;
  }

  // At the page's own size first, for a browser that would lay it out again for a larger one.
  flatten(img) {
    const c = this.sheet ||= Object.assign(document.createElement("canvas"), { width: this.w, height: this.h }), g = c.getContext("2d");
    g.clearRect(0, 0, this.w, this.h);
    g.drawImage(img, 0, 0, this.w, this.h);
    return c;
  }

  // Marks what an animation has hold of, with the values it has right now.
  freeze() {
    const marked = new Map();
    let rules = "";
    for (const a of this.doc.getAnimations()) {
      const e = a.effect, t = e && e.target;
      if (!t || !t.isConnected) continue;
      const props = new Set(e.getKeyframes().flatMap(k => Object.keys(k)).filter(k => !["offset", "computedOffset", "easing", "composite"].includes(k)));
      const now = this.win.getComputedStyle(t, e.pseudoElement || null);
      if (!marked.has(t)) { marked.set(t, marked.size); t.setAttribute(MARK, marked.size - 1); }
      const body = [...props].map(p => { p = p.startsWith("--") ? p : p.replace(/[A-Z]/g, c => "-" + c.toLowerCase()); return `${p}:${now.getPropertyValue(p)}!important`; }).join(";");
      rules += `[${MARK}="${marked.get(t)}"]${e.pseudoElement || ""}{${body}}`;
    }
    return { rules, undo: () => { for (const t of marked.keys()) t.removeAttribute(MARK); } };
  }

  // `over`: only what lies on top of a canvas. The image is as big as the page, however large it's drawn
  // (it's all shapes, so it stays sharp): its size is the screen size the page's styles go by.
  async image({ rules }, over = false) {
    const { doc, w, h } = this, root = doc.documentElement, body = doc.body.cloneNode(true);
    const from = doc.body.getElementsByTagName("*"), to = body.getElementsByTagName("*");
    for (let i = 0; i < from.length; i++) {
      const a = from[i], b = to[i];
      if (a.scrollLeft || a.scrollTop) for (const c of b.children) c.style.translate = `${-a.scrollLeft}px ${-a.scrollTop}px`;
      if (a.localName === "input" || a.localName === "textarea") b.setAttribute("value", a.value);
      if (over && a.localName === "canvas") {
        b.style.visibility = "hidden";
        for (let n = b; n && n !== body; n = n.parentElement) {
          for (let p = n.previousElementSibling; p; p = p.previousElementSibling) p.style.visibility = "hidden";
          bare(n);
        }
      }
    }
    for (const s of body.querySelectorAll("script")) s.remove();
    if (over) bare(body);
    const attrs = [...root.attributes].filter(a => a.name !== "style" && a.name !== "xmlns").map(a => `${a.name}="${esc(a.value)}"`).join(" ");
    const style = esc(root.getAttribute("style") || "");
    const page = `<html xmlns="${XHTML}" ${attrs} style="${style};display:block;width:${w}px;height:${h}px;overflow:hidden${over ? ";background:none" : ""}">${new XMLSerializer().serializeToString(body)}</html>`;
    const head = `<svg xmlns="http://www.w3.org/2000/svg" ${attrs} style="${style}" width="${w}" height="${h}"><style>`;
    const rest = `${esc(rules)}</style><foreignObject width="${w}" height="${h}">${page}</foreignObject></svg>`;
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(head) + this.css + encodeURIComponent(rest);
    await new Promise((yes, no) => { img.onload = yes; img.onerror = () => no(new Error("the page could not be drawn")); });
    return img;
  }
}
// Whether an image drawn larger than it is goes by the drawn size as its screen size (Firefox does).
async function minds() {
  const img = new Image(), c = Object.assign(document.createElement("canvas"), { width: 30, height: 30 }), g = c.getContext("2d");
  img.src = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><style>rect{fill:#000}@media(min-width:20px){rect{fill:#fff}}</style><rect width="100%" height="100%"/></svg>');
  await new Promise(r => { img.onload = img.onerror = r; });
  g.drawImage(img, 0, 0, 30, 30);
  return g.getImageData(5, 5, 1, 1).data[0] > 128;
}
const bare = n => { for (const p of ["background", "border-color", "box-shadow"]) n.style.setProperty(p, p === "background" ? "none" : p === "box-shadow" ? "none" : "transparent", "important"); };
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
