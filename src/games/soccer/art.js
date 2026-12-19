// Soccer's pictures, flat shapes on the pitch's own units, used by both games' card icons and their
// pitches alike. Pieces are drawn round (0, 0): place them with a transform.
import { W, H, GOAL } from "./pitch.js";

export const COLORS = { grass: "#3f9150", stripe: "#4a9c5a", line: "#f4f7f2", net: "#dfe6dc", ball: "#f7f7f2", patch: "#23282e", computer: ["#8a8f98", "#2f3540"], aim: "#f4f7f2" };

// The pitch: mown stripes, the lines, the boxes and a goal behind each end line.
export function pitch() {
  const c = COLORS, lw = 0.9, box = (w, d, y, dir) => `<rect x="${W / 2 - w / 2}" y="${dir > 0 ? y : y - d}" width="${w}" height="${d}" fill="none" stroke="${c.line}" stroke-width="${lw}"/>`;
  const stripes = Array.from({ length: 10 }, (_, i) => i % 2 ? `<rect x="0" y="${i * H / 10}" width="${W}" height="${H / 10}" fill="${c.stripe}"/>` : "").join("");
  const goal = y => `<rect x="${W / 2 - GOAL / 2}" y="${y}" width="${GOAL}" height="6" fill="${c.net}" stroke="${c.line}" stroke-width="${lw}"/>`;
  return `<rect x="-5" y="-9" width="${W + 10}" height="${H + 18}" rx="4" fill="${c.grass}"/>${stripes}
    ${goal(-6)}${goal(H)}
    <rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${c.line}" stroke-width="${lw}"/>
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="${c.line}" stroke-width="${lw}"/>
    <circle cx="${W / 2}" cy="${H / 2}" r="13" fill="none" stroke="${c.line}" stroke-width="${lw}"/>
    <circle cx="${W / 2}" cy="${H / 2}" r="1.2" fill="${c.line}"/>
    ${box(56, 20, 0, 1)}${box(56, 20, H, -1)}${box(30, 8, 0, 1)}${box(30, 8, H, -1)}`;
}

// The ball: white with a dark patch.
export const ball = r => `<circle r="${r}" fill="${COLORS.ball}"/><circle r="${r * .42}" fill="${COLORS.patch}"/>`;

// A player: a disc in the team's colour, its middle in the player's own (a computer's is dark).
export const player = (r, team, own) => `<circle r="${r}" fill="${team}"/><circle r="${r * .62}" fill="#fff" fill-opacity=".35"/><circle r="${r * .4}" fill="${own || "#000"}" fill-opacity="${own ? 1 : .3}"/>`;

const at = (x, y, svg) => `<g transform="translate(${x} ${y})">${svg}</g>`;
const card = inner => `<svg viewBox="-8 -12 ${W + 16} ${H + 24}" aria-hidden="true">${pitch()}${inner}</svg>`;
// Soccer's card: two players chasing the ball.
export const icon = card(`${at(56, 62, ball(5))}${at(36, 92, player(10, "#e8473f"))}${at(72, 42, player(10, "#2f7de1"))}`);
// Button Soccer's card: a disc about to be flicked at the ball, with its aim.
export const flickIcon = card(`<line x1="40" y1="104" x2="54" y2="72" stroke="${COLORS.aim}" stroke-width="3" stroke-dasharray="5 4"/>
  ${at(58, 62, ball(5))}${at(36, 112, player(12, "#e8473f"))}${at(70, 30, player(12, "#2f7de1"))}`);
