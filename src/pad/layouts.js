// The buttons of a controller and their pictures: one table for the three kinds of controller people have
// (PlayStation, Xbox, any other), which the hints, the overview and the assigning of buttons all read.
//
// Buttons are named by where they are, after the browser's "standard" mapping: `a` is the lower of the four on
// the right (PlayStation's cross), `b` the right one, `x` the left one, `y` the upper one.
import { msg } from "../i18n.js";

const ink = "#262b3d", light = "#f4f6fb";
const svg = (inside, w = 24) => `<svg class="pad-glyph" viewBox="0 0 ${w} 24" style="--w:${w / 24}" aria-hidden="true">${inside}</svg>`;
const disc = inside => svg(`<circle cx="12" cy="12" r="11" fill="${ink}"/>${inside}`);
const sign = (d, colour) => disc(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`);
const text = (s, x, size, colour = light) => `<text x="${x}" y="12.5" fill="${colour}" font-family="system-ui,sans-serif" font-size="${size}" font-weight="800" text-anchor="middle" dominant-baseline="central">${s}</text>`;
const letter = (s, colour) => disc(text(s, 12, 14, colour));
const pill = s => svg(`<rect x="1" y="3" width="32" height="18" rx="7" fill="${ink}"/>${text(s, 17, 13)}`, 34);
// Four dots as they sit on the controller, the one meant filled in.
const DOTS = [[12, 18], [18, 12], [6, 12], [12, 6]];
const dot = n => disc(DOTS.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === n ? 3.7 : 1.7}" fill="${i === n ? light : "#8b93ad"}"/>`).join(""));
const stick = s => svg(`<circle cx="12" cy="12" r="10.2" fill="none" stroke="${ink}" stroke-width="1.6"/><circle cx="12" cy="12" r="7.6" fill="${ink}"/>${text(s, 12, 10)}`);
const CROSS = "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z";
const cross = arm => svg(`<path d="${CROSS}" fill="${ink}" stroke="${ink}" stroke-width="1.5" stroke-linejoin="round"/>${arm ? `<path d="${arm}" fill="${light}"/>` : ""}`);
const small = inside => svg(`<rect x="3" y="5" width="18" height="14" rx="6" fill="${ink}"/>${inside}`);
const LINES = `<path d="M8 9.5h8M8 12h8M8 14.5h8" stroke="${light}" stroke-width="1.4" stroke-linecap="round"/>`;
const SHARE = `<path d="M12 15.5V8.5M9.3 11 12 8.3l2.7 2.7" fill="none" stroke="${light}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const PAGES = `<rect x="7.5" y="8" width="6" height="5" rx="1" fill="none" stroke="${light}" stroke-width="1.3"/><rect x="10.5" y="11" width="6" height="5" rx="1" fill="${ink}" stroke="${light}" stroke-width="1.3"/>`;

// name -> {at: its number in the standard mapping, label: how to say it, ps/xbox/other: its picture on each}
export const BUTTONS = {
  a: { at: 0, label: msg("the lower button"), ps: sign("M8 8l8 8M16 8l-8 8", "#8fb4ff"), xbox: letter("A", "#7ddc6a"), other: dot(0) },
  b: { at: 1, label: msg("the right button"), ps: disc(`<circle cx="12" cy="12" r="4.8" fill="none" stroke="#ff8a80" stroke-width="2.4"/>`), xbox: letter("B", "#ff7d70"), other: dot(1) },
  x: { at: 2, label: msg("the left button"), ps: sign("M7.8 7.8h8.4v8.4H7.8z", "#f2a0d8"), xbox: letter("X", "#7fb2ff"), other: dot(2) },
  y: { at: 3, label: msg("the upper button"), ps: sign("M12 6.8l5 8.6H7z", "#6fe0b4"), xbox: letter("Y", "#ffd257"), other: dot(3) },
  l1: { at: 4, label: msg("the left shoulder button"), ps: pill("L1"), xbox: pill("LB"), other: pill("L") },
  r1: { at: 5, label: msg("the right shoulder button"), ps: pill("R1"), xbox: pill("RB"), other: pill("R") },
  l2: { at: 6, label: msg("the left trigger"), ps: pill("L2"), xbox: pill("LT"), other: pill("ZL") },
  r2: { at: 7, label: msg("the right trigger"), ps: pill("R2"), xbox: pill("RT"), other: pill("ZR") },
  select: { at: 8, label: msg("the small button on the left (Share, View)"), ps: small(SHARE), xbox: small(PAGES), other: small(`<path d="M9 12h6" stroke="${light}" stroke-width="2" stroke-linecap="round"/>`) },
  start: { at: 9, label: msg("the small button on the right (Options, Menu)"), ps: small(LINES), xbox: small(LINES), other: small(`<path d="M9 12h6M12 9v6" stroke="${light}" stroke-width="2" stroke-linecap="round"/>`) },
  l3: { at: 10, label: msg("press the left stick"), all: stick("L") },
  r3: { at: 11, label: msg("press the right stick"), all: stick("R") },
  up: { at: 12, label: msg("up on the D-pad"), all: cross("M12 4l2.6 4H9.4z") },
  down: { at: 13, label: msg("down on the D-pad"), all: cross("M12 20l2.6-4H9.4z") },
  left: { at: 14, label: msg("left on the D-pad"), all: cross("M4 12l4-2.6v5.2z") },
  right: { at: 15, label: msg("right on the D-pad"), all: cross("M20 12l-4-2.6v5.2z") },
};
export const NAMES = Object.keys(BUTTONS);

// The sticks: `axes` are their numbers in the standard mapping. `move` is the left stick or the D-pad, for
// games that take either; the D-pad alone is `dpad`.
export const STICKS = {
  move: { axes: [0, 1], dpad: true, label: msg("the left stick"), all: stick("L") },
  lstick: { axes: [0, 1], label: msg("the left stick"), all: stick("L") },
  aim: { axes: [2, 3], label: msg("the right stick"), all: stick("R") },
  dpad: { dpad: true, label: msg("the D-pad"), all: cross("") },
};
// Every part, for a game that reads the controller itself and hasn't said what each does.
export const WHOLE = ["lstick", "aim", "dpad", ...NAMES.filter(n => !["select", "up", "down", "left", "right"].includes(n))].map(on => ({ on, name: () => null }));
const PARTS = { ...BUTTONS, ...STICKS,
  updown: { all: cross("M12 4l2.6 4H9.4zM12 20l2.6-4H9.4z") }, leftright: { all: cross("M4 12l4-2.6v5.2zM20 12l-4-2.6v5.2z") } };

// Which kind a controller is, by what the browser calls it.
export const KINDS = [
  ["ps", /054c|sony|playstation|dualshock|dualsense|ps[345]\b|^wireless controller/i],
  ["xbox", /045e|xbox|xinput/i],
];
export const kindOf = id => (KINDS.find(([, name]) => name.test(id || "")) || ["other"])[0];

// The picture of a button or stick on that kind of controller, as SVG.
export const glyph = (name, kind = "other") => { const p = PARTS[name]; return p ? p.all || p[kind] : ""; };
