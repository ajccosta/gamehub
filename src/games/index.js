// The game catalogue. Adding a game is one new folder plus one line in LOADERS here, then
// `node tools/cards.mjs`, which writes its card (cards.js); the home screen, the lobby picker, settings,
// networking and the player strip all work from this list.
//
// The home page has only the cards. Anything else of a game (rules, view, settings, computer players) is
// there once load.js has brought it: `await needGame(id)` before using it (loading.js).
//
// A game module exports:
//   id, name, tagline, emoji, minPlayers, maxPlayers
//   category: an id from CATEGORIES (below), the heading its card sits under
//   sub: an id from that category's `subs`, the smaller heading inside it (optional: the first one)
//   added: "2026-12-24", the day it joined the hub: its card says "New!" for NEW_DAYS (optional)
//   icon: SVG markup drawn instead of the emoji on its card (optional)
//   css: URL of the game's stylesheet (optional). Those of several games end up in one page, so its classes
//     start with a prefix no other game uses (test/styles.test.mjs)
//   rules: [html string]                      shown on the home screen and in the lobby
//   settings: [{key, label, def, options(n), summary(v, n, st, g?), hidden?(st), group?, icon?, hint?}]
//     a dropdown each; entries with a `group` are chips under that heading instead (modifiers to
//     combine): each tap steps to the next option, the first option is off,
//     and `hint` explains the ones that are on. `first?(r)` picks the value a new room starts with
//     from a random r in [0, 1), instead of `def`.
//   newGame(players [{name, color, ai?}], settings, now) -> game state (plain JSON); `ai` ({level,
//     brain}) marks a computer seat
//     A player may also carry `team` (0, 1...), when it was picked in the lobby (see `teams`).
//   act(game, seat, action, now) -> next state, or null if the action isn't allowed
//   turnOf(game) -> seat index whose move it is, or -1
//   score(game, seat) -> short text for the player strip ("" for none)
//   status(game, ctx) -> one line describing what's going on
//   result(game) -> null while playing, else {winners: [seat], title?, lines?: [string]}
//     A co-operative game, where everyone wins or loses together, gives every seat (or none) as
//     winners and its own title ("Everyone wins!"); its ai hook sets `coop` (below).
//   removePlayer(game, seat, now) -> state with that seat out (they left or were removed)
//   needsAll: true when the game can't go on without everybody, though it's nobody's turn: the host can
//     then take out any player who is offline (otherwise only the one whose turn it is)
//   view: {mount(el, ctx), render(game, ctx), busy?()}
//     ctx = {mine: [seat], seats, you(i), act(action, seat?), live(data, seat), viewing, now(), redraw(), quiet?, give?(), link?()}
//     act sends as `seat` (default: turnOf), if it's one of this device's seats (`mine`): games where
//     players act off-turn (discarding, answering a trade) pass the seat.
//     live(data, seat) hands view.live?(seat, data) on every other device the data, small and plain
//     JSON, without touching the game: for what changes many times a second and needn't be kept (where
//     a player's mallet is). Nothing checks or orders it against moves. It arrives in order, as
//     live(seat, data, when), `when` being ctx.now() when it was sent (undefined from old versions).
//     latest: true for a view that only needs the newest of each seat's live data: it then travels
//     faster, but some may never arrive (src/live.js). src/smooth.js draws such pieces smoothly.
//     gone() its game has left the screen (back to the lobby, out of the room): stop what still runs.
//     shelf(box) shows what it holds that isn't saved yet in `box`, a part of the home page, the lobby or the result
//         panel; null: on its own screen again. Don't use busy() for that: it would hold the result back.
//     busy() true while the view is still animating a move: the result waits for it, and the view
//     calls ctx.redraw() when it's done.
//     quiet: true in ctx where the view must make no sound (the hover preview, a review, a recording).
//     keep: true for a view that can't be mounted again mid-game: a change of language only renders it
//     exact: true for a view that needs live data just as it was sent and never draws it: otherwise the
//     characters of markup in what other devices send are swapped for lookalikes (src/tidy.js).
//     give(blob, about, seat, ready?) sends a file to the host's device, for what is too big for a move and isn't
//     part of the game (a recording). It goes in small pieces, only while ready() says so, is checked, and
//     goes on by itself after a lost connection. Gives { state, part, drop() } to look at (src/parcels.js).
//     files: { takes(seat, about, size), took(seat, about, blob), coming?(seat, about, part) } on the view takes
//     them there: without it, or when takes() says no, nothing is accepted. took() gives false (or a promise of
//     it) for a file that isn't what it should be. Everything about it is another device's word.
//     pad: how a game controller plays it (src/pad/), needed only by games that aren't played by choosing things
//     on the board: a highlight goes between everything that shows the pointing hand by itself. Then
//       controls: [{on, name, do(seat, value, {dt, game, ctx, pad}), …}], a line for each button or stick: src/pad/
//         direct.js says what they take. The hints under the board and the overview are drawn from this table, so
//         it's the only place that says which button does what. `do` calls what the keys and the touch buttons call.
//         `name` is msg("Jump"), or (game, ctx) -> msg or null when it does nothing now. `more: true` keeps a line
//         out of the hints, `all` names it in the overview when `name` changes, `show` other pictures than `on`.
//         `steer: true` on the stick of a race gives a phone its ways to steer instead (pad/kinds.js).
//       when(game, ctx) -> whether the buttons play just now; otherwise it's the highlight (a menu before a round)
//       turns: true when the controller plays whoever's turn it is on this device (hot seat); otherwise each
//         controller has one of the device's seats, in order. "any": also when it's nobody's turn here
//       seats(game, ctx) -> the seats controllers can have, when not all of this device's
//       back?(game, ctx): what the back button closes in a game of choices, true if there was something
//       pick: a selector (or (game, ctx) -> one) for what the highlight goes between, when the hand doesn't say it
//       point: {at, aim, a, tr}: what the pointer (right stick) is for in a game of choices, while the element `at`
//         (a selector) is there: msgs for moving it and for holding A, and the `tr` of the folder they're in
//       tr: the `tr` of the folder the words here are in, when it isn't this game's own
//       rumble: {sound: [strong, weak, ms]}: the game's sounds that shake the controller (0..1)
//       sounds: the table those are in, when the game has no `sounds` of its own here
//       note: msg with what else there is to know, for the overview
//       own(): the frame of a game that reads the controller itself; `controls` then only say what it does there
//         (no `do`), and all the hub keeps for itself is the small button on the left. Phones used as controllers
//         are lent to the frame, if its page is on this site
//       none: msg with why it can't be played with a controller, for the overview (test/pad-games.test.mjs)
//       A phone used as a controller shows these same controls as its buttons (src/pad/phone.js), and the plain
//       ones for choosing when there are none: nothing to add for it.
//     What the board says about keys or touch gets the class `pad-swap`: hidden while only controllers
//       play (src/pad/using.js).
//   All text in English here and in the code; lang/<language>.js in the game's folder translates it
//     (i18n.js; how a game uses it: "Languages" in the README). The hub translates the tables: tagline,
//     rules, a setting's label, hint and group, ai level and net names. What functions return (options,
//     summary, score, status, note, result, describe) and what the view draws, the game translates with
//     its scope's t. Sentences kept in the state are msg(...), never translated text.
// Optional:
//   setup: {mount(el, ctx), render(settings, ctx)}: the game's own lobby panel, in place of the
//     dropdowns, when choosing needs pictures. Everyone in the room sees it; ctx = {host, set(key,
//     value), seat, role(id)}, and only the host may set. It still works from `settings`. Another language mounts it again.
//   roles: [{id, name: msg(...), at?(seat), usual?(seats), idle?}] when devices do different things (one shows
//     the game, another is a controller; src/roles.js). The lobby then has a picker beside each player: the
//     host picks for everyone, the others for themselves. `at` says which seats may have it, `usual` when
//     it's the one without a pick (else the first), `idle` that it doesn't count as a player.
//   teams(n): how many teams n players make, 0 for none, for a game whose teams can be any size. The
//     lobby then shows everyone's team and the host changes them; newGame gets the picks as the players'
//     `team` and fills in the rest with dealTeams (src/teams.js).
//   lang: the folder with the translations, for a game whose id isn't its folder's name
//   sounds: the game's sounds, a table in its sounds.js: id -> {make(kit, ...args), when?(was, is), after?}.
//     `make` plays with the kit of src/sound.js, mostly with the noises games share (noises.js); `when`
//     says whether the change between two states makes it (helpers in changed.js), and the hub then plays
//     it once on each device (src/hear.js), with a call for your turn and a sound for the end. What moves
//     without new states (a puck, a ball rolling) the view plays from the same table, with noisy.js.
//   music: the game's music, a table in its music.js: the parts of a song and which one suits the game when
//     (src/music.js, which says what goes in it, plays them)
//   tick(game, now) -> next state or null; the host calls it a few times a second (timeouts)
//   shared: the table a real-time game builds with shared() (src/shared.js), whose rules keep a log of
//     timed hits: they then count by when they were made, not when the host heard of them, so hosting is no
//     advantage. The host takes in hits sent along with live data; the view draws with a Timeline.
//   clock(game, seat, now) -> ms left on that player's clock, or null; shown in the player strip
//   note(game, seat) -> short text for the player strip ("out of time")
//   pickPlayer: true when each player has their own board; the strip then picks ctx.viewing
//   onePerDevice: true when each player needs a screen of their own (a real-time game where everyone
//     steers at once): the lobby then offers no extra players on the host's device
//   hands: true when players have something to hide from each other (cards in hand, a word to draw). A phone
//     used as a controller then draws the game for its own player, and the shared screen as for somebody
//     watching (src/hands.js), so the view has to do with any `ctx.mine`, an empty one too. With
//     onePerDevice, players with a phone each can then share a device.
//   hidesOwn: true when what a player can't see is their own, and the others can. A screen that players with phones
//     share then shows nobody's side, and every player on it needs a phone.
//   redact(game, seats) -> the game as the device playing `seats` may see it ([]: somebody watching), for
//     a game with secrets worth keeping from a curious player. Without it every device holds the whole
//     state and only the view hides things. With it the host sends each device just its share, draws its
//     own screen from its share too, and sends nothing to a device for which nothing changed. Everything
//     but newGame, act, tick and removePlayer may be given such a share. The host's tab, and
//     whoever takes the room over, has it all.
//   hush(game, seat) -> why `seat` (-1: somebody watching) can't use the chat now, as a short text
//     already in the reader's language, or null when they can (the village is asleep)
//   stageFullscreen: {exitTop?} when full screen should be just the game's stage, without the player
//     strip, status and buttons, for a game that has a whole screen of its own (best with
//     onePerDevice: the stage alone doesn't turn to face players). The hub comes back for the
//     result. Where the browser has no full screen (iPhones) a small exit button sits at the
//     stage's right edge, `exitTop` (a CSS length, default the corner) down, clear of the game's
//     own controls.
//   bigScreen: true when the host's device shows the game while others play on their own: the room then
//     starts without a seat for it (`room.screen` in host.js), which a tick in the lobby gives back
//   fillSeats: true (with `ai`) when the game needs maxPlayers seats: starting it fills the empty ones
//     with computer players (Hard), who leave again when the room goes back to the lobby
//   watch: people can "Just watch" any game with `ai`, computers in every seat (src/watch.js). `false`: not
//     this one. "own": the game has no `ai` seats but plays the places nobody took itself, so it is watched
//     by starting it with no players at all (newGame([], …) must work, and turnOf then stays -1)
//   recording: how the game is recorded and watched again (src/recording/). Without it a game is covered
//     as long as its view draws from the state and ctx.now(). `false`: it can't be, so nothing is kept.
//     Else {v?, mine?, waits?}:
//       v: raise it (from 1) when the state changes shape, so that recordings made before can't be
//         drawn any more: those are then refused with a message
//       mine: true plays it back as the player who recorded it, false as somebody watching (default:
//         watching for a view with live data, whose own pieces follow the player's hand and not the
//         state; the view may read ctx.from, the seat it was recorded from, to face the same way)
//       waits: true keeps the stretches where nothing arrives (default: with live data), which are
//         otherwise cut short
//   stillBoard: true when the board reads the same from every side; in pass-and-play the hub then
//     turns only its UI toward the player, not the board (facing.js)
//   demo(game, rand) -> {seat, action} or null: a move an automatic player could make now (rand() is
//     like Math.random). The home screen's hover preview plays a game with it on the game's own view.
//     It should keep the game moving (end turns, finish phases) and favour moves that show off the
//     board; one act() refuses is skipped. Kept in the game's demo.js.
//   ai: computer players and game review, kept in the game's ai.js (which imports nothing from the
//     page, so the search worker and the Node tools load it too). With it the lobby offers computer
//     seats and a finished game can be reviewed move by move. The search (ai/search.js) works on
//     the hook's own fast copy of the rules:
//       encode(game) -> pos   moves(pos) -> [move]   play(pos, move) -> pos   turn(pos) -> seat or -1
//       result(pos, seat) -> 1 won, -1 lost, 0 nobody won, null still on
//       hash(pos) -> [h, check] (32-bit ints)   evaluate(pos, seat) -> -1..1, the hand-written heuristic
//       order?(pos, moves) -> promising first   chance?(pos) -> [[p, pos]] for dice and the like
//       noisy?(pos) -> [move] the moves that change the position a lot (captures), searched past the depth limit
//       features(pos, seat) -> Float32Array, FEATURES (a version: bump it when they change), FEATURE_NAMES
//       action(move, pos) -> the hub action   moveOf(action, pos) -> move or null (with endless moves, one added to pos)   describe?(move, pos) -> "C4"
//         (pos is the position the move is played in, for moves that aren't a square)
//       luck?(pos) -> true where luck decides more than the move does, so the review doesn't rate it
//       temperature?: scales the levels' random pick, for moves whose values sit close together
//       nets: [{id, name, url}] trained networks (tools/train.mjs) offered besides the heuristic
//       training.newGame(rand, players?) -> a varied game for self-play and the arena (tools/)
//       engine?() -> promise of a compiled engine (ai/engine.js): the search, encode and rules redone
//         in C++ (tools/cpp/<game>.cpp, built to WebAssembly by tools/cpp/build.sh) for speed. The
//         computer players and the review use it when it loads, else the JavaScript search.
//       viewAs?(pos, seat) -> pos as that seat sees it, for games with hidden cards (the arena asks each
//         seat's view before it decides; encode already takes the view of the seat on turn)
//       coop?: true for a co-operative game: every seat in the search plays for the same side, so a
//         computer seat is a teammate planning the team's best line (result and evaluate the same
//         for every seat)
//       side?(pos, seat): which team a seat is on, for a game in teams: the search then counts on
//         team-mates to play for the player thinking, not against them
//       respond?(game, seat) -> an action or null: what a computer seat off its turn does now (answer
//         a trade offer, say). The driver plays it after a moment; the search never sees it.
//     A real-time game plays its computer seats inside its own rules (newGame sees their `ai`) and gives
//     only levels: [{id, name, def?}], the choices the lobby offers in place of ai/levels.js LEVELS. With
//     no search there is no review.
//       decide?(game, seat, level) -> action: for games the search can't play (hidden roles), the
//         computer's move for any seat at a level id, in the worker; the driver asks it for the seat
//         on turn and for those respond names
//       rate?(history, k, opts) -> what reviewMove returns: such a game's own rating of a move
//     view.hint?(action | null, game) marks a suggested move on the board (the review's best move, for a
//       position the board may be a move past: `game` is the one it's played in).
//
// `now` is the host's clock (ms), passed in so rules stay pure and every device agrees on time.
// The hub lays the game out in #stage, which fills the screen below the player strip and is a CSS
// size container: size boards with cqw/cqh and @container queries so they fit any screen.
import { CARDS } from "./cards.js";
import { privateById } from "../private/games.js";
import { cardText } from "../i18n.js";

// Where each game's code is, in the order of the cards. It loads when it's needed (load.js), so the paths are
// written in full for offline.js to find; a module with several games exports each of them.
export const LOADERS = {
  charlatan: () => import("./charlatan/index.js"),
  settlers: () => import("./settlers/index.js"),
  lissabonne: () => import("./lissabonne/index.js"),
  cascais: () => import("./cascais/index.js"),
  agricouve: () => import("./agricouve/index.js"),
  ur: () => import("./ur/index.js"),
  hive: () => import("./hive/index.js"),
  snakes: () => import("./snakes/index.js"),
  chainpop: () => import("./chainpop/index.js"),
  airhockey: () => import("./airhockey/index.js"),
  touchhockey: () => import("./touchhockey/index.js"),
  pool: () => import("./pool/index.js"),
  realpool: () => import("./realpool/index.js"),
  darts: () => import("./darts/index.js"),
  tabletennis: () => import("./tabletennis/index.js"),
  soccer: () => import("./soccer/index.js"),
  buttonsoccer: () => import("./soccer/index.js"),
  mortagua: () => import("./mortagua/index.js"),
  bombarral: () => import("./bombarral/index.js"),
  minhocas: () => import("./minhocas/index.js"),
  parque: () => import("./parque/index.js"),
  portals: () => import("./portals/index.js"),
  penacova: () => import("./penacova/index.js"),
  telhado: () => import("./telhado/index.js"),
  cabeceiras: () => import("./cabeceiras/index.js"),
  espinho: () => import("./espinho/index.js"),
  corroios: () => import("./corroios/index.js"),
  azulem: () => import("./azulem/index.js"),
  cantanhede: () => import("./cantanhede/index.js"),
  cinfaes: () => import("./cinfaes/index.js"),
  setubal: () => import("./setubal/index.js"),
  pandemonio: () => import("./pandemonio/index.js"),
  ribatejo: () => import("./ribatejo/index.js"),
  canasta: () => import("./canasta/index.js"),
  sueca: () => import("./sueca/index.js"),
  minigolf: () => import("./minigolf/index.js"),
  avelar: () => import("./avelar/index.js"),
  aldeia: () => import("./aldeia/index.js"),
  rabisco: () => import("./rabisco/index.js"),
  quiz: () => import("./quiz/index.js"),
  quemsoueu: () => import("./quemsoueu/index.js"),
  desenrasca: () => import("./desenrasca/index.js"),
  highway: () => import("./highway/index.js"),
  cantiga: () => import("./cantiga/index.js"),
};
// Games still being tried out: on no list, and opened from their own link (…/?try=<id>). They have a line in
// LOADERS too.
const TRYING = [];

export const gameIn = (module, id) => Object.values(module).find(g => g && g.id === id);
export const cssOf = card => card.css && new URL(card.css, import.meta.url).href;
// Every game, as only its card until load.js brings the rest into the same object.
const all = Object.keys(LOADERS).map(id => {
  const { taglines, ...card } = CARDS[id] || { id, name: id, rules: [] };   // new: tools/cards.mjs writes its card
  for (const [lang, text] of Object.entries(taglines || {})) cardText(card.lang ?? id, lang, { [card.tagline]: text });
  return card.css ? { ...card, css: cssOf(card) } : card;
});
export const GAMES = all.filter(g => !TRYING.includes(g.id));
export const PROTOTYPES = all.filter(g => TRYING.includes(g.id));
// The headings the game cards are grouped under, in this order. A new category is one entry here. One
// with `subs` has smaller headings inside it: a game names its own in `sub`, or sits under the first.
export const CATEGORIES = [
  { id: "board", name: "Board and strategy" },
  { id: "cards", name: "Cards" },
  { id: "dice", name: "Dice and luck" },
  { id: "action", name: "Action", subs: [{ id: "2d", name: "2D and 2.5D" }, { id: "3d", name: "3D" }] },
  { id: "together", name: "Together and hidden roles" },
];
// The headings with something under them: [{name, groups: [{name?, games}]}].
export const byCategory = games => CATEGORIES.map(c => {
  const own = games.filter(g => g.category === c.id), subs = c.subs || [{}];
  return { name: c.name, groups: subs.map(s => ({ name: s.name, games: c.subs ? own.filter(g => (g.sub || subs[0].id) === s.id) : own })).filter(s => s.games.length) };
}).filter(c => c.groups.length);
// How many days a game's card says "New!", from the day in its `added`.
export const NEW_DAYS = 5;
export const isNew = (g, now = Date.now()) => !!g.added && now < Date.parse(g.added) + NEW_DAYS * 864e5;
export const gameById = id => GAMES.find(g => g.id === id) || PROTOTYPES.find(g => g.id === id) || privateById(id) || GAMES[0];
