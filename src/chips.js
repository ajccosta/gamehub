// The player strip above a game, one chip a player, and the line that says who won: the same in a room
// (ui.js) and in a recording (recording/stage.js).
import { el } from "./utils.js";
import { t, num, who } from "./i18n.js";

export const swatch = c => { const s = el("span", "swatch"); s.style.background = c; return s; };

// `over`: the game has ended. `viewing`: the seat whose board is shown, where each has one; pick(i) when
// the chip chooses it.
export function playerChip(game, g, seat, i, { turn, over, you, viewing, pick }) {
  const out = g.players && g.players[i] && g.players[i].out;
  const d = el(pick ? "button" : "div", "chip" + (i === turn && !over ? " turn" : "") + (out ? " out" : "") + (!seat.online && !out ? " off" : "") + (game.pickPlayer && i === viewing ? " viewing" : ""));
  d.style.setProperty("--c", seat.color);
  if (pick) { d.type = "button"; d.title = t("Show {name}'s board", { name: seat.name }); d.addEventListener("click", () => pick(i)); }
  d.append(swatch(seat.color), el("span", "nm", who(seat.name) + (you(i) ? t(" (you)") : "")));
  if (!seat.online && !out) d.querySelector(".nm").dataset.off = t(" · offline");
  const sc = game.score(g, i);
  if (sc !== "") d.append(el("span", "ct", sc));
  const note = game.note && game.note(g, i);
  if (note) d.append(el("span", "chip-note", note));
  if (game.clock) { const c = el("span", "clock"); c.dataset.seat = i; d.append(c); }
  return d;
}

// Time left on a player's clock: "1:05", and tenths near the end.
function fmtClock(ms) {
  if (ms < 10000) return num(Math.floor(Math.max(0, ms) / 100) / 10, 1);
  const s = Math.ceil(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
// Updates the clock pills of a strip in place.
export function showClocks(strip, game, g, now) {
  if (game.clock) for (const c of strip.querySelectorAll(".clock")) {
    const ms = game.clock(g, Number(c.dataset.seat), now);
    c.hidden = ms == null;
    if (ms == null) continue;
    c.textContent = fmtClock(ms);
    c.classList.toggle("low", ms < 10000);
  }
}

export const resultTitle = (res, seats, you) => {
  const w = res.winners;
  return res.title || (!w.length ? t("Nobody is left.")
    : w.length === 1 ? (you(w[0]) ? t("You win!") : t("{name} wins!", { name: seats[w[0]].name }))
    : t("{names} tie!", { names: w.map(i => who(seats[i].name)).join(t(" & ")) }));
};
