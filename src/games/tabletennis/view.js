// Two views of one game: a device with a player's seat is that player's paddle (paddle.js), any other one
// shows the table (table.js).
import { net } from "./rules.js";
import { makeTable } from "./table.js";
import { makePaddle } from "./paddle.js";
import { files, makeFiles } from "./files.js";
import { scope } from "../../i18n.js";

let stage, shown = null, kind = "", kept = null;   // kept: {box, close}, the files where there is no table to show them
const { msg } = scope("tabletennis");

export const view = {
  latest: true, files,
  mount(s) { view.gone(); stage = s; },
  gone() { if (shown) shown.close(); shown = null; kind = ""; },
  shelf(box) {
    if (kept && kept.box !== box) { kept.close(); kept = null; }
    if (shown && shown.shelf) shown.shelf(box);
    else if (box && !kept) kept = { box, ...makeFiles(box) };
  },
  render(g, ctx) {
    const seat = ctx.mine.find(i => i < 2 && !g.robot[i]), want = seat === undefined ? "table" : "paddle" + seat;
    if (kind !== want) {
      if (shown) shown.close();
      kind = want;
      shown = seat === undefined ? makeTable(stage) : makePaddle(stage, seat);
    }
    shown.render(g, ctx);
  },
  busy: () => !!(shown && shown.busy && shown.busy()),
  live(seat, data, when) { if (shown && data && (seat === 0 || seat === 1)) shown.live(seat, data, net.acts(data), when); },
};

// ---- Controller (src/pad) -------------------------------------------------------------------------

view.pad = { none: msg("Your phone is the paddle here: the game follows how you move it, which a controller can't tell the browser.") };
