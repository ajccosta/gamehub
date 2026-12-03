# Game Hub

**Play:** https://ajccosta.github.io/gamehub/

Browser board games to play with friends, peer to peer. Pick a game, open a room, share the code, play. When a game ends, everyone returns to the same room and the host can pick another game. Hover a game on the home screen (or hold it down for a second on a phone) to watch automatic players play a few moves of it on its real board.

## Games

- **Charlatan the Dice Game** (1–8 players). Everyone builds their own island. On your turn, roll six resource dice up to three times, keeping any you like between rolls, then spend them on roads, settlements, cities and knights. Two gold buy one resource of your choice, and each knight you've built can stand in once for its hex's resource. A turn where you build nothing costs 2 points. The highest total after the last round wins.
- **The Settlers of Charlatan** (2–4 players). The classic island game: settle corners of a random 19-hex island, collect what your hexes produce on each roll, build roads, settlements and cities, trade with the bank, ports and each other, buy development cards (knights, road building, year of plenty, monopoly, victory points), and fight over the robber, the longest road and the largest army. First to 10 points (or 8 or 12) on their turn wins.
- **Lissabonne** (2–5 players). The tile-laying game: each turn, draw a tile and place it next to the map so every edge matches, then you may put one of your 7 followers on its city, road, cloister or field. Finished cities, roads and cloisters score for whoever has the most followers on them; at the end, farmers score 3 for each finished city their field borders. Drag and pinch the map; farmers can be switched off, and there is a 40-tile quick game.
- **Cascanoite** (1–4 players). The habitat game: each player grows their own landscape of hex tiles (mountain, forest, prairie, wetland, river) from a 3-tile starter. Each turn, take one of four tile-and-token pairs from the market, place the tile next to your landscape and put the bear, elk, salmon, hawk or fox on a tile that shows it. Wildlife on a keystone tile earns a chestnut, spent to take any tile with any token or to swap market tokens; four matching tokens are swapped for free, three on request. After 20 turns each (or a quick 12), each animal scores by its scoring card (the A set, the B set, or a random mix), each habitat by its largest corridor plus a bonus for the largest among the players, and chestnuts a point each. Tap a player in the strip to see their landscape.
- **Agricoula** (1–5 players). The farming game (family rules): over 14 rounds, place your family on action spaces to gather wood, clay, reed, stone, grain, vegetables and animals that pile up until taken; a new space turns up each round. On your own 3×5 farm, build rooms and stables, plow and sow fields, fence pastures by tapping spaces and fences, renovate from wood to clay to stone, grow your family, and buy major improvements (fireplaces, ovens, the well, crafts). Six harvests bring crops in, then everyone must feed their family or take begging cards, and pairs of animals breed. Score fields, pastures, crops, animals, rooms, family and improvements at the end. Tap a player in the strip to see their farm.
- **Royal Game of Ur** (2 players). The oldest board game known, with Irving Finkel's rules: roll four binary dice (0–4) and race your seven pieces along your own four squares, the shared middle row and your last two squares, then off with an exact roll. Land on an opponent in the middle row to send it back to start; a rosette gives another roll, and the middle rosette is safe. A roll with no legal move passes. First to bear off all seven wins.
- **Snakes and Ladders** (2–6 players). Race up the winding board: ladders lift you, snakes drop you. Every game deals a new board at random, kept only if a game on it takes about as long as on a board with no snakes or ladders. Each turn you choose to roll one die or two: two go further, but doubles move you back by their sum. Race up to three counters each, and play with the twists in any combination: duels (land on someone and you both roll; the lower roll goes back down the nearest snake behind it) and exact finish (overshooting bounces back). Boards come in 8×8, 10×10 and 12×12, with few, normal or many snakes and ladders. Computer players and game review work here too.
- **Cocó Wars** (2–12 players). Drop a blob, then keep adding dots to your own blobs. A full blob bursts into its neighbours and takes them over, and bursts chain. Lose all your blobs and you're out; the last player standing wins. Optional chess clock, and modifiers the host can switch on in any combination: 🪨 walls, 💣 bombs (shown or hidden), 👑 a golden square that grows on its own, 🏰 fortresses that resist capture, 🌀 wraparound edges and ⏳ a board that shrinks every few rounds. Started life as [ajccosta/chainpop](https://github.com/ajccosta/chainpop).

## Playing with friends

One player picks a game and clicks **Create room**, then shares the 5-character code or invite link. Everyone else joins from their own browser, and anyone can change their name in the lobby by editing it in the player list. Rooms are public by default: they appear under **Open rooms** on everyone's home screen (as "André's Cocó Wars"), where anyone can join (or watch a game in progress). The host can untick **Public** in the lobby to make the room private, so it's found only by its code; this browser remembers that choice (in IndexedDB) for the rooms it hosts later. The host can also add players on their own device for pass-and-play, switch games in the lobby, and change that game's settings. Each room has a chat. When a game ends, any player can take the room back to the lobby, and everyone keeps their seat for the next game (someone offline at that moment has the usual 45 seconds to come back).

Rooms run peer to peer (via [PeerJS](https://peerjs.com/)). The host's tab acts as the server. The host can hand that role to another player with **Make host** in the lobby, and a host who leaves passes it to a random connected player, so the room carries on under the same code. It closes only when nobody else is connected. Closing the host's tab without pressing Leave still drops the room until that tab comes back. Anyone who joins mid-game watches, and gets a seat when the room goes back to the lobby.

Connections look after themselves. Players ping the host every few seconds and reconnect on their own when a link drops or goes quiet, with a banner while they do. Reloading a tab, or a phone waking up, puts a player back in their seat, and a reloaded host reopens the same room under the same code. A player who drops out of the lobby keeps their seat for 45 seconds. The screen stays awake while you're in a room.

On mobile data, phones often can't reach each other directly (carrier NAT), so the data goes through a TURN relay instead. The hub has its own relay, set in `RELAY` in `src/ice.js` and installed on a server with `relay/deploy-relay.sh` (coturn as a systemd service; see the script's header for the ports to open). Browsers only use it when a direct link fails.

Players find each other's rooms through a matchmaking server (a PeerJS server) before linking up directly. PeerJS's free one is blocked on some networks, such as eduroam, so the hub runs its own on the same VM, set in `MATCHMAKER` in `src/ice.js` and installed with `relay/deploy-matchmaker.sh` (`relay/matchmaker-server.cjs`, a systemd service behind the VM's Caddy over HTTPS). The same server keeps the list of open rooms; only the peer that holds a room's code can list it, and the listing lasts as long as that peer stays connected, so a host in a background tab stays listed. A room comes off the list after 20 minutes with nothing happening in it (a tab left open and forgotten) and while it shows a finished game's result, and goes back on at its next change. Host and players must use the same one, since a room exists only on the server its host opened it on.

Playing with several people around one phone or tablet, drag each player to the edge of the screen they sit at (in the lobby, on a drawing of the device), and the screen (player strip, status, buttons and board) turns to face whoever's turn it is. Games whose board reads the same from every side, like Cocó Wars, keep the board still and turn only the rest. Turn it off in the lobby or with **Face player** during a game. Chat is hidden while everyone in the room is on one device. This browser remembers the setting and where each player sits.

Every game fits the screen, with the board taking whatever room the player strip leaves. The ⛶ button in the corner goes full screen. The ⚙ button holds this device's settings: a slider for the size of the text and buttons around the board (bigger helps on a tablet), light or dark colours, and **Face player**. Chat opens from the speech bubble in the header, counts unread messages, and briefly shows new ones as they arrive.

## Computer players and game review

In Cocó Wars and Snakes and Ladders the host can add computer players in the lobby (**Add a computer player**), from Easy to Strongest. They think in a background worker on the host's device and play like anyone else, a moment after the last move has finished showing. When the game ends, **Review the game** (or **Review the last game** back in the lobby) steps through it on the real board while the computer rates every move, as chess sites do: ★ best, ! excellent, ✓ good, ?! inaccuracy, ? mistake, ?? blunder (□ when there was only one move). It shows the best move when yours wasn't, a graph of each player's chances, and an accuracy score for each player.

The computer is a game-tree search (`src/ai/search.js`): alpha-beta to as many moves ahead as its time allows, deepening one move at a time, with a table that remembers positions it has already scored. It tries first the moves that were best or cut the search short before, checks the others only for whether they beat the best so far, and looks at late ones a move shallower first, which at 9 moves deep visits a tenth of the positions plain alpha-beta does. It averages over chance (dice) where a game has it. With several opponents it assumes they all play against it. Where it stops looking, it scores the position with an evaluation: a hand-written heuristic, or a small neural network (`src/ai/net.js`, a few fully connected layers in plain JS). Each game provides its side of this in its `ai.js` (see `src/games/index.js`), so the same engine, lobby seats and review work for every game that has one.

A game can also ship the same search compiled from C++ to WebAssembly, which the players and the review then use (Cocó Wars does: `tools/cpp/chainpop.cpp`, about ten times the positions a second of the JavaScript, so it looks two or three moves further in the same time). A compiled engine also lets several workers, one per core, search a move together (`src/ai/parallel.js`): the page walks the top of the game tree, searching each position's most promising move first and then its other moves in parallel with that value as the bar to beat, and hands out the subtrees below as jobs of similar size, estimated from how many positions each took on the last pass (eight workers search 14 moves deep about ten times as fast as one). The JavaScript stays as the reference the C++ is tested against and as the fallback. The built `src/games/<game>/engine.wasm.js` is committed, so the site needs no build; after changing the C++, rebuild it with Emscripten (`brew install emscripten`) and run the tests:

```sh
tools/cpp/build.sh
```

Networks are trained offline with Node (20 or newer, no packages), using every core:

```sh
node tools/selfplay.mjs --game chainpop --games 100000 --player heuristic@d2
node tools/train.mjs --game chainpop --out src/games/chainpop/nets/v1.json
node tools/arena.mjs --a net=src/games/chainpop/nets/v1.json@d2 --b heuristic@d2 --games 2000
```

Self-play writes positions and how each game ended into `data/<game>/` (not in git). Training fits a network to predict the result from a position's features. The arena plays two players against each other, swapping seats, and reports the score with a 95% margin and the Elo difference. A player is written as what scores positions and how hard it looks: `heuristic@d3` (3 moves deep), `net=file.json@50ms` (50 ms a move), `heuristic@20000n` (20 000 positions a move, the same on any machine) or `random`. A network that wins goes into the game's `ai.nets` list, and the lobby then offers it beside the hand-written heuristic. Later rounds can self-play with the network (`--player net=…`) to train the next one.

## Adding a game

Each game lives in its own folder under `src/games/` and is listed in `src/games/index.js`. That file documents the interface a game provides: its rules as pure functions over plain JSON state (`newGame`, `act`, `turnOf`, `result`, …), its lobby settings (dropdowns, or chips to switch on and combine when they share a `group`), and a `view` that draws its board. Optional hooks add chess clocks (`clock`, `tick`), notes in the player strip, per-player boards picked from the strip (`pickPlayer`), a board that stays still when the screen turns for pass-and-play (`stillBoard`), holding the result until an animation ends (`view.busy`), an automatic player for the home screen's hover preview (`demo`, in the game's `demo.js`), an SVG `icon` for its card, a map to drag and pinch (`src/games/camera.js`), acting as a seat other than the one on turn (`ctx.act(action, seat)`, for discarding or answering a trade), and computer players with game review (`ai`, in the game's `ai.js`). The hub handles everything else: the game picker, lobby, settings controls, networking and reconnection, player strip, chat, results, full screen and fitting the board to the screen (the view draws into a CSS size container, so `cqw`/`cqh` units size it). Give the panels around your board (not the board) the class `ui-scale` and they follow the player's "Text and buttons" size from the ⚙ sheet; `var(--ui)` is that factor if a column width should grow with it too. `src/games/charlatan/`, `src/games/settlers/`, `src/games/lissabonne/`, `src/games/cascais/`, `src/games/agricouve/`, `src/games/ur/`, `src/games/snakes/` and `src/games/chainpop/` are the references.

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
