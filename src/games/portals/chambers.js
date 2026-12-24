// Portals' test chambers, in logical 320x180 coordinates. Solids are dark non-portalable steel;
// explicit `panels` mark white portalable surfaces with outward unit normals (nx, ny).
import { scope } from "../../i18n.js";

const { msg } = scope("portals");

export const W = 320, H = 180;
export const COURSES = [3, 5, 8];

const BORDER = [
  { x: 0, y: 0, w: 320, h: 16 },
  { x: 0, y: 164, w: 320, h: 16 },
  { x: 0, y: 16, w: 16, h: 148 },
  { x: 304, y: 16, w: 16, h: 148 },
];

// What a chamber can have besides steel; each one names only what it uses.
const EMPTY = { panels: [], goo: [], cubes: [], buttons: [], lasers: [], receivers: [], gels: [], fizzlers: [], grates: [], wires: [] };

// Every chamber must need its portals: test/portals.test.mjs works out everything that can be reached
// on foot. A jump rises 31, so a step of 40 or a gap of 130 keeps a player where they are.
export const CHAMBERS = [
  {
    id: 1,
    name: msg("First Aperture"),
    hint: msg("Open a portal on each side of the acid, then walk into the one next to you."),
    spawn: [44, 135],
    exit: { x: 284, y: 144, req: [] },
    solids: [...BORDER,
      { x: 16, y: 144, w: 72, h: 20 },
      { x: 232, y: 144, w: 72, h: 20 },
    ],
    panels: [
      { x1: 16, y1: 72, x2: 16, y2: 144, nx: 1, ny: 0 },
      { x1: 304, y1: 72, x2: 304, y2: 144, nx: -1, ny: 0 },
      { x1: 236, y1: 144, x2: 266, y2: 144, nx: 0, ny: -1 },
    ],
    goo: [{ x: 88, y: 154, w: 144, h: 10 }],
  },
  {
    id: 2,
    name: msg("Weighted Companion"),
    hint: msg("Take a portal up to the ledge, pick up the cube and put it on the red button."),
    spawn: [90, 139],
    exit: { x: 284, y: 148, req: ["b1"] },
    solids: [...BORDER,
      { x: 16, y: 148, w: 288, h: 16 },
      { x: 16, y: 72, w: 48, h: 10 },
    ],
    panels: [
      { x1: 16, y1: 22, x2: 16, y2: 72, nx: 1, ny: 0 },
      { x1: 16, y1: 94, x2: 16, y2: 148, nx: 1, ny: 0 },
      { x1: 120, y1: 148, x2: 184, y2: 148, nx: 0, ny: -1 },
    ],
    cubes: [{ x: 46, y: 66 }],
    buttons: [{ id: "b1", x: 224, y: 148 }],
    wires: [{ id: "b1", pts: [[224, 152], [284, 152], [284, 148]] }],
  },
  {
    id: 3,
    name: msg("Terminal Velocity"),
    hint: msg("A long fall into the pit portal comes out as a jump just as high."),
    spawn: [34, 51],
    exit: { x: 280, y: 64, req: [] },
    solids: [...BORDER,
      { x: 16, y: 60, w: 60, h: 104 },
      { x: 160, y: 144, w: 72, h: 20 },
      { x: 232, y: 64, w: 72, h: 100 },
    ],
    panels: [
      { x1: 84, y1: 164, x2: 152, y2: 164, nx: 0, ny: -1 },
      { x1: 172, y1: 144, x2: 220, y2: 144, nx: 0, ny: -1 },
      { x1: 16, y1: 22, x2: 16, y2: 60, nx: 1, ny: 0 },
    ],
  },
  {
    id: 4,
    name: msg("Light Work"),
    hint: msg("Lead the laser through your portals to the sensor, then bounce up to the exit."),
    spawn: [46, 139],
    exit: { x: 284, y: 84, req: ["r1"] },
    solids: [...BORDER,
      { x: 16, y: 148, w: 288, h: 16 },
      { x: 144, y: 28, w: 16, h: 62 },
      { x: 216, y: 84, w: 88, h: 12 },
    ],
    panels: [
      { x1: 144, y1: 32, x2: 144, y2: 86, nx: -1, ny: 0 },
      { x1: 236, y1: 148, x2: 296, y2: 148, nx: 0, ny: -1 },
      { x1: 304, y1: 100, x2: 304, y2: 146, nx: -1, ny: 0 },
    ],
    lasers: [{ x: 16, y: 58, dx: 1, dy: 0 }],
    receivers: [{ id: "r1", x: 266, y: 96, nx: 0, ny: 1 }],
    gels: [{ x1: 168, x2: 208, y: 148, kind: "bounce" }],
    wires: [{ id: "r1", pts: [[266, 96], [266, 90], [284, 90], [284, 84]] }],
  },
  {
    id: 5,
    name: msg("Repulsion Test"),
    hint: msg("Bounce on the blue gel and shoot through the window while you are up there."),
    spawn: [30, 139],
    exit: { x: 280, y: 66, req: [] },
    solids: [...BORDER,
      { x: 16, y: 148, w: 288, h: 16 },
      { x: 154, y: 16, w: 12, h: 8 },
      { x: 154, y: 56, w: 12, h: 92 },
      { x: 240, y: 66, w: 64, h: 82 },
    ],
    panels: [
      { x1: 16, y1: 96, x2: 16, y2: 146, nx: 1, ny: 0 },
      { x1: 304, y1: 22, x2: 304, y2: 64, nx: -1, ny: 0 },
    ],
    gels: [{ x1: 64, x2: 124, y: 148, kind: "bounce" }],
    grates: [{ x: 160, y1: 24, y2: 56 }],
  },
  {
    id: 6,
    name: msg("Propulsion Run"),
    hint: msg("Climb the block to reach the far panel, then sprint down the orange gel into your portal."),
    spawn: [24, 139],
    exit: { x: 280, y: 78, req: [] },
    solids: [...BORDER,
      { x: 16, y: 148, w: 140, h: 16 },
      { x: 144, y: 122, w: 12, h: 26 },
      { x: 176, y: 136, w: 56, h: 28 },
      { x: 248, y: 78, w: 56, h: 86 },
    ],
    panels: [
      { x1: 144, y1: 122, x2: 144, y2: 148, nx: -1, ny: 0 },
      { x1: 180, y1: 136, x2: 228, y2: 136, nx: 0, ny: -1 },
    ],
    goo: [
      { x: 156, y: 154, w: 20, h: 10 },
      { x: 232, y: 154, w: 16, h: 10 },
    ],
    gels: [{ x1: 40, x2: 140, y: 148, kind: "speed" }],
  },
  {
    id: 7,
    name: msg("Emancipation"),
    hint: msg("The violet field dissolves cubes. Portal shots fly through the grate above it."),
    spawn: [30, 139],
    exit: { x: 284, y: 148, req: ["b1"] },
    solids: [...BORDER,
      { x: 16, y: 148, w: 288, h: 16 },
      { x: 154, y: 76, w: 12, h: 8 },
    ],
    panels: [
      { x1: 16, y1: 96, x2: 16, y2: 146, nx: 1, ny: 0 },
      { x1: 90, y1: 148, x2: 140, y2: 148, nx: 0, ny: -1 },
      { x1: 210, y1: 16, x2: 270, y2: 16, nx: 0, ny: 1 },
    ],
    cubes: [{ x: 76, y: 142 }],
    buttons: [{ id: "b1", x: 236, y: 148 }],
    fizzlers: [{ x: 160, y1: 84, y2: 148 }],
    grates: [{ x: 160, y1: 16, y2: 76 }],
    wires: [{ id: "b1", pts: [[236, 152], [284, 152], [284, 148]] }],
  },
  {
    id: 8,
    name: msg("Aperture Finale"),
    hint: msg("Weigh down the button, lead the laser to the ceiling sensor, then bounce over the acid."),
    spawn: [90, 139],
    exit: { x: 284, y: 94, req: ["b1", "r1"] },
    solids: [...BORDER,
      { x: 16, y: 148, w: 226, h: 16 },
      { x: 16, y: 78, w: 56, h: 12 },
      { x: 140, y: 16, w: 14, h: 60 },
      { x: 266, y: 94, w: 38, h: 70 },
    ],
    panels: [
      { x1: 16, y1: 42, x2: 16, y2: 76, nx: 1, ny: 0 },
      { x1: 16, y1: 96, x2: 16, y2: 146, nx: 1, ny: 0 },
      { x1: 140, y1: 18, x2: 140, y2: 74, nx: -1, ny: 0 },
      { x1: 166, y1: 148, x2: 208, y2: 148, nx: 0, ny: -1 },
    ],
    goo: [{ x: 242, y: 154, w: 24, h: 10 }],
    cubes: [{ x: 48, y: 72 }],
    buttons: [{ id: "b1", x: 116, y: 148 }],
    lasers: [{ x: 16, y: 30, dx: 1, dy: 0 }],
    receivers: [{ id: "r1", x: 187, y: 16, nx: 0, ny: 1 }],
    gels: [{ x1: 212, x2: 240, y: 148, kind: "bounce" }],
    wires: [
      { id: "b1", pts: [[116, 154], [284, 154], [284, 94]] },
      { id: "r1", pts: [[187, 12], [284, 12], [284, 94]] },
    ],
  },
].map(ch => ({ ...EMPTY, ...ch }));

export const course = len => (len === 3 ? [0, 1, 2] : len === 5 ? [0, 1, 2, 3, 6] : CHAMBERS.map((_, i) => i));
