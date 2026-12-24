// The feats (achievements), one entry each: shown when they happen, listed with the result, and paid for in
// the championship. `on` is when `test` is asked: "goal" about the goal just scored, "end" about the match
// `seat` just won. A goal is {s: who scored it, by: who touched it last, how: "boot" or "head", air: whether
// they were off the ground, x: how far from their own goal they touched it, own, left, late}.
import { msg } from "./words.js";

const size = (s, seat) => s.eff.filter(e => e.s === seat).map(e => e.k);
export const FEATS = [
  { id: "far", name: msg("From your own half"), on: "goal", test: (s, g) => !g.own && g.x < 380 },
  { id: "volley", name: msg("Kicked in mid-air"), on: "goal", test: (s, g) => !g.own && g.air && g.how === "boot" },
  { id: "header", name: msg("Flying header"), on: "goal", test: (s, g) => !g.own && g.air && g.how === "head" && g.x > 480 },
  { id: "early", name: msg("Goal in the first five seconds"), on: "goal", test: (s, g) => g.played < 5000 },
  { id: "late", name: msg("Goal in the last five seconds"), on: "goal", test: (s, g) => g.left > 0 && g.left < 5000 },
  { id: "gift", name: msg("Forced an own goal"), on: "goal", test: (s, g) => g.own },
  { id: "tiny", name: msg("Scored while tiny"), on: "goal", test: (s, g) => size(s, g.s).includes("shrink") },
  { id: "giant", name: msg("Scored while a giant"), on: "goal", test: (s, g) => size(s, g.s).includes("grow") },
  { id: "needle", name: msg("Scored in a small goal"), on: "goal", test: (s, g) => size(s, 1 - g.s).includes("goalMe") },
  { id: "goat", name: msg("Scored with the goat watching"), on: "goal", test: s => s.things.some(o => o.k === "goat") },
  { id: "clean", name: msg("Nothing let in"), on: "end", test: (s, seat) => s.score[1 - seat] === 0 },
  { id: "comeback", name: msg("Won from three goals down"), on: "end", test: (s, seat) => s.worst[seat] >= 3 },
];
export const featOf = id => FEATS.find(f => f.id === id);
