// The phone's place in the room as its own camera sees it, on phones whose browser offers it (WebXR's
// "immersive-ar": Chrome on Android phones with ARCore). The browser and the phone do the looking and give the
// page only the place, never a picture. Elsewhere `able()` says no, and the paddle goes by motion alone.
//   state, why: whether it is on, and if not what keeps it off (STATES); `changes` lists them as they came
//   able(): whether this phone can
//   start(): from a tap; true once the camera is on
//   to(f): f(reading) for each of its frames, "p" when it is sure of the place, "g" when the place is guessed and "n" when
//          there is none, and "c" for each change of state: see KINDS in sensors.js; onframe() at each of its frames
//   onend(): it is off, whoever turned it off
//   stop(state)
//
// checking     not known yet               insecure     the page isn't https
// missing      a browser without WebXR     unsupported  one with it, on a phone that can't
// ready        it can, and is off          starting     asked for
// refused      the player or the browser's settings said no      failed   it didn't start; `why` is the browser's word for it
// on           on                          ended        the phone closed it (Android's back does)
// off          the player turned it off    motion       turned off because it kept the motion sensors away
export const STATES = ["checking", "insecure", "missing", "unsupported", "ready", "starting", "refused", "failed", "on", "ended", "off", "motion"];
const NO = { NotAllowedError: "refused", NotSupportedError: "unsupported" };
export class Camera {
  constructor() { this.changes = []; this.become("checking"); this.session = null; this.lost = true; this.count = 0; this.rate = 0; this.from = 0; }
  get on() { return !!this.session; }
  become(state, why = "") {
    if (state === this.state && why === this.why) return;
    this.state = state; this.why = why;
    const t = performance.now();
    this.changes = [...this.changes, { t, state, ...(why && { why }) }].slice(-40);
    if (this.f) this.f(["c", t, state, why]);
  }
  async able() {
    this.can = false;
    if (!isSecureContext) this.become("insecure");
    else if (!navigator.xr) this.become("missing");
    else try {
      this.can = await navigator.xr.isSessionSupported("immersive-ar");
      if (!this.can) this.become("unsupported"); else if (this.state === "checking") this.become("ready");
    } catch (e) { this.become("failed", e.name); }
    return this.can;
  }
  to(f) { this.f = f; }
  async start() {
    if (this.session) return true;
    let session = null;
    this.become("starting");
    try {
      // The page stays on top, buttons and all.
      session = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["dom-overlay"], domOverlay: { root: document.body } });
      const gl = document.createElement("canvas").getContext("webgl", { xrCompatible: true, antialias: false });
      const layer = new XRWebGLLayer(session, gl, { framebufferScaleFactor: .25, antialias: false, depth: false });
      session.updateRenderState({ baseLayer: layer });
      const space = await session.requestReferenceSpace("local");
      session.addEventListener("end", () => { this.session = null; this.lost = true; this.rate = 0; this.become(this.leaving || "ended"); this.leaving = ""; if (this.onend) this.onend(); });
      this.session = session; this.lost = true; this.count = 0; this.from = performance.now();
      const frame = (due, xr) => {
        if (this.session !== session) return;
        session.requestAnimationFrame(frame);
        // Painted over, so what the camera sees isn't shown either.
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(.08, .09, .13, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        const now = performance.now(), at = xr.getViewerPose(space);
        this.lost = !at || at.emulatedPosition;        // then the place is only guessed
        if (!this.lost) this.count++;
        if (this.f) {
          const { position: p, orientation: q } = at ? at.transform : {};
          this.f(at ? [this.lost ? "g" : "p", now, p.x, p.y, p.z, q.x, q.y, q.z, q.w, now - due] : ["n", now, now - due]);
        }
        if (now - this.from >= 1000) { this.rate = Math.round(this.count * 1000 / (now - this.from)); this.count = 0; this.from = now; }
        if (this.onframe) this.onframe();
      };
      session.requestAnimationFrame(frame);
      this.become("on");
      return true;
    } catch (e) {
      this.session = null; this.become(NO[e.name] || "failed", e.name);
      if (session) session.end().catch(() => {});
      return false;
    }
  }
  stop(state = "off") { if (this.session) { this.leaving = state; this.session.end().catch(() => {}); } }
}
