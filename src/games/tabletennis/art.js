// Table tennis's pictures: one table of flat shapes and colours that the card icon and the 3D view both
// draw from. The paddle lies in its own plane, in cm: x across, y from the hand to the tip.
export const COLORS = {
  table: "#2b6cb0", line: "#f4f7fb", edge: "#1d4c80", net: "#e8edf3", post: "#39424e", floor: "#c96f4a", far: "#a85a3b", wall: "#27333f",
  ball: "#ffd23f", front: "#d8402f", back: "#23272e", wood: "#d9a464", grip: "#8a5a34",
};

const round = (r, tall, n) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n; return [r * Math.sin(a), r * tall * Math.cos(a)]; });
// Its parts from the back to the front of the drawing: outline points and a colour from COLORS.
export const PADDLE = [
  { color: "wood", points: [[-3.6, -5.5], [3.6, -5.5], [1.5, -9.5], [-1.5, -9.5]] },
  { color: "grip", points: [[-1.5, -9], [1.5, -9], [1.8, -18], [-1.8, -18]] },
  { color: "front", points: round(8, 1.06, 36) },
];

const shape = (points, fill) => `<path d="M${points.map(([x, y]) => `${+x.toFixed(1)} ${+(-y).toFixed(1)}`).join("L")}Z" fill="${fill}"/>`;
export const paddle = () => PADDLE.map(p => shape(p.points, COLORS[p.color])).join("");
export const icon = `<svg viewBox="0 0 48 48" aria-hidden="true">
  <path d="M10 23H38L47 41H1Z" fill="${COLORS.table}"/><path d="M1 41H47V44H1Z" fill="${COLORS.edge}"/>
  <path d="M23.4 23H24.6L25.2 41H22.8Z" fill="${COLORS.line}"/><path d="M4 27H44V34H4Z" fill="${COLORS.net}" fill-opacity=".75"/><path d="M3 26H45V28H3Z" fill="${COLORS.line}"/>
  <g transform="translate(16 15) rotate(-28) scale(1.15)">${paddle()}</g><circle cx="35" cy="11" r="4" fill="${COLORS.ball}"/></svg>`;
