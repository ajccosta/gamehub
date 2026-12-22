// Minhocas' landscapes. One entry each: how the ground is shaped (land.js builds it from the game's seed)
// and what it is painted with (paint.js, view.js and the card icon). A new landscape is one more entry.
//   base   how high the ground stands above the sea bed, on average
//   waves  [wavelength, height] each: the bumps added up, long ones for hills, short ones for roughness
//   gaps   channels of water cut through it       shelves  islands floating above it
//   caves  hollows dug into it, for overhangs and hiding places
import { scope } from "../../i18n.js";

const { msg } = scope("minhocas");
export const THEMES = [
  { id: "garden", name: msg("Vegetable garden"), base: 230, waves: [[420, 190], [150, 70], [46, 16]], gaps: 0, shelves: 2, caves: 3,
    colors: { sky: "#bfe3f2", far: "#a5d3c4", top: "#6aa84a", soil: "#8a5f3c", dot: "#7a5233", edge: "#5c3d26", water: "#3f8fc4" } },
  { id: "dunes", name: msg("Dunes"), base: 200, waves: [[560, 230], [210, 40]], gaps: 1, shelves: 1, caves: 2,
    colors: { sky: "#fbe3b8", far: "#f0cd92", top: "#f3d27a", soil: "#d9a85a", dot: "#cb984b", edge: "#a87434", water: "#3aa6a0" } },
  { id: "islets", name: msg("Islets"), base: 210, waves: [[300, 150], [90, 50], [40, 14]], gaps: 3, shelves: 4, caves: 1,
    colors: { sky: "#cfe9f7", far: "#b4d8ea", top: "#8fbf4d", soil: "#a88a66", dot: "#977a58", edge: "#6f583d", water: "#2f7fb8" } },
  { id: "crags", name: msg("Snowy crags"), base: 250, waves: [[240, 210], [100, 110], [30, 20]], gaps: 1, shelves: 2, caves: 4,
    colors: { sky: "#d9e2f0", far: "#bfcbe0", top: "#f7fafc", soil: "#76809a", dot: "#6a738c", edge: "#4c546b", water: "#365f96" } },
];
