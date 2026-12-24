// The pieces Portals' chambers are written with, in logical 320x180 coordinates. Solids are dark
// steel that takes no portals; panels are the white surfaces that do, with the way they face.
export const W = 320, H = 180;

/** The wall right round every chamber: what is left is x 16 to 304, y 16 to 164. */
export const BORDER = [
  { x: 0, y: 0, w: 320, h: 16 },
  { x: 0, y: 164, w: 320, h: 16 },
  { x: 0, y: 16, w: 16, h: 148 },
  { x: 304, y: 16, w: 16, h: 148 },
];
export const steel = (x, y, w, h) => ({ x, y, w, h });
/** The usual floor, with nothing in it. */
export const FLOOR = steel(16, 148, 288, 16);

/** White panels: on a wall, facing right or left, on a floor, on a ceiling. */
export const right = (x, y1, y2) => ({ x1: x, y1, x2: x, y2, nx: 1, ny: 0 });
export const left = (x, y1, y2) => ({ x1: x, y1, x2: x, y2, nx: -1, ny: 0 });
export const up = (y, x1, x2) => ({ x1, y1: y, x2, y2: y, nx: 0, ny: -1 });
export const down = (y, x1, x2) => ({ x1, y1: y, x2, y2: y, nx: 0, ny: 1 });

const list = by => [by].flat();
/** A door 8 wide, open while everything in `by` is on. */
export const door = (x, y1, y2, by, more) => ({ kind: "door", x, y: y1, w: 8, h: y2 - y1, by: list(by), ...more });
/** A door of bars: shots and light go through it, people and cubes only while everything in `by` is on. */
export const grille = (x, y1, y2, by, more) => ({ ...door(x, y1, y2, by, more), kind: "grille" });
/** A bridge of light, there while everything in `by` is on. */
export const bridge = (x1, x2, y, by, more) => ({ kind: "bridge", x: x1, y, w: x2 - x1, h: 5, by: list(by), ...more });

/** A floor of light that is always there: it carries people, and shots go through it. */
export const deck = (x1, x2, y) => bridge(x1, x2, y, []);

export const button = (id, x, y = 148, more) => ({ id, x, y, ...more });
/** Only a player's weight presses this one, not a cube's. */
export const plate = (id, x, y = 148) => button(id, x, y, { kind: "person" });
/** Stays on for a while after it is let go. */
export const timer = (id, x, y, ms) => button(id, x, y, { kind: "timer", ms });
/** Stays on for good. */
export const lever = (id, x, y = 148) => button(id, x, y, { kind: "switch" });

export const cube = (x, floor = 148) => ({ x, y: floor - 6 });
export const pit = (x1, x2, y = 154) => ({ x: x1, y, w: x2 - x1, h: 164 - y });
export const field = (x, y1, y2) => ({ x, y1, y2 });
export const bars = field;
export const exit = (x, y = 148, ...req) => ({ x, y, req });

// What a chamber can have besides steel; each one names only what it uses.
const EMPTY = {
  panels: [], goo: [], cubes: [], buttons: [], lasers: [], receivers: [], gels: [], fizzlers: [], grates: [], wires: [], gates: [], pads: [],
};

/** A set of chambers for `players` people. Each one carries its own way out, one plan per robot. */
export const setFor = (players, chambers) => chambers.map(({ solids, ...ch }) => ({
  ...EMPTY, ...ch, players, id: `${players}-${ch.id}`, solids: [...BORDER, ...solids],
}));
