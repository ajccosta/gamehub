import { t } from "./i18n.js";

// Who may take the room from a game back to its lobby, everyone still in it: the host at any time
// (stopping a game that isn't over), and anyone seated once it's over, so nobody waits on the host.
// Both the button (ui.js) and the host's check of what others ask (host.js) go by this.
export const canEndGame = ({ host, seated, over }) => host || seated && over;

// The button under the board: its label, and what to ask before doing it (null: nothing to lose).
export function endButton(who) {
  if (!canEndGame(who)) return null;
  return who.over ? { label: t("Back to lobby"), confirm: null } : { label: t("Stop game"), confirm: t("Tap again to stop") };
}
