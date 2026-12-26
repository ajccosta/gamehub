// Lets the hub's own modules (host.js and what it draws with) run without a browser: every element is
// the same stand-in, which takes any call and says nothing back. Import it before them.
const LISTS = new Set(["children", "childNodes", "options", "files"]), NONE = new Set(["nextSibling", "parentNode", "then", "activeElement"]);
const NUMBERS = /^(client|offset|scroll)(Width|Height|Left|Top)$/;
const thing = new Proxy(function () {}, {
  get(_, k) {
    if (k === Symbol.toPrimitive) return hint => hint === "number" ? 0 : "";
    if (k === Symbol.iterator) return [][Symbol.iterator].bind([]);
    if (LISTS.has(k)) return new Proxy([], { get: (a, i) => typeof i === "string" && /^\d+$/.test(i) ? thing : a[i] });
    if (NONE.has(k)) return null;
    if (NUMBERS.test(String(k))) return 100;
    if (k === "querySelectorAll") return () => [];
    if (k === "getBoundingClientRect") return () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0 });
    return thing;
  },
  set: () => true, apply: () => thing, construct: () => thing, has: () => true, deleteProperty: () => true,
});
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };
const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });

set("document", thing);
set("window", globalThis);
if (!globalThis.navigator) set("navigator", { userAgent: "node", language: "en", languages: ["en"], hardwareConcurrency: 2 });
set("location", new URL("http://hub.test/"));
set("localStorage", store());
set("sessionStorage", store());
for (const k of ["innerWidth", "innerHeight", "devicePixelRatio"]) set(k, 1);
set("addEventListener", () => {});
set("removeEventListener", () => {});
set("isSecureContext", false);
set("matchMedia", () => ({ matches: false, addEventListener() {} }));
set("requestAnimationFrame", () => 0);
set("cancelAnimationFrame", () => {});
set("fetch", async () => { throw new Error("no network in tests"); });
set("Peer", class { constructor() { this.open = false; } on() {} destroy() {} disconnect() {} reconnect() {} });
for (const k of ["Worker", "WebSocket", "BroadcastChannel", "EventSource"]) set(k, class { addEventListener() {} postMessage() {} send() {} close() {} });
for (const k of ["ResizeObserver", "IntersectionObserver", "MutationObserver"]) set(k, class { observe() {} disconnect() {} unobserve() {} });
for (const k of ["Element", "HTMLElement", "Image", "Audio", "DOMPoint", "Path2D"]) if (!globalThis[k]) set(k, class {});
