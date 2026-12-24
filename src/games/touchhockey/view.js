// Touch Hockey's table: air hockey's view (../airhockey/view.js) with Touch Hockey's rules and pictures.
import * as rules from "./rules.js";
import * as art from "./art.js";
import { SOUNDS } from "./sounds.js";
import { makeView } from "../airhockey/view.js";

export const view = makeView(rules, art, SOUNDS);
