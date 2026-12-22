// The garage's turntable: one car, turning slowly; dragging turns it by hand. The game's own models
// (cars/, packed by tools/highway), camera and lights (CarPreview.cs), in a little WebGL.

const SPIN = 22, REST = 2000, START = 210; // degrees a second, ms after a drag, degrees
const P = Math.PI / 180;

const VERTEX = `attribute vec3 at, normal; uniform vec3 mid, right, up, front; uniform mediump vec3 eye; uniform vec2 turn, lens; varying vec3 n, p;
  vec3 spin(vec3 v) { return vec3(v.x * turn.x + v.z * turn.y, v.y, v.z * turn.x - v.x * turn.y); }
  void main() {
    p = spin(at * 6.5534 - mid); n = spin(normal);
    vec3 d = p - eye; float far = dot(d, front);
    gl_Position = vec4(dot(d, right) * lens.x, dot(d, up) * lens.y, (far - 1.) * 1.05 - 1., far);
  }`;
const PIXEL = `precision mediump float; varying vec3 n, p; uniform vec3 colour, eye; uniform float glow, shine;
  const vec3 sun = vec3(.383, .643, -.663), fill = vec3(-.470, .342, .814);
  void main() {
    vec3 m = normalize(n), v = normalize(eye - p); if (dot(m, v) < 0.) m = -m;
    float light = .3 + .8 * max(dot(m, sun), 0.) + .4 * max(dot(m, fill), 0.);
    float spark = pow(max(dot(m, normalize(sun + v)), 0.), 8. + 60. * shine) * shine * .6 + pow(1. - max(dot(m, v), 0.), 4.) * shine * .25;
    gl_FragColor = vec4(mix(colour * light + spark, colour, glow), 1.);
  }`;

const unpack = (text, Type) => new Type(Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer);

// A viewer: {canvas, show(id, paint)}. show(...) rejects when the car can't be loaded.
export function carViewer() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  const cars = new Map();
  let car = null, wanted = null, angle = START, held = null, rested = 0, last = 0, running = false, U = null;

  function setUp() {
    const prog = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PIXEL]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.bindAttribLocation(prog, 0, "at"); gl.bindAttribLocation(prog, 1, "normal");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) console.error("The car viewer's shaders:", gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
    U = new Proxy({}, { get: (t, k) => t[k] ??= gl.getUniformLocation(prog, k) });
    // The camera stands six metres back and a bit up, looking down at the car's middle.
    const back = Math.hypot(1.8, 6);
    gl.uniform3f(U.eye, 0, 1.8, -6); gl.uniform3f(U.front, 0, -1.8 / back, 6 / back);
    gl.uniform3f(U.up, 0, 6 / back, 1.8 / back); gl.uniform3f(U.right, 1, 0, 0);
  }

  async function load(id) {
    const r = await fetch(new URL(`./cars/${id}.json`, import.meta.url));
    if (!r.ok) throw new Error(`No model for ${id}`);
    const model = await r.json(), at = unpack(model.at, Int16Array);
    const buffer = (kind, data) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
    // Turns about the middle of its length and width, .6 m up.
    const mid = i => { let a = Infinity, b = -Infinity; for (; i < at.length; i += 3) { a = Math.min(a, at[i]); b = Math.max(b, at[i]); } return (a + b) / 10000; };
    return { groups: model.groups, mid: [mid(0), .6, mid(2)], at: buffer(gl.ARRAY_BUFFER, at), normal: buffer(gl.ARRAY_BUFFER, unpack(model.normal, Int8Array)),
      index: buffer(gl.ELEMENT_ARRAY_BUFFER, unpack(model.index, Uint16Array)) };
  }

  function draw() {
    const scale = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!car) return;
    // As much of the car as the game shows, however wide or tall the canvas is.
    const zoom = 1 / Math.tan(17.5 * P), wide = w / h, fit = Math.min(1, wide / 1.6);
    gl.uniform2f(U.lens, zoom * fit / wide, zoom * fit);
    gl.uniform2f(U.turn, Math.cos(angle * P), Math.sin(angle * P));
    gl.uniform3fv(U.mid, car.mid);
    gl.bindBuffer(gl.ARRAY_BUFFER, car.at); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, car.normal); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, car.index);
    let from = 0;
    for (const g of car.groups) {
      gl.uniform3fv(U.colour, g.material === "Paint" ? car.paint : g.colour);
      gl.uniform1f(U.glow, g.glow); gl.uniform1f(U.shine, g.shine);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, from * 2);
      from += g.count;
    }
  }

  // Runs only while it's on screen; showing a car starts it again.
  function frame(now) {
    if (!canvas.isConnected || !canvas.offsetParent) { running = false; return; }
    const dt = Math.min(.1, (now - last) / 1000);
    last = now;
    if (held === null && now > rested && !matchMedia("(prefers-reduced-motion: reduce)").matches) angle += SPIN * dt;
    draw();
    requestAnimationFrame(frame);
  }

  if (gl) {
    setUp();
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); car = null; cars.clear(); });
    canvas.addEventListener("webglcontextrestored", () => { setUp(); if (wanted) show(...wanted); });
    canvas.addEventListener("pointerdown", e => { held = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener("pointermove", e => { if (held !== null) { angle -= (e.clientX - held) * .4; held = e.clientX; } });
    for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { held = null; rested = performance.now() + REST; });
  }

  async function show(id, paint) {
    if (!gl) return;
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    if (wanted?.[0] === id && car) return;
    wanted = [id, paint];
    if (!cars.has(id)) cars.set(id, load(id));
    try {
      const c = await cars.get(id);
      if (wanted?.[0] === id) car = { ...c, paint };
    } catch (e) { cars.delete(id); if (wanted?.[0] === id) wanted = null; throw e; }
  }
  return { canvas, show };
}
