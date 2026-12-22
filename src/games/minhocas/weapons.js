// Minhocas' weapons, one table that the rules, the computer, the picker and the pictures (art.js, same
// keys) all read. A new weapon is one more entry, and a picture. `kind` is how it's used (LAUNCH, sim.js):
//   throw     flies off along the aim at the charged power
//   ray       hits the first thing along the aim at once
//   bat       knocks away whoever stands in reach
//   drop      left at the worm's feet, going off when the retreat is over
//   strike    `count` bombs from the sky over a spot picked on the map
//   teleport  the worm moves to a spot picked on the map
// What goes off: r (crater and reach), dmg at its centre, push (how fast it throws a worm). In flight:
// wind (feels it), bounce (keeps this much of its speed off the ground, until the fuse runs out; without
// it the first touch sets it off), pic (what it looks like, if not the weapon), split (what it bursts into). fuse: the player picks 1–5 s.
//   name: shown with tr    ammo: shots per team, -1 for no end    shots: how many the turn gives    retreat: ms to walk after
import { scope } from "../../i18n.js";

const { msg } = scope("minhocas");
export const FUSES = [1, 2, 3, 4, 5];
const RETREAT = 3000;

export const WEAPONS = {
  bazooka: { name: msg("Bazooka"), kind: "throw", pic: "rocket", wind: true, r: 44, dmg: 48, push: 5.5, ammo: -1, retreat: RETREAT },
  grenade: { name: msg("Grenade"), kind: "throw", bounce: .5, fuse: true, r: 44, dmg: 48, push: 5.5, ammo: -1, retreat: RETREAT },
  cluster: { name: msg("Cluster bomb"), kind: "throw", bounce: .45, fuse: true, r: 26, dmg: 20, push: 3.5, ammo: 3, retreat: RETREAT,
    split: { v: [[-2.4, -3.2], [-1.2, -4], [0, -4.4], [1.2, -4], [2.4, -3.2]], pic: "bomblet", r: 26, dmg: 22, push: 3.5 } },
  shotgun: { name: msg("Shotgun"), kind: "ray", r: 11, dmg: 25, push: 2.8, ammo: -1, shots: 2, retreat: RETREAT },
  dynamite: { name: msg("Dynamite"), kind: "drop", r: 72, dmg: 75, push: 8, ammo: 1, retreat: 5000 },
  bat: { name: msg("Bat"), kind: "bat", reach: 28, dmg: 30, push: 6, ammo: 2, retreat: RETREAT },
  strike: { name: msg("Air strike"), kind: "strike", count: 5, gap: 26, pic: "rocket", r: 32, dmg: 30, push: 4, ammo: 1, retreat: RETREAT },
  teleport: { name: msg("Teleport"), kind: "teleport", ammo: 2, retreat: 0 },
};
export const WEAPON_KEYS = Object.keys(WEAPONS);
// What the player gives each kind: a direction, a charged power, a spot on the map.
export const aims = w => ["throw", "ray", "bat"].includes(WEAPONS[w].kind);
export const charges = w => WEAPONS[w].kind === "throw";
export const targets = w => ["strike", "teleport"].includes(WEAPONS[w].kind);
