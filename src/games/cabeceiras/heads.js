// The heads to play as: invented people of the village team, one entry each. `run`, `jump` and `kick`
// multiply what everyone has; what one gains in one it gives up in another. `svg` draws the head as
// flat shapes on a skull of radius 10 round (0, 0), looking right: `back` behind the skull, `front` over it.
import { msg } from "./words.js";

const eye = (x = 4.2, y = -1.4) => `<circle cx="${x}" cy="${y}" r="1.9" fill="#fff"/><circle cx="${x + .7}" cy="${y}" r=".95" fill="#23282e"/>`;
const nose = c => `<circle cx="9.6" cy="1.2" r="1.7" fill="${c}"/>`;
const mouth = (d = "M4 5.4Q6.4 6.8 8 5") => `<path d="${d}" fill="none" stroke="#7d2f2a" stroke-width="1" stroke-linecap="round"/>`;
const ear = c => `<circle cx="-2.6" cy="1.4" r="2" fill="${c}"/>`;

export const HEADS = [
  { id: "zeca", name: msg("Zeca"), run: 1, jump: 1, kick: 1, skin: "#e8b48c", dark: "#d49a70",
    back: "", front: c => `<path d="M-10 -1.5A10 10 0 0 1 8.6 -5L12.6 -4.2Q13 -2.8 11.6 -2.8L-8.4 -2.8Z" fill="#6f6253"/>${ear(c)}${eye(4.4, .2)}<path d="M4.4 4.4Q7.4 2.6 10 4.2Q9 6.4 6.8 5.8Q4.6 6.6 4.4 4.4Z" fill="#3b2d23"/>` },
  { id: "adosinda", name: msg("Adosinda"), run: .94, jump: 1, kick: 1.08, skin: "#f0c8a4", dark: "#dcae86",
    back: `<circle cx="-7.4" cy="-8" r="4.6" fill="#c9ccd1"/>`, front: c => `<path d="M-9.8 2A10 10 0 0 1 7.4 -6.8Q2 -5.4 -2 -5.2Q-5.6 -3 -5.8 3Z" fill="#c9ccd1"/>${ear(c)}${eye()}<circle cx="4.6" cy="-1.4" r="2.8" fill="none" stroke="#9c3b8a" stroke-width=".9"/><path d="M1.8 -1.4L-3 -.6" stroke="#9c3b8a" stroke-width=".9"/>${mouth()}` },
  { id: "tufao", name: msg("Tufão"), run: 1.08, jump: .97, kick: .95, skin: "#8a5a3c", dark: "#74492f",
    back: `<g fill="#2a211d"><circle cx="-8" cy="-4" r="5"/><circle cx="-3.4" cy="-9.4" r="5"/><circle cx="3" cy="-9.4" r="4.4"/><circle cx="-9.4" cy="1.6" r="3.6"/></g>`, front: c => `<path d="M-9.4 -3.4A10 10 0 0 1 7.8 -6.2L7.2 -4.2L-9.8 -.6Z" fill="#e8473f"/>${ear(c)}${eye(4.4, 0)}${mouth("M3.4 5Q6 7.6 8.2 4.6")}` },
  { id: "lita", name: msg("Lita"), run: 1.03, jump: 1.05, kick: .92, skin: "#f0c8a4", dark: "#dcae86",
    back: `<path d="M-6 -7Q-16 -6 -14 6Q-10 4 -7 0Z" fill="#d9742b"/>`, front: c => `<path d="M-9.9 1A10 10 0 0 1 8.4 -5.4Q3 -4.2 .4 -6.6Q-2.4 -2.6 -7 -1.8Z" fill="#d9742b"/><circle cx="-7.4" cy="-5.6" r="1.7" fill="#2f7de1"/>${ear(c)}${eye()}${mouth()}` },
  { id: "barbas", name: msg("Barbas"), run: .92, jump: .97, kick: 1.12, skin: "#dca27a", dark: "#c68a62",
    back: "", front: c => `<path d="M-6.6 0Q-8.6 12 2 12.8Q10.6 12 9.6 3.4Q7 1.8 4.6 3.4Q-1 4.6 -2.6 0Z" fill="#4a3226"/>${ear(c)}${eye()}<path d="M2.4 -4.2L6.8 -3.8" stroke="#4a3226" stroke-width="1.2"/>${mouth("M4.6 6Q6.4 6.8 7.8 5.8")}` },
  { id: "crista", name: msg("Crista"), run: 1.02, jump: 1.08, kick: .92, skin: "#e8b48c", dark: "#d49a70",
    back: `<path d="M-9 -4L-12 -9L-6.6 -8.4L-6.4 -14L-2 -10L.6 -15.4L3.2 -10L7.6 -12L6.4 -7Z" fill="#3f9150"/>`, front: c => `${ear(c)}<circle cx="-2.6" cy="3.6" r=".9" fill="#f2c230"/>${eye()}<path d="M2 -4.6L6.8 -3" stroke="#3b2d23" stroke-width="1.2"/>${mouth("M4 5.6L8 5.2")}` },
  { id: "gil", name: msg("Gil"), run: 1.05, jump: .95, kick: 1, skin: "#f3d0b0", dark: "#e0b792",
    back: "", front: c => `<path d="M-9.8 -2A10 10 0 0 1 7.6 -6.6L4 -3.6L2 -6L-1 -2.8L-3.6 -5L-6 -.6L-8.4 -1.6Z" fill="#f2c230"/>${ear(c)}${eye()}<g fill="#d98a5c"><circle cx="5" cy="2.4" r=".6"/><circle cx="7" cy="3" r=".6"/><circle cx="3.4" cy="3" r=".6"/></g>${mouth("M3.8 5.2Q6.6 8 8.2 4.8")}` },
  { id: "noite", name: msg("Noite"), run: .97, jump: 1.08, kick: .97, skin: "#5f3e2c", dark: "#4d3022",
    back: `<path d="M-9 -4Q-13 4 -9.4 9Q-6 9 -5 4Z" fill="#1d1a22"/>`, front: c => `<path d="M-9.9 2A10 10 0 0 1 9 -4.2Q4 -7.6 -1 -5Q-5 -3 -6 4Z" fill="#1d1a22"/>${eye()}<circle cx="-4" cy="4.6" r="1.2" fill="#f2c230"/>${mouth()}` },
];
// Draws head h: a skull of radius 10 with everything on it.
export const headSvg = h => `${h.back}<circle r="10" fill="${h.skin}"/>${nose(h.dark)}${h.front(h.dark)}`;
export const headOf = i => HEADS[i] || HEADS[0];
