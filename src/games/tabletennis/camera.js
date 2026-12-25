// The phone's place in the room as its own camera sees it, on phones whose browser offers it (WebXR's
// "immersive-ar": Chrome on Android phones with ARCore). The browser and the phone do the looking and give the
// page only the place, never a picture. Elsewhere `able()` says no, and the paddle goes by motion alone.
//   able(): whether this phone can
//   start(): from a tap; true once the camera is on
//   to(f): f(["p", t, x, y, z, qx, qy, qz, qw]) for each place it is sure of (eye.js); onframe() at each of its frames
//   onend(): it is off, whoever turned it off
//   stop()
export class Camera {
  constructor() { this.session = null; this.lost = true; this.count = 0; this.rate = 0; this.from = 0; }
  get on() { return !!this.session; }
  async able() {
    try { return this.can = !!(isSecureContext && navigator.xr && await navigator.xr.isSessionSupported("immersive-ar")); } catch { return this.can = false; }
  }
  to(f) { this.f = f; }
  async start() {
    if (this.session) return true;
    let session = null;
    try {
      // The page stays on top, buttons and all.
      session = await navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["dom-overlay"], domOverlay: { root: document.body } });
      const gl = document.createElement("canvas").getContext("webgl", { xrCompatible: true, antialias: false });
      const layer = new XRWebGLLayer(session, gl, { framebufferScaleFactor: .25, antialias: false, depth: false });
      session.updateRenderState({ baseLayer: layer });
      const space = await session.requestReferenceSpace("local");
      session.addEventListener("end", () => { this.session = null; this.lost = true; this.rate = 0; if (this.onend) this.onend(); });
      this.session = session; this.lost = true; this.count = 0; this.from = performance.now();
      const frame = (_, xr) => {
        if (this.session !== session) return;
        session.requestAnimationFrame(frame);
        // Painted over, so what the camera sees isn't shown either.
        gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
        gl.clearColor(.08, .09, .13, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        const now = performance.now(), at = xr.getViewerPose(space);
        this.lost = !at || at.emulatedPosition;        // then the place is only guessed
        if (!this.lost) {
          const { position: p, orientation: q } = at.transform;
          this.count++;
          if (this.f) this.f(["p", now, p.x, p.y, p.z, q.x, q.y, q.z, q.w]);
        }
        if (now - this.from >= 1000) { this.rate = Math.round(this.count * 1000 / (now - this.from)); this.count = 0; this.from = now; }
        if (this.onframe) this.onframe();
      };
      session.requestAnimationFrame(frame);
      return true;
    } catch {
      this.session = null;
      if (session) session.end().catch(() => {});
      return false;
    }
  }
  stop() { if (this.session) this.session.end().catch(() => {}); }
}
