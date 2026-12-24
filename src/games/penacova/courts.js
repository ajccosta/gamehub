// Penacova's courts. A new one is one entry: how much of its speed the shuttle keeps off the end wall
// (`bounce`; nothing is ever out), how strong the wind can blow (`wind`, another one every point), and
// its colours; what stands behind it is SCENES[id] in art.js.
import { scope } from "../../i18n.js";

const { msg } = scope("penacova");

export const COURTS = [
  { id: "hall", name: msg("Sports hall"), bounce: .7, wind: 0, sky: "#e8d9bd", floor: "#c98d4e", line: "#fff6e2", wall: "#9c6b3a" },
  { id: "river", name: msg("River beach"), bounce: .2, wind: 0, sky: "#bfe3ee", floor: "#e6cf98", line: "#ffffff", wall: "#5d8a4a" },
  { id: "hill", name: msg("Windmill hill"), bounce: .45, wind: 110, sky: "#cfe0f5", floor: "#8db56a", line: "#f5fbe9", wall: "#8a7b69" },
];
// By id, or by its place in the list (as the lobby keeps it).
export const courtOf = k => COURTS.find(c => c.id === k) || COURTS[k] || COURTS[0];
