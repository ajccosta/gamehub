# Game Hub

**Play:** https://ajccosta.github.io/gamehub/

Browser board games to play with friends, peer to peer. Pick a game, open a room, share the code, play. When a game ends, everyone returns to the same room and the host can pick another game.

## Games

- **Charlatan the Dice Game** (1–8 players). Everyone builds their own island. On your turn, roll six resource dice up to three times, keeping any you like between rolls, then spend them on roads, settlements, cities and knights. Two gold buy one resource of your choice, and each knight you've built can stand in once for its hex's resource. A turn where you build nothing costs 2 points. The highest total after the last round wins.

## Playing with friends

One player picks a game and clicks **Create room**, then shares the 5-character code or invite link. Everyone else joins from their own browser. The host can also add players on their own device for pass-and-play, switch games in the lobby, and change that game's settings. Each room has a chat.

Rooms run peer to peer (via [PeerJS](https://peerjs.com/)). The host's tab acts as the server, so keep it open until you're done. Anyone who joins mid-game watches, and gets a seat when the room goes back to the lobby.

## Adding a game

Each game lives in its own folder under `src/games/` and is listed in `src/games/index.js`. That file documents the interface a game provides: its rules as pure functions over plain JSON state (`newGame`, `act`, `turnOf`, `result`, …), its lobby settings, and a `view` that draws its board. The hub handles everything else: the game picker, lobby, settings controls, networking, player strip, chat and results. `src/games/charlatan/` is the reference.

## Run locally

There's no build step. The code is plain ES modules, and browsers don't load modules from `file://`, so serve the folder:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000/.

To run the tests (Node 20 or newer):

```sh
node --test
```
