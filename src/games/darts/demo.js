// The hover preview's players: the computers', with a hand good enough to look at.
import { play } from "./ai.js";

export const demo = g => g.done ? null : { seat: g.turn, action: play(g, g.turn, 11) };
