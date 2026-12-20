// The pitch on screen, for both soccer views: the shared table (../board.js) drawn as the pitch, with
// room round it for the goals; `flip` puts team 1's goal nearest.
import { W, H } from "./pitch.js";
import { pitch } from "./art.js";
import { makeBoard } from "../board.js";

export { group, put, orient, toBoard as toPitch, screenDir } from "../board.js";

export const makePitch = cls => makeBoard(cls, pitch(), { w: W, h: H, padX: 7, padY: 11 });
