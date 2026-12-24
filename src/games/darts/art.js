// Darts' pictures, made of the board's own table (board.js): the board on the card and in
// the room is the same one, and so is the dart.
import { BEDS, R, outline } from "./board.js";

export const COLORS = { black: "#2a2623", cream: "#f3e3bd", red: "#d63a2f", green: "#2e8b4f", ring: "#3b2a1e", wire: "#c9cdd0", number: "#f7f4ea", steel: "#c9cdd0", barrel: "#8b9196" };
export const bedColor = ({ n, m, i }) => n === 25 ? (m === 2 ? COLORS.red : COLORS.green) : m === 1 ? (i % 2 ? COLORS.cream : COLORS.black) : (i % 2 ? COLORS.green : COLORS.red);

const f = v => +v.toFixed(1);
const bed = (b, k, fill) => `<path d="M${outline(b).map(([x, y]) => `${f(x * k)} ${f(-y * k)}`).join("L")}Z" fill="${fill}"/>`;
// The board round (0, 0), its rim at radius 10.
export const board = () => `<circle r="10" fill="${COLORS.ring}"/>${BEDS.map(b => bed(b, .86 * 10 / R.double[1], bedColor(b))).join("")}`;
// A dart lying along x with its tip at (0, 0), 15 long.
export const dart = color => `<path d="M0 0H-4" stroke="${COLORS.steel}" stroke-width=".5"/><path d="M-3.6 -.7H-8.6V.7H-3.6Z" fill="${COLORS.barrel}"/><path d="M-8.6 0H-12" stroke="${COLORS.steel}" stroke-width=".7"/><path d="M-11 0L-12.5 -2.2H-16L-15 0L-16 2.2H-12.5Z" fill="${color}"/>`;

export const dartPic = color => `<svg viewBox="-16.5 -2.7 17 5.4" aria-hidden="true">${dart(color)}</svg>`;
// Cricket's marks: a stroke, a cross, and a ring round it once closed.
export const markPic = n => `<svg viewBox="-5 -5 10 10" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">${["", "M-2.4 2.4L2.4 -2.4", "M-2.4 2.4L2.4 -2.4M-2.4 -2.4L2.4 2.4", "M-2 2L2 -2M-2 -2L2 2"].slice(n, n + 1).map(d => d && `<path d="${d}"/>`)}${n === 3 ? `<circle r="4.1"/>` : ""}</g></svg>`;

export const ICON = `<svg viewBox="-11 -11 22 22" aria-hidden="true">${board()}<g transform="translate(-.2 -5.2) rotate(-128) scale(.8)">${dart("#2f6db0")}</g></svg>`;
