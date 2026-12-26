// A player's profile, kept by the matchmaking server (league.js has its shape): their overall rating and
// one for each game they've played, with wins, losses, draws and their best, a graph of how the rating
// went, and their games, each with who they played and what it did to the rating. Any name on a
// leaderboard, in a tournament's standings or in someone's games opens one.
import { ALL, gamesIn, ratingSeries } from "./league.js";
import { api, myPid } from "./profile.js";
import { openSheet, sheetOpen } from "./sheets.js";
import { gameIcon } from "./ui.js";
import { GAMES } from "./games/index.js";
import { $, el } from "./utils.js";
import { t, who, locale, onLanguage } from "./i18n.js";

const SHOW = 30;   // games listed at first, and how many more each "More" shows
const RESULTS = { win: () => t("Won"), loss: () => t("Lost"), draw: () => t("Draw") };
let shown = null, pool = ALL, showing = SHOW;

// A game that has since left the hub still shows, by its id.
const gameOf = id => GAMES.find(g => g.id === id) || { id, name: id, emoji: "·" };
const poolName = p => p === ALL ? t("All games") : gameOf(p).name;
const day = at => new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

onLanguage(() => { if (shown) render(); });

export async function openPlayer(id, name) {
  if (!shown || shown.id !== id) { shown = { id, name }; pool = ALL; }
  showing = SHOW;
  render();
  openSheet("player");
  let got;
  try { got = await api(`/players/${id}`); } catch { got = { ...shown, failed: !shown.ratings }; }
  if (shown.id !== id) return;
  shown = got;
  if (sheetOpen("player")) render();
}

function render() {
  const p = shown, you = p.id === myPid();
  $("pl-title").textContent = who(p.name || "Player") + (you ? t(" (you)") : "");
  if (!p.ratings) return $("pl-body").replaceChildren(el("p", "note", p.failed ? t("Couldn't reach the matchmaking server.") : t("Loading…")));
  const out = [el("p", "note", [p.account ? t("Signed in") : t("Plays on one device"), p.since && t("playing since {day}", { day: day(p.since) })].filter(Boolean).join(" · "))];

  // Which rating: overall, or one game's. Most played first.
  const pools = [ALL, ...Object.keys(p.ratings).filter(k => k !== ALL).sort((a, b) => p.ratings[b].n - p.ratings[a].n)];
  if (!pools.includes(pool)) pool = ALL;
  const chips = el("div", "t-games");
  chips.append(...pools.map(k => {
    const b = el("button", "t-game" + (k === pool ? " on" : ""));
    b.type = "button";
    b.setAttribute("aria-pressed", k === pool);
    if (k !== ALL) b.append(gameIcon(gameOf(k)));
    b.append(el("span", "", poolName(k)));
    b.onclick = () => { pool = k; showing = SHOW; render(); };
    return b;
  }));
  if (pools.length > 1) out.push(chips);

  const r = p.ratings[pool];
  if (!r) out.push(el("p", "note", you ? t("No rated games yet. Games against players on other devices count.") : t("No rated games yet.")));
  else {
    const stats = el("div", "pl-stats"), stat = (big, small) => { const s = el("div", "pl-stat"); s.append(el("b", "", String(big)), el("span", "", small)); stats.append(s); };
    stat(r.r, pool === ALL ? t("Overall") : t("Rating"));
    stat(r.best ?? r.r, t("Best"));
    stat(r.n, t("{n|Game|Games}", { n: r.n }));
    if (r.w != null) stat(r.n ? t("{n}%", { n: Math.round(100 * (r.w + r.d / 2) / r.n) }) : "–", t("Score##share of points won"));
    out.push(stats);
    if (r.w != null) out.push(el("p", "note", t("{w} won · {l} lost · {d} drawn", { w: r.w, l: r.l, d: r.d })));
    const line = graph(ratingSeries(p, pool));
    if (line) out.push(line);
  }

  const games = gamesIn(p, pool);
  if (games.length) {
    const list = el("ol", "pl-games");
    list.append(...games.slice(0, showing).map(g => gameRow(g)));
    out.push(el("label", "", pool === ALL ? t("Games") : t("{game} games", { game: poolName(pool) })), list);
    if (games.length > showing) {
      const b = el("button", "ghost small", t("More ({n})", { n: games.length - showing }));
      b.onclick = () => { showing += SHOW; render(); };
      out.push(b);
    }
  }
  $("pl-body").replaceChildren(...out);
}

// One game: the game (in the overall list), how it went, against whom, and the rating after it.
function gameRow(g) {
  const li = el("li", "pl-game " + g.result), what = el("span", "pl-what"), vs = el("span", "pl-vs");
  if (pool === ALL) li.append(gameIcon(gameOf(g.game)));
  vs.append(t("vs") + " ");
  g.vs.forEach((o, i) => {
    if (i) vs.append(", ");
    if (!o.id) return vs.append(o.name ? who(o.name) : t("Deleted player"));
    const b = el("button", "link", who(o.name));
    b.type = "button";
    b.onclick = () => openPlayer(o.id, o.name);
    vs.append(b);
  });
  what.append(el("span", "pl-result", RESULTS[g.result]?.()), vs,
    el("span", "pl-when", [pool === ALL && gameOf(g.game).name, day(g.at), g.t && t("tournament")].filter(Boolean).join(" · ")));
  li.append(what);
  const rated = g.ratings && g.ratings[pool];
  if (rated) li.append(el("span", "pl-r", `${rated[0]} `), el("span", "pl-d", (rated[1] > 0 ? "+" : rated[1] < 0 ? "−" : "±") + Math.abs(rated[1])));
  return li;
}

// The rating after each game, as a line from the oldest to now, with its lowest and highest.
function graph(series) {
  if (series.length < 2) return null;
  const W = 300, H = 70, lo = Math.min(...series), hi = Math.max(...series), span = hi - lo || 1;
  const pts = series.map((v, i) => `${(i / (series.length - 1) * W).toFixed(1)},${(H - 4 - (v - lo) / span * (H - 8)).toFixed(1)}`).join(" ");
  const box = el("div", "pl-graph");
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${t("Rating from {a} to {b}", { a: series[0], b: series[series.length - 1] })}">
    <polyline points="${pts}" fill="none" vector-effect="non-scaling-stroke"/></svg>`;
  box.append(el("span", "pl-hi", String(hi)), el("span", "pl-lo", String(lo)));
  return box;
}
