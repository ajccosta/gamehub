// Game controllers: the browser tells of one when a button on it is first pressed, and only then is the rest
// brought (pad.js). Until then this is all there is.
let going = null;
export function startPads(back) {
  addEventListener("gamepadconnected", () => { going ||= import("./pad.js").then(m => m.run(back), () => { going = null; }); });
}
