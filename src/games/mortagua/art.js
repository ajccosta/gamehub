// Mortágua's pictures: flat shapes on small grids, used by the card icon, the arena and the HUD alike.
// Figures stand on (0, 0) facing right, 10 units wide and 12 tall (the view flips them to face left);
// item pictures fill a 10×10 tile. A new weapon or pickup is one entry in ITEMS, keyed like WEAPONS.

export const COLORS = { floor: "#d9cfbd", floor2: "#cfc4b0", wall: "#6f6253", wallTop: "#8a7b69", blood: "#9b2c22", fire: "#f08a24", flame: "#ffd24a" };

const SKIN = { person: "#f0c9a0", zombie: "#9cba74", devil: "#c8392d" };

// A box-headed figure: legs, body in `shirt`, a square head of `skin` with eyes, arms per kind.
function figure(skin, shirt, eye, extra = "") {
  return `<rect x="-3" y="-3.2" width="2.2" height="3.2" fill="#3a3530"/><rect x=".8" y="-3.2" width="2.2" height="3.2" fill="#3a3530"/>
    <rect x="-3.6" y="-7.8" width="7.2" height="5" rx=".6" fill="${shirt}"/>
    <rect x="-3.2" y="-12.6" width="6.4" height="5.2" rx=".7" fill="${skin}"/>
    <rect x=".6" y="-11" width="1" height="1.3" fill="${eye}"/><rect x="2" y="-11" width="1" height="1.3" fill="${eye}"/>${extra}`;
}

export const FIGURES = {
  person: color => figure(SKIN.person, color, "#2a2420"),
  // Zombies hold their arms out in front; devils have horns.
  zombie: () => figure(SKIN.zombie, "#6b6880", "#c8392d", `<rect x="2" y="-7.4" width="4.4" height="1.5" rx=".5" fill="${SKIN.zombie}"/>
    <path d="M-3.6 -4.2 -2 -2.8 -.6 -4.2" fill="none" stroke="#4d4a60" stroke-width=".6"/>`),
  devil: () => figure(SKIN.devil, "#5e1a18", "#ffd24a", `<path d="M-2.8 -12.6 -2.2 -14.4 -1.2 -12.6zM1.4 -12.6 2.4 -14.4 2.9 -12.6z" fill="#3a1210"/>
    <rect x="2" y="-7.4" width="3.6" height="1.5" rx=".5" fill="${SKIN.devil}"/>`),
};

// Items on a 10×10 tile: weapons (the HUD, pickups and the gun in a figure's hand), barricades and pickups.
export const ITEMS = {
  pistol: `<path d="M2 3.6h6v1.8H4.4l-.6 2.8H2.4l.4-2.8H2z" fill="#3b3f46"/>`,
  uzi: `<path d="M1.4 3.4h7.4v1.6H6.2l-.4 3.4H4.6L4.8 5H3.4l-.6 1.6H1.6l.4-1.6h-.6z" fill="#2f3338"/><rect x="4.9" y="5" width="1" height="2.4" fill="#596068"/>`,
  shotgun: `<rect x="1" y="3.6" width="8.2" height="1.2" fill="#3b3f46"/><path d="M1 4.6h3.4l-.8 2.4H1z" fill="#8a5a2e"/><rect x="5" y="4.8" width="2.4" height=".9" fill="#8a5a2e"/>`,
  grenade: `<ellipse cx="5" cy="5.8" rx="2.6" ry="2.9" fill="#4d5a3a"/><rect x="4.2" y="1.8" width="1.6" height="1.4" fill="#2f3338"/><rect x="5.8" y="2.2" width="2" height=".8" fill="#8a8f96"/><rect x="3.4" y="5" width="3.2" height=".6" fill="#3a4530"/>`,
  rocket: `<rect x="1" y="3.4" width="8" height="2.2" rx=".4" fill="#4d5a3a"/><path d="M9 3.2l.8 1.3-.8 1.3z" fill="#c8442f"/><rect x="3.4" y="5.6" width="1.2" height="1.8" fill="#2f3338"/>`,
  railgun: `<rect x=".8" y="3.6" width="8.6" height="1.4" fill="#3b3f46"/>${[2.6, 4.6, 6.6].map(x => `<rect x="${x}" y="3.1" width="1" height="2.4" rx=".3" fill="#3aa0e0"/>`).join("")}<path d="M.8 4.8h2.6l-.6 2.6H.8z" fill="#2f3338"/>`,
  // A wall of crates and an explosive barrel: things a player puts down.
  crate: `<rect x="1.4" y="1.4" width="7.2" height="7.2" rx=".4" fill="#b98b4e"/><path d="M1.8 1.8 8.2 8.2M8.2 1.8 1.8 8.2" stroke="#8a6232" stroke-width=".8"/>
    <rect x="1.4" y="1.4" width="7.2" height="7.2" rx=".4" fill="none" stroke="#8a6232" stroke-width=".7"/>`,
  barrel: `<rect x="2.6" y="1.4" width="4.8" height="7.2" rx="1" fill="#c8442f"/><rect x="2.6" y="3.3" width="4.8" height=".7" fill="#7d2219"/><rect x="2.6" y="6" width="4.8" height=".7" fill="#7d2219"/>`,
  // A mine and a charge pack: flat things put down and walked over until they go off.
  mine: `<ellipse cx="5" cy="6" rx="3.6" ry="2" fill="#4a4f45"/><ellipse cx="5" cy="5.4" rx="2.4" ry="1.2" fill="#6b7062"/><circle cx="5" cy="5.2" r=".7" fill="#d23b2f"/>`,
  charge: `<rect x="1.6" y="3" width="6.8" height="4.6" rx=".4" fill="#c9b27a"/><rect x="1.6" y="6.2" width="6.8" height=".7" fill="#7d2219"/><rect x="3.4" y="3.7" width="3.2" height="1.8" fill="#2f3338"/><rect x="3.9" y="4.2" width="2.2" height=".8" fill="#e04a3a"/>`,
  health: `<rect x="1.4" y="1.4" width="7.2" height="7.2" rx="1" fill="#fff"/><path d="M4.1 2.8h1.8v1.3h1.3v1.8H5.9v1.3H4.1V5.9H2.8V4.1h1.3z" fill="#d23b2f"/>`,
  ammo: `<rect x="1.4" y="2.4" width="7.2" height="5.6" rx=".6" fill="#6e7b3c"/>${[2.6, 4.4, 6.2].map(x => `<rect x="${x}" y="3.4" width="1.2" height="3" rx=".5" fill="#e0b83c"/>`).join("")}`,
};

// An item as a little picture of its own (HUD buttons, the legend).
export const itemSvg = (k, cls = "mt-ico") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${ITEMS[k]}</svg>`;

// The arena's walls, one tile `t` wide at (x, y): a block with a lighter top.
export const wallTile = (x, y, t) => `<rect x="${x}" y="${y}" width="${t}" height="${t}" fill="${COLORS.wall}"/><rect x="${x}" y="${y}" width="${t}" height="${t * .7}" fill="${COLORS.wallTop}"/>`;

// Things in flight, round (0, 0), keyed like the shots: a devil's fireball, a rocket, a grenade (its
// own picture, smaller).
export const SHOTS = {
  fire: `<circle r="3" fill="${COLORS.fire}"/><circle r="1.6" fill="${COLORS.flame}"/>`,
  rocket: `<circle r="1.8" fill="#4d5a3a"/><circle r=".9" fill="${COLORS.flame}"/>`,
  grenade: `<g transform="translate(-2.5 -2.9) scale(.5)">${ITEMS.grenade}</g>`,
};

// A figure of `kind` standing at (x, y), facing left when `left`, holding item `gun` (persons only).
export function standing(kind, x, y, { color = "#2f7de1", left = false, gun = null } = {}) {
  const held = gun ? `<g transform="translate(-.5 -8.6) scale(.62)">${ITEMS[gun]}</g>` : "";
  return `<g transform="translate(${x} ${y}) scale(${left ? -1 : 1} 1)">${FIGURES[kind](color)}${held}</g>`;
}

// The card icon: two players back to back in a walled yard, zombies and a devil closing in.
const T = 8;
export const icon = `<svg viewBox="0 0 64 48" aria-hidden="true">
  <rect width="64" height="48" rx="4" fill="${COLORS.floor}"/>
  ${[[0, 0], [8, 0], [48, 0], [56, 0], [0, 8], [56, 8], [0, 40], [56, 40], [56, 32], [24, 40], [32, 40]].map(([x, y]) => wallTile(x, y, T)).join("")}
  <g transform="translate(-2 2) scale(1.3)">
    ${standing("zombie", 9, 22)}${standing("devil", 40, 16, { left: true })}${standing("zombie", 44, 30, { left: true })}
    ${standing("person", 20, 27, { color: "#e8473f", left: true, gun: "shotgun" })}${standing("person", 28, 28, { color: "#2f7de1", gun: "pistol" })}
  </g></svg>`;
