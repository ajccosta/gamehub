// The cars that turn up, one entry each. Sizes are in metres; `bay` is the size of bay that suits it
// (lots.js SIZES), `weight` how often it comes among those of its size. How it drives: `top` speed
// (m/s), `pull` acceleration, `lock` how far the wheels turn (radians at a crawl).
//
// `parts` is its picture (art.js): boxes stacked from the ground up, that may narrow towards the top.
// Each is [from, to, half its width] at the bottom, the same at the top (along the car, nose at +1 and
// tail at -1, as fractions of half its length; widths as fractions of half its width), the heights it
// spans, and the colour of its top, sides, front and back. "body" is the car's own paint.
import { scope } from "../../i18n.js";

const { msg } = scope("parque");
const GLASS = "#33475a", DARK = "#2f3440", WHITE = "#f4f0e6";
const body = (z0, z1, cut = .97) => [[-1, 1, 1], [-cut, cut, .94], [z0, z1], "body", "body", "body", "body"];
const cabin = (b0, b1, t0, t1, z0, z1) => [[b0, b1, .88], [t0, t1, .74], [z0, z1], "body", GLASS, GLASS, GLASS];

export const CARS = {
  mini:   { name: msg("Mini"), bay: "S", weight: 2, len: 3.1, wid: 1.6, top: 8.5, pull: 8, lock: .98, parts: [body(.25, .85), cabin(-.86, .5, -.72, .22, .85, 1.45)] },
  buggy:  { name: msg("Buggy"), bay: "S", weight: 1, len: 3.3, wid: 1.7, top: 9.5, pull: 9, lock: .93, parts: [body(.3, .8, .9), [[-.6, .25, .8], [-.55, .15, .8], [.8, .95], DARK, DARK, DARK, DARK], [[-.62, -.5, .8], [-.62, -.5, .7], [.95, 1.4], WHITE, WHITE, WHITE, WHITE]] },
  hatch:  { name: msg("Hatchback"), bay: "M", weight: 3, len: 4.3, wid: 1.8, top: 8.5, pull: 7.5, lock: .93, parts: [body(.25, .85), cabin(-.92, .4, -.75, .1, .85, 1.45)] },
  saloon: { name: msg("Saloon"), bay: "M", weight: 3, len: 4.7, wid: 1.85, top: 8.5, pull: 7, lock: .93, parts: [body(.25, .82), cabin(-.68, .38, -.45, .1, .82, 1.4)] },
  sports: { name: msg("Sports car"), bay: "M", weight: 1, len: 4.5, wid: 1.9, top: 11, pull: 11, lock: .90, parts: [body(.2, .7, .94), cabin(-.6, .25, -.4, -.02, .7, 1.12), [[-.98, -.86, .95], [-.98, -.86, .95], [.86, .96], "body", "body", "body", "body"]] },
  van:    { name: msg("Van"), bay: "L", weight: 2, len: 5.7, wid: 2.1, top: 7.5, pull: 6, lock: .95, parts: [body(.28, 1.05), [[-.98, .72, .94], [-.96, .42, .86], [1.05, 2.15], "body", "body", GLASS, "body"]] },
  pickup: { name: msg("Pickup"), bay: "L", weight: 2, len: 5.6, wid: 2, top: 8, pull: 7, lock: .95, parts: [body(.35, 1), [[-.92, -.18, .78], [-.92, -.18, .78], [1, 1.02], DARK, DARK, DARK, DARK], cabin(-.12, .5, -.02, .24, 1, 1.65)] },
  limo:   { name: msg("Limousine"), bay: "L", weight: 1, len: 6.1, wid: 1.9, top: 8.5, pull: 6.5, lock: 1.02, parts: [body(.25, .82), cabin(-.76, .5, -.6, .28, .82, 1.38)] },
};
export const CAR_KEYS = Object.keys(CARS);
export const PAINTS = ["#e2574c", "#3f86d8", "#f1b93a", "#4fae72", "#f3ede0", "#8a66c9", "#ef8a3c", "#4bb8bd", "#8d97a5"];
