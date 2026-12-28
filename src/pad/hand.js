// The page in a phone's frame (hand.html) that draws the game as the phone's player sees it, with the game's own view
// and nobody else's cards. phone.js hands it what the screen sent (wire.js, readHand) and passes its moves back.
import { $ } from "../utils.js";
import { t, setLanguage, onLanguage, language } from "../i18n.js";
import { gameById } from "../games/index.js";
import { loadGame, loaded } from "../games/load.js";
import { trouble } from "../loading.js";
import { playerChip, resultTitle, showClocks, swatch } from "../chips.js";
import { HostClock } from "../clock.js";

const clock = new HostClock(), now = () => clock.now(Date.now());
const tell = m => parent.postMessage(m, location.origin);
let hand = null, mounted = null, picked = null;

function draw() {
  if (!hand) { mounted = null; $("turner").replaceChildren(); return; }
  const { seat, seats, g } = hand, game = gameById(hand.game);
  if (!loaded(game)) return;
  const turn = game.turnOf(g), res = game.result(g), you = i => i === seat;
  const viewing = game.pickPlayer ? picked ?? seat : null;
  const pick = game.pickPlayer && (i => { picked = i === seat ? null : i; draw(); });
  $("chips").replaceChildren(...seats.map((s, i) => playerChip(game, g, s, i, { turn, over: !!res, you, viewing, pick })));
  showClocks($("chips"), game, g, now());
  const ctx = {
    mine: [seat], seats, you, viewing, now, redraw: draw, role: null,
    act: (action, as = game.turnOf(hand.g)) => { if (as === seat) tell({ act: action }); },
    live: (data, as) => { if (as === seat) tell({ live: data }); },
    give: () => null,
  };
  $("status").replaceChildren(...(turn >= 0 && !res ? [swatch(seats[turn].color)] : []), res ? resultTitle(res, seats, you) : game.status(g, ctx));
  if (mounted !== game.id) {
    $("turner").replaceChildren();
    $("turner").dataset.game = game.id;
    game.view.mount($("turner"), ctx);
    mounted = game.id;
  }
  game.view.render(g, ctx);
}

async function take(next) {
  const other = !next || !hand || hand.game !== next.game;
  if (other || hand.seat !== next.seat) { mounted = null; picked = null; }
  hand = next;
  if (!next) return draw();
  clock.heard(next.clock, Date.now());
  if (next.lang && next.lang !== language()) await setLanguage(next.lang).catch(() => {});
  const game = gameById(next.game);
  if (!loaded(game)) {
    $("chips").replaceChildren(); $("turner").replaceChildren();
    $("status").textContent = t("Loading {game}…", { game: game.name });
    try { await loadGame(game.id); }
    catch (e) {
      if (hand && hand.game === next.game) $("status").textContent = trouble(game, e).text;
      setTimeout(() => { if (hand && hand.game === next.game && !loaded(game)) take(hand); }, 3000);
      return;
    }
  }
  draw();
}

addEventListener("message", e => {
  if (e.source !== parent || e.origin !== location.origin || !e.data) return;
  if ("hand" in e.data) take(e.data.hand);
  else if ("live" in e.data && hand && mounted) { const { view } = gameById(hand.game); if (view.live) view.live(e.data.seat, e.data.live, now()); }
});
setInterval(() => { if (hand && mounted) showClocks($("chips"), gameById(hand.game), hand.g, now()); }, 250);
onLanguage(() => { mounted = null; draw(); });
if (parent !== window) tell({ ready: true });
