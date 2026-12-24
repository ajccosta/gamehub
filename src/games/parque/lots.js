// The car parks. Distances are in metres, x to the right and y down; angles in radians, 0 pointing right.
//
// A new car park is one entry in LOTS:
//   w, h     its size, with a wall all round
//   entry    where cars come in: x, y (the car's middle) and a, the way they face
//   rows     lines of bays: `to` is the way a car drives in nose first, x and y where the row's mouth
//            starts (its left or upper end), `depth` the room behind the mouth, `bays` the sizes in order.
//            Whatever a bay leaves of the depth becomes a flower bed. `via` is for the computer: the x
//            of the lane it takes from the entry to reach this row's aisle. `aisle` is that aisle's width.
//   beds     flower beds [x, y, w, h], in the way like walls (with a tree if there's room)
//   pillars  [x, y] of columns holding up the roof
//   look     its colours: floor, lines, the wall round it, and what stands in its beds (art.js PROPS)
import { scope } from "../../i18n.js";

const { msg } = scope("parque");
// The sizes of bay, with the letter painted on the ground.
export const SIZES = {
  S: { len: 3.8, wid: 2.6, letter: msg("S") },
  M: { len: 5.2, wid: 2.95, letter: msg("M") },
  L: { len: 6.6, wid: 3.5, letter: msg("L") },
};
export const PILLAR = .5;

export const LOTS = [
  {
    id: "market", name: msg("Street market"), w: 34, h: 22.4, entry: { x: 3.4, y: 11.2, a: 0 },
    look: { floor: "#a9a296", line: "#fbf7ec", wall: "#c98d63", bed: "bed" },
    rows: [
      { to: "up", x: 8.3, y: 6.6, depth: 6.6, bays: "MSMLMSML", aisle: 9.2 },
      { to: "down", x: 8.3, y: 15.8, depth: 6.6, bays: "MLMSLMSM", aisle: 9.2 },
    ],
    beds: [[0, 0, 8, 6.6], [0, 15.8, 8, 6.6]],
  },
  {
    id: "basement", name: msg("Basement"), w: 22.6, h: 34, entry: { x: 11.3, y: 30.6, a: -Math.PI / 2 },
    look: { floor: "#59606f", line: "#f1c84b", wall: "#8b93a3", bed: "kerb" },
    rows: [
      { to: "left", x: 6.6, y: 8.2, depth: 6.6, bays: "LMSMLM", aisle: 9.4 },
      { to: "up", x: 6.6, y: 6.6, depth: 6.6, bays: "LMS", aisle: 9.4 },
      { to: "right", x: 16, y: 8.2, depth: 6.6, bays: "MLMSLM", aisle: 9.4 },
    ],
    beds: [[0, 0, 6.3, 6.6], [16.3, 0, 6.3, 6.6], [0, 27, 6.4, 7], [16.2, 27, 6.4, 7]],
    pillars: [[5.2, 14.65], [5.2, 20.2], [17.4, 14.65], [17.4, 20.2]],
  },
  {
    id: "super", name: msg("Supermarket"), w: 32.4, h: 34.2, entry: { x: 3.4, y: 29.9, a: 0 },
    look: { floor: "#7f8894", line: "#ffffff", wall: "#d6d0c2", bed: "bed" },
    rows: [
      { to: "up", x: 9.8, y: 6.6, depth: 6.6, bays: "MLMSMLM", aisle: 8.6, via: 5.4 },
      { to: "down", x: 9.8, y: 15.2, depth: 5.2, bays: "MSMMMSM", aisle: 8.6, via: 5.4 },
      { to: "up", x: 9.8, y: 25.6, depth: 5.2, bays: "SMMSMMM", aisle: 8.6 },
    ],
    beds: [[0, 0, 9.5, 6.6]],
  },
];

const TO = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 };
const built = new Map();
// The bays of a car park, and what stands in the way: `bays` [{x, y, a, len, wid, size, row}] with x, y
// the middle and a the way in; `beds` and `pillars` as rectangles {x, y, w, h}.
export function lotOf(i) {
  const L = LOTS[i] || LOTS[0];
  if (built.has(L.id)) return built.get(L.id);
  const bays = [], beds = (L.beds || []).map(([x, y, w, h]) => ({ x, y, w, h }));
  for (const row of L.rows) {
    const a = TO[row.to], dx = Math.round(Math.cos(a)), dy = Math.round(Math.sin(a));
    let along = 0;
    for (const size of row.bays) {
      const { len, wid } = SIZES[size], mid = along + wid / 2;
      bays.push({ x: row.x + (dx ? dx * len / 2 : mid), y: row.y + (dy ? dy * len / 2 : mid), a, len, wid, size, row });
      const left = row.depth - len;
      if (left > .3) {
        const cx = row.x + (dx ? dx * (len + left / 2) : mid), cy = row.y + (dy ? dy * (len + left / 2) : mid);
        const w = dx ? left : wid, h = dy ? left : wid;
        beds.push({ x: cx - w / 2, y: cy - h / 2, w, h });
      }
      along += wid;
    }
  }
  const pillars = (L.pillars || []).map(([x, y]) => ({ x: x - PILLAR / 2, y: y - PILLAR / 2, w: PILLAR, h: PILLAR }));
  const lot = { ...L, bays, beds, pillars };
  built.set(L.id, lot);
  return lot;
}
