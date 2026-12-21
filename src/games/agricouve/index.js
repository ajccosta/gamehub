// Agricoula: the hub-facing module (see games/index.js for the shape).
import { SETTINGS, SPACES, ROUNDS, HARVESTS, newGame, act, removePlayer, turnOf, scoreSheet, need } from "./rules.js";
import { view } from "./view.js";
import { demo } from "./demo.js";
import { ai } from "./ai.js";

const nextHarvest = g => HARVESTS.find(r => r >= g.round);

export default {
  id: "agricouve",
  name: "Agricoula",
  category: "board",
  emoji: "🥬",
  // A corner of a farm: a plowed field beside a wooden house.
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="3" fill="#6f9f4a"/>
    <rect x="4.5" y="4.5" width="11" height="23" rx="1.5" fill="#b07a43"/><path d="M7.5 7v18M10 7v18M12.5 7v18" stroke="#6d4a2a" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M18.5 27V17.5h10V27z" fill="#d9a86a" stroke="#7b4f24" stroke-width="1.2"/><path d="M17 18l6.5-6.5L30 18z" fill="#c0453a"/>
    <path d="M22.3 27v-5.5h2.4V27z" fill="#6d4a2a"/></svg>`,
  tagline: "Farm, fence, feed the family, fourteen rounds.",
  minPlayers: 1,
  maxPlayers: 5,
  css: new URL("./style.css", import.meta.url).href,
  pickPlayer: true, // everyone has their own farm: the player strip picks whose is shown
  rules: [
    "Each round, take turns putting your family members on <b>action spaces</b>, one at a time; a space taken is closed for the round. Wood, clay, reed, food and animals <b>pile up</b> on their spaces until someone takes them. A new space is turned up every round.",
    "On your 3×5 farm, <b>build rooms</b> next to your house, <b>plow fields</b> next to each other, <b>fence pastures</b> (2 animals a space, doubled by each stable in it), build stables, <b>renovate</b> wood to clay to stone, and <b>have children</b> when you have a spare room: each child is one more worker from next round.",
    "After rounds 4, 7, 9, 11, 13 and 14 comes the <b>harvest</b>: each sown field gives 1, then every family member eats 2 food (a newborn 1). Fireplaces and hearths cook vegetables and animals, ovens bake grain. Each food you can't pay is a <b>begging card</b>, −3. Then each kind of animal with a pair has one young, if it has room.",
    "At the end, score fields, pastures, grain, vegetables, sheep, boar and cattle (−1 for none, up to 4), −1 per unused space, 1 per fenced stable, 1 per clay room or 2 per stone room, 3 per family member, and your improvements.",
  ],
  settings: SETTINGS,
  newGame: (players, settings) => newGame(players, settings),
  act: (g, seat, a) => act(g, seat, a),
  removePlayer: (g, seat) => removePlayer(g, seat),
  turnOf,
  score: (g, i) => String(scoreSheet(g.players[i]).total),
  note: (g, i) => { const p = g.players[i]; return p.out ? "" : `${p.people}👤 ${p.goods.food}🍲`; },
  status(g, ctx) {
    if (g.done) return "Game over";
    const round = `Round ${g.round}/${ROUNDS}`, h = nextHarvest(g);
    const when = h === g.round ? "harvest after this round" : `harvest after round ${h}`;
    if (g.phase === "feed") {
      const mine = ctx.mine.filter(s => !g.players[s].fed);
      if (!mine.length) return `${round} · Harvest: waiting for ${g.players.filter(p => !p.fed).map(p => p.name).join(", ")} to eat…`;
      const s = mine[0], p = g.players[s];
      return `${round} · Harvest: ${ctx.you(s) ? "feed your family" : `feed ${p.name}'s family`} (${need(p)} 🍲)`;
    }
    const p = g.players[g.turn];
    if (!ctx.mine.includes(g.turn)) return `${round} · ${p.name} is ${g.doing ? `on ${SPACES[g.doing.space].name}` : "choosing a space"}… · ${when}`;
    const who = ctx.you(g.turn) ? "Your" : p.name + "'s";
    return `${round} · ${who} turn: ${g.doing ? SPACES[g.doing.space].name.toLowerCase() : "pick an action space"} · ${when}`;
  },
  result(g) {
    if (!g.done) return null;
    const ranked = g.players.map((_, i) => i).filter(i => !g.players[i].out).sort((a, b) => scoreSheet(g.players[b]).total - scoreSheet(g.players[a]).total);
    return { winners: g.winners, lines: ranked.map(i => `${g.players[i].name}: ${scoreSheet(g.players[i]).total} points`) };
  },
  view,
  demo,
  ai,
};
