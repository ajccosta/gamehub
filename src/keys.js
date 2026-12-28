// The keyboard, for games played with it. A game asks for it on every render, as a click elsewhere takes it away;
// it isn't given while the player writes somewhere (feedback, chat, a name) or uses a sheet or a dialog.
const BUSY = ["input", "textarea", "select", "[contenteditable]", ".sheet", "dialog", "[role=dialog]"].join();

// Whether the player is busy outside the game, so that keys aren't for it.
export const writing = (at = document.activeElement) => !!(at && at.closest && at.closest(BUSY));

export function takeKeys(root) {
  const at = document.activeElement;
  if (at !== root && !root.contains(at) && !writing(at)) root.focus({ preventScroll: true });
}
