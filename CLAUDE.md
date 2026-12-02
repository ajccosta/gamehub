# Game Hub: notes for Claude

The README covers what the hub is, how to run it and how to add a game (`src/games/index.js` documents
the module interface). This file holds the owner's preferences that the code can't show.

## Art

- Draw game pictures as **simple hand-made SVG**: a few flat shapes in the game's colours, on a small
  grid (Charlatan's faces are 10×10), like the game icons on the home screen. No emoji, photos,
  gradients-for-their-own-sake or detailed illustrations standing in for game pieces.
- **One picture per thing, used everywhere.** A resource, piece or token looks the same on the home
  screen card, the board, the dice, the hand, buttons and the cost legend. Keep the shapes in one
  table in the game's folder (see `src/games/charlatan/art.js`, whose `FACES` the card icon and the
  view both draw from) so a new item is one entry and every place picks it up.
- When in-game assets and the card icon disagree, bring the in-game ones up to the icon's style.

## Code

- Modular and generic: a new case (game, resource, setting, shortcut) should be one new table entry,
  not edits spread across files.
- Rules are pure functions over plain JSON; randomness comes from the `now` the host passes in or a
  seed kept in the state, so every device agrees.
- Every game has a rules test and a demo test in `test/`; `npm test` must pass before committing.
- Check UI changes in a browser (`python3 -m http.server`), including the home screen's hover preview
  and a phone-sized screen.
