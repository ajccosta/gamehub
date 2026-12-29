// A phone's motion sensors, for steering by tilting (tilt.js) and for table tennis: asking for them, and which way is up.
const RAD = Math.PI / 180;

// Asks for the sensors. Call it straight from a tap: an iPhone asks its owner, and only then. "" when they may be used,
// or why not: "secure" (the page isn't https), "none" (this browser has none), "denied" (the owner said no), "tap" (an
// iPhone that wasn't asked from a tap).
export async function askMotion(from = globalThis) {
  if (!from.isSecureContext) return "secure";
  const kinds = [from.DeviceMotionEvent, from.DeviceOrientationEvent];
  if (kinds.some(k => !k)) return "none";
  try {
    // Both in the same breath: the tap only counts for a moment.
    const said = await Promise.all(kinds.map(k => k.requestPermission ? k.requestPermission() : "granted"));
    return said.every(s => s === "granted") ? "" : "denied";
  } catch { return "tap"; }
}
// Where up is, along the phone's own axes (x to the right of its screen, y to its top, z out of it), from the angles of a
// deviceorientation event. No compass in it.
export const upOf = (beta, gamma) => [-Math.cos(beta * RAD) * Math.sin(gamma * RAD), Math.sin(beta * RAD), Math.cos(beta * RAD) * Math.cos(gamma * RAD)];
