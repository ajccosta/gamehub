// Avelar's pictures, flat shapes on a 10×10 grid. Each character is a figure in a robe with its
// headwear and a mark on the chest (PICS, keyed like ROLES), drawn on a card of its side's colour; the
// card icon, the character card and the end-of-game reveal all draw from here, and so do the tokens
// (TOKENS) on the seats and buttons.
export const COLORS = { good: "#2b8a8f", evil: "#e59a2f", gold: "#f2c14e", red: "#c8322b", skin: "#f1d2b3", shade: "#c9a487", steel: "#aab3bf" };
const C = COLORS;

// Headwear, drawn over (or, for a hood, behind) the face.
const HEADS = {
  hood: robe => ({ back: `<path d="M2.9 6C2.5 2.3 3.6 1.1 5 1.1S7.5 2.3 7.1 6z" fill="${robe}"/>`, front: "" }),
  hat: () => ({ back: "", front: `<path d="M3.1 3.3 5 .2l1.9 3.1z" fill="#2c3a7a"/><path d="M2.3 3.1h5.4v.7H2.3z" fill="#2c3a7a"/><circle cx="5.3" cy="1.9" r=".35" fill="${C.gold}"/>` }),
  helm: () => ({ back: "", front: `<path d="M3.4 4.1Q3.3 2.1 5 2.1T6.6 4.1z" fill="${C.steel}"/><path d="M4.9 2.1h.2v2h-.2z" fill="#7d8794"/>` }),
  crown: () => ({ back: "", front: `<path d="M3.6 3V1.6l.7.7L5 1.3l.7 1 .7-.7V3z" fill="${C.gold}"/>` }),
  bare: () => ({ back: "", front: `<path d="M3.5 3.4Q3.6 2.3 5 2.3t1.5 1.1Q5 2.8 3.5 3.4" fill="#6b4a2f"/>` }),
};
// Chest marks, round (5, 7.4).
const MARKS = {
  star: c => `<path d="m5 6.2.4 .8.9.1-.6.6.1.9-.8-.4-.8.4.1-.9-.6-.6.9-.1z" fill="${c}"/>`,
  eye: c => `<path d="M3.9 7.4Q5 6.4 6.1 7.4 5 8.4 3.9 7.4" fill="#fff"/><circle cx="5" cy="7.4" r=".35" fill="${c}"/>`,
  sword: c => `<path d="M4.8 5.8h.4v2.6h-.4z" fill="${c}"/><path d="M4.2 7.9h1.6v.4H4.2z" fill="${c}"/><path d="M4.85 8.3h.3v.7h-.3z" fill="#6b4a2f"/>`,
  cross: c => `<path d="M4.7 6.4h.6v2.2h-.6zM4 7.1h2v.6H4z" fill="${c}"/>`,
  dagger: c => `<path d="M5 5.9l.3 1.8h-.6z" fill="#e6e9ee"/><path d="M4.3 7.7h1.4v.35H4.3z" fill="${c}"/><path d="M4.85 8.05h.3v.7h-.3z" fill="${c}"/>`,
  moon: c => `<path d="M5.4 6.3a1.1 1.1 0 1 0 0 2.2 1.3 1.3 0 0 1 0-2.2" fill="${c}"/>`,
  shut: c => `<path d="M3.9 7.3Q5 8.3 6.1 7.3" fill="none" stroke="${c}" stroke-width=".35" stroke-linecap="round"/>`,
  zigzag: c => `<path d="m3.9 6.8.7.9.6-.9.6.9.6-.9" fill="none" stroke="${c}" stroke-width=".35" stroke-linejoin="round"/>`,
  fist: c => `<rect x="4.2" y="6.6" width="1.6" height="1.4" rx=".35" fill="${c}"/><path d="M4.2 7h1.6M4.2 7.4h1.6" stroke="#0003" stroke-width=".15"/>`,
  mask: c => `<path d="M3.9 6.9q1.1-.5 2.2 0 0 1-1.1 1.2-1.1-.2-1.1-1.2" fill="${c}"/><circle cx="4.5" cy="7.1" r=".18" fill="#222"/><circle cx="5.5" cy="7.1" r=".18" fill="#222"/>`,
  dot: c => `<circle cx="5" cy="7.4" r=".55" fill="${c}"/>`,
};

// One entry per character: robe colour, headwear, chest mark and the mark's colour.
export const PICS = {
  merlin: { robe: "#3d4e9e", head: "hat", mark: "star", ink: C.gold },
  percival: { robe: "#d9dde6", head: "helm", mark: "eye", ink: "#3d4e9e" },
  lancelot: { robe: "#e9edf3", head: "helm", mark: "sword", ink: C.gold },
  servant: { robe: "#8a5a35", head: "bare", mark: "cross", ink: C.gold },
  assassin: { robe: "#262833", head: "hood", mark: "dagger", ink: C.red },
  morgana: { robe: "#6c3a91", head: "hood", mark: "moon", ink: "#e9d8ff" },
  mordred: { robe: "#7d2524", head: "crown", mark: "star", ink: "#262833" },
  oberon: { robe: "#356b3c", head: "hood", mark: "shut", ink: "#e8f2dc" },
  lunatic: { robe: "#b9902a", head: "bare", mark: "zigzag", ink: C.red },
  brute: { robe: "#5d6470", head: "helm", mark: "fist", ink: "#d9b38c" },
  trickster: { robe: "#2d6f73", head: "hood", mark: "mask", ink: "#f4f0e6" },
  lancelotEvil: { robe: "#3a3d47", head: "helm", mark: "sword", ink: C.red },
  minion: { robe: "#4a4e5c", head: "hood", mark: "dot", ink: C.red },
};

// The figure alone, on the 10×10 grid.
export function figure(key) {
  const p = PICS[key], h = HEADS[p.head](p.robe), hooded = p.head === "hood";
  return `${h.back}<path d="M2 10 3.2 5.6Q5 4.7 6.8 5.6L8 10z" fill="${p.robe}"/>
    <circle cx="5" cy="${hooded ? 4.1 : 3.9}" r="${hooded ? 1.25 : 1.45}" fill="${hooded ? C.shade : C.skin}"/>${h.front}${MARKS[p.mark](p.ink)}`;
}
// A character card: the figure on its side's colour with a gold (good) or red (evil) border mark.
export const card = (key, team, cls = "av-card") => `<svg class="${cls}" viewBox="0 0 10 13" aria-hidden="true">
  <rect width="10" height="13" rx="1.2" fill="${C[team]}"/><rect x=".5" y=".5" width="9" height="12" rx=".9" fill="none" stroke="${team === "good" ? C.gold : C.red}" stroke-width=".25"/>
  <rect x="1" y="1.4" width="8" height="10" rx=".6" fill="#fff" fill-opacity=".22"/><g transform="translate(0 1.4)">${figure(key)}</g></svg>`;
// The back of a card, for a character not yet shown.
export const back = (cls = "av-card") => `<svg class="${cls}" viewBox="0 0 10 13" aria-hidden="true"><rect width="10" height="13" rx="1.2" fill="#3b3550"/>
  <rect x=".5" y=".5" width="9" height="12" rx=".9" fill="none" stroke="${C.gold}" stroke-width=".25"/><path d="M5 3.5 7 6.5 5 9.5 3 6.5z" fill="${C.gold}"/><path d="M5 5 6 6.5 5 8 4 6.5z" fill="#3b3550"/></svg>`;

// Tokens on a 10×10 grid.
export const TOKENS = {
  leader: `<path d="M1.5 7.5V3l2 1.8L5 2l1.5 2.8 2-1.8v4.5z" fill="${C.gold}" stroke="#a87808" stroke-width=".4" stroke-linejoin="round"/>`,
  lady: `<path d="M5 1.2C6.8 3.6 7.8 5 7.8 6.4a2.8 2.8 0 0 1-5.6 0C2.2 5 3.2 3.6 5 1.2" fill="#5aa6d6"/><path d="M3.8 6.6a1.3 1.3 0 0 0 1.2 1.3" fill="none" stroke="#fff" stroke-width=".5" stroke-linecap="round"/>`,
  team: `<path d="M5 1.3 8.3 2.4V5c0 2-1.4 3.2-3.3 3.9C3.1 8.2 1.7 7 1.7 5V2.4z" fill="${C.steel}" stroke="#5d6470" stroke-width=".4"/><path d="M5 2.6v5M3.3 4.4h3.4" stroke="${C.red}" stroke-width=".7"/>`,
  approve: `<circle cx="5" cy="5" r="4" fill="#3d9a52"/><path d="m3.1 5.1 1.3 1.3 2.6-2.7" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>`,
  reject: `<circle cx="5" cy="5" r="4" fill="${C.red}"/><path d="m3.5 3.5 3 3m0-3-3 3" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>`,
  success: `<circle cx="5" cy="5" r="4" fill="${C.good}"/><path d="M3.3 3h3.4q0 2.2-1.7 2.6Q3.3 5.2 3.3 3M5 5.6v1.6M3.9 7.4h2.2" fill="${C.gold}" stroke="${C.gold}" stroke-width=".5" stroke-linecap="round"/>`,
  fail: `<circle cx="5" cy="5" r="4" fill="${C.red}"/><path d="M3.3 3h3.4q0 2.2-1.7 2.6Q3.3 5.2 3.3 3M5 5.6v1.6M3.9 7.4h2.2" fill="#262833" stroke="#262833" stroke-width=".5" stroke-linecap="round"/><path d="m3.8 2.5 2.4 5" stroke="#fff" stroke-width=".4"/>`,
  switch: `<rect x="1.5" y="1" width="7" height="8" rx=".8" fill="#3b3550"/><path d="M3 3.6h3.6m-1-1 1 1-1 1M7 6.4H3.4m1-1-1 1 1 1" fill="none" stroke="${C.gold}" stroke-width=".6" stroke-linecap="round" stroke-linejoin="round"/>`,
  stay: `<rect x="1.5" y="1" width="7" height="8" rx=".8" fill="#3b3550"/><circle cx="5" cy="5" r="1.4" fill="none" stroke="${C.steel}" stroke-width=".6"/>`,
  voted: `<circle cx="5" cy="5" r="3" fill="none" stroke="currentColor" stroke-width=".8" stroke-dasharray="1.2 .9"/>`,
};
export const token = (k, cls = "av-tok") => `<svg class="${cls}" viewBox="0 0 10 10" aria-hidden="true">${TOKENS[k]}</svg>`;

// The game's card on the home screen: Merlin and the Assassin, fanned.
export const icon = `<svg viewBox="0 0 40 30" aria-hidden="true">
  <g transform="translate(7 3.5) rotate(-12 6 8)">${card("merlin", "good").replace(/<svg[^>]*>|<\/svg>/g, "").replace("<rect", '<g transform="scale(1.6)"><rect')}</g></g>
  <g transform="translate(17 2) rotate(10 6 8)"><g transform="scale(1.6)">${card("assassin", "evil").replace(/<svg[^>]*>|<\/svg>/g, "")}</g></g></svg>`;
