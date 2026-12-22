// Avelar's characters, one entry each. The deal, the lobby chips, what each one learns at the start, the
// quest cards they may play and how the Lady of the Lake sees them all read this table, and art.js draws
// each one from its PICS entry of the same key, so a new character is one entry here and one there.
//   team        "good" | "evil": the side they start on (Lancelots can swap later)
//   name, line  their name and the subtitle on their card, shown with tr: a msg, or plain text for the
//               name of one with a chip, which is also the chip's label
//   core        always dealt; chip: a lobby setting deals them ({hint}, or {key} to share another's chip)
//   fill        dealt to the seats the chosen characters leave
//   sees(o)     what they learn at the start about a player whose character is o: a label (one of KNOWN
//               in view.js, which has its translation), or null
//   cards(q, side) the quest cards they may play on quest q (0-4) while on `side`
//   looks       what the Lady of the Lake sees of them (default: their side)
//   unseen      hidden from Merlin; alone: evil that doesn't meet the other evil players
//   merlinLike  shows up to Percival; target: the one the Assassin must name; assassin: who names
import { scope } from "../../i18n.js";

const { msg } = scope("avelar");
const GOOD = ["success"], BOTH = ["success", "fail"];
const evilSees = o => o.team === "evil" && !o.alone ? "evil" : null;
const lancelots = o => o.lancelot ? "the other Lancelot" : null;
const sideCard = (q, side) => side === "good" ? GOOD : ["fail"];

export const ROLES = {
  merlin: { name: msg("Merlin"), team: "good", line: msg("Knows evil"), core: true, target: true, merlinLike: true,
    sees: o => o.team === "evil" && !o.unseen ? "evil" : null },
  percival: { name: "Percival", team: "good", line: msg("Knows Merlin"),
    chip: { hint: "Sees Merlin, and Morgana if she's in, without knowing which is which." },
    sees: o => o.merlinLike ? "Merlin or Morgana" : null },
  lancelot: { name: "Lancelot", team: "good", line: msg("Servant of Arthur"), lancelot: true, sees: lancelots, cards: sideCard,
    chip: { hint: "A good and an evil Lancelot, who know each other. Before quests 3, 4 and 5 a card may swap their sides; each must play their current side's card." } },
  servant: { name: msg("Loyal Servant"), team: "good", line: msg("Servant of Arthur"), fill: true },
  assassin: { name: msg("Assassin"), team: "evil", line: msg("Names Merlin at the end"), core: true, assassin: true },
  morgana: { name: "Morgana", team: "evil", line: msg("Appears as Merlin"), merlinLike: true,
    chip: { hint: "Shows up to Percival as if she were Merlin." } },
  mordred: { name: "Mordred", team: "evil", line: msg("Unknown to Merlin"), unseen: true,
    chip: { hint: "Evil, and Merlin doesn't see him." } },
  oberon: { name: "Oberon", team: "evil", line: msg("Unknown to evil"), alone: true, sees: () => null,
    chip: { hint: "Evil, but meets neither side: the other evil players don't know him, nor he them." } },
  lunatic: { name: "Lunatic", team: "evil", line: msg("Must fail every quest"), cards: () => ["fail"],
    chip: { hint: "Evil, and must play Fail on every quest they go on." } },
  brute: { name: "Brute", team: "evil", line: msg("May fail only quests 1–3"), cards: q => q < 3 ? BOTH : GOOD,
    chip: { hint: "Evil, but may only play Fail on the first three quests." } },
  trickster: { name: "Trickster", team: "evil", line: msg("Looks loyal to the Lady"), looks: "good",
    chip: { hint: "Evil, but looks good to the Lady of the Lake." } },
  lancelotEvil: { name: "Lancelot", team: "evil", line: msg("Minion of Mordred"), lancelot: true, alone: true, sees: lancelots,
    cards: sideCard, chip: { key: "lancelot" } },
  minion: { name: msg("Minion of Mordred"), team: "evil", line: msg("Minion of Mordred"), fill: true },
};
for (const r of Object.values(ROLES)) {
  r.sees = r.sees || (r.team === "evil" ? evilSees : () => null);
  r.cards = r.cards || (r.team === "evil" ? () => BOTH : () => GOOD);
}
export const chipOf = k => ROLES[k].chip && (ROLES[k].chip.key || k);

// Rules that aren't characters, also chips in the lobby.
export const MODULES = {
  lady: { name: "Lady of the Lake", hint: "After quests 2, 3 and 4 whoever holds her looks at one player's side, then passes her to them." },
};

// How many players are evil, and the quest sizes, by the number of players.
export const EVIL = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 };
export const SIZES = { 5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4], 8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5] };

// The characters for n players: the core ones and those switched on, in table order while their side
// has room (both Lancelots or neither), the rest filled with Servants and Minions.
export function deal(n, settings = {}) {
  const on = k => ROLES[k].core || (chipOf(k) && settings[chipOf(k)]);
  const out = [];
  for (const [team, room] of [["good", n - EVIL[n]], ["evil", EVIL[n]]]) {
    const picked = Object.keys(ROLES).filter(k => ROLES[k].team === team && !ROLES[k].fill && on(k)).slice(0, room);
    out.push(...picked, ...Array(room - picked.length).fill(team === "good" ? "servant" : "minion"));
  }
  if (out.includes("lancelot") !== out.includes("lancelotEvil")) {
    const i = out.findIndex(k => ROLES[k].lancelot);
    out[i] = ROLES[out[i]].team === "good" ? "servant" : "minion";
  }
  return out;
}

// Facts about a game that both the rules and the computer players read.
export const sideOf = (g, i) => { const r = ROLES[g.roles[i]]; return r.lancelot && g.swapped ? (r.team === "good" ? "evil" : "good") : r.team; };
export const allowed = (g, i) => ROLES[g.roles[i]].cards(g.quest, sideOf(g, i));
export const looksOf = (g, i) => ROLES[g.roles[i]].looks || sideOf(g, i);
// What seat `me` knows of each seat: its start-of-game label and what the Lady showed them, or null.
export function knowledge(g, me) {
  const mine = ROLES[g.roles[me]];
  const out = g.roles.map((k, i) => i === me ? null : mine.sees(ROLES[k]));
  for (const c of g.checks) if (c.by === me) out[c.of] = `looks ${c.looks}`;
  return out;
}
