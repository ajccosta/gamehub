// Touch Hockey's sounds: air hockey's (../airhockey/sounds.js), lighter and higher.
import { hockeySounds } from "../airhockey/sounds.js";
import { W, H, PR } from "./rules.js";

export const SOUNDS = hockeySounds({ W, H, PR, full: 2, f: 1500 });
