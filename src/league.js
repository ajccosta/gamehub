// Players' ratings and tournaments. The matchmaking server keeps them (relay/matchmaker-server.cjs) and
// the hub draws them; both use these plain functions over JSON, so the server only adds who is asking
// and where it's all kept. Nothing here imports anything, so the server can load it as it is.
//
// A player: {name, since, ratings: {pool: {r, n, w, l, d, best}}, history: [game, newest first]}, where a
// pool is a game's id or ALL (every game; see POOLS), n the games rated in it, w/l/d its wins, losses and
// draws and best the highest it has been. A game in the history:
//   {game, at, result: "win" | "loss" | "draw", vs: [{id, name}], ratings: {pool: [after, change]}, t?: tournament code}
// A tournament:
//   {code, name, game, games?: [gameId], format, owner, players: [{id, name}], phase: "open" | "play" | "done",
//    round, seed, order: [id] (seeded), matches: [{id, round, game, players: [id, id | null],
//    winner: id | "draw" | null, room}], created}
// A mixed tournament has `games`, two or more, and each round is one of them, drawn at random; it's
// always on points (a format whose `draws` is true). `game` is then just its first game.
// Every match is two players; null is a bye, which the other player wins on the spot. The host of a
// match is its first player, who tells the server its room code (`room`) so the other can join.

export const ELO_START = 1200, ELO_K = 32;
export const MAX_ENTRANTS = 32, HISTORY = 300, MAX_GAMES = 40;

// The ratings a game counts toward: its own and the overall one. A new kind (say, per category) is one
// more entry.
export const ALL = "all";
export const POOLS = [game => game, () => ALL];
const TALLY = { win: "w", loss: "l", draw: "d" };
// How a game went for one of its n players: everyone or nobody winning is a draw.
export const outcome = (winners, i, n) => winners.length === 0 || winners.length === n ? "draw" : winners.includes(i) ? "win" : "loss";

export const newPlayer = (name, at) => ({ name, since: at, ratings: {}, history: [] });
// A player from an older file, which kept {r, n} ratings and `recent`: [{game, at, won, vs: [names]}].
export function upgradePlayer(p) {
  if (!p.history) p.history = (p.recent || []).map(g => ({ game: g.game, at: g.at, result: g.won ? "win" : "loss", vs: g.vs.map(name => ({ name })), ratings: {} }));
  delete p.recent;
  if (p.since == null && p.history.length) p.since = p.history[p.history.length - 1].at;
  return p;
}

// Elo for any number of players: every pair is a game of its own, scored 1 to whoever won and ½ when
// both or neither did, and each player moves by K/(n-1) of their summed surprise. Returns the changes.
export function eloChanges(ratings, winners) {
  const n = ratings.length, won = i => winners.includes(i);
  return ratings.map((r, i) => {
    let d = 0;
    for (let j = 0; j < n; j++) if (j !== i) {
      const s = won(i) === won(j) ? 0.5 : won(i) ? 1 : 0;
      d += s - 1 / (1 + 10 ** ((ratings[j] - r) / 400));
    }
    return n > 1 ? Math.round(ELO_K * d / (n - 1)) : 0;
  });
}

// A finished game between registered players: their ratings in each of its pools, and their histories.
// `players` is the server's {id: player}; changed in place, as it's the server's store. Returns the
// changes to the game's own ratings.
export function recordGame(players, { game, at, ids, winners, t }) {
  const ps = ids.map(id => players[id]), n = ps.length, results = ps.map((p, i) => outcome(winners, i, n));
  const moves = POOLS.map(pool => pool(game)).map(key => {
    const old = ps.map(p => ({ r: ELO_START, n: 0, w: 0, l: 0, d: 0, ...p.ratings[key] })), ds = eloChanges(old.map(o => o.r), winners);
    ps.forEach((p, i) => {
      const o = old[i], r = o.r + ds[i], k = TALLY[results[i]];
      p.ratings[key] = { ...o, r, n: o.n + 1, [k]: o[k] + 1, best: Math.max(o.best ?? o.r, r) };
    });
    return { key, ds };
  });
  ps.forEach((p, i) => {
    p.history = [{ game, at, result: results[i], vs: ids.flatMap((id, j) => j === i ? [] : [{ id, name: ps[j].name }]),
      ratings: Object.fromEntries(moves.map(m => [m.key, [p.ratings[m.key].r, m.ds[i]]])), ...(t && { t }) }, ...p.history].slice(0, HISTORY);
  });
  return moves[0].ds;
}
// A player's games in a pool, newest first, and their rating after each, oldest first (for a graph).
export const gamesIn = (p, pool) => p.history.filter(g => pool === ALL || g.game === pool);
export const ratingSeries = (p, pool) => p.history.filter(g => g.ratings && g.ratings[pool]).map(g => g.ratings[pool][0]).reverse();
export function leaderboard(players, game, max = 50) {
  return Object.entries(players).filter(([, p]) => Object.hasOwn(p.ratings, game))
    .map(([id, p]) => ({ id, name: p.name, r: p.ratings[game].r, n: p.ratings[game].n }))
    .sort((a, b) => b.r - a.r || b.n - a.n).slice(0, max);
}

// A seeded shuffle, so a tournament's draw can be checked and tested.
function shuffle(list, seed) {
  const a = [...list];
  let s = seed >>> 0 || 1;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Points so far (a win or a bye 1, a draw ½), and who each player has met.
function tally(t) {
  const pts = Object.fromEntries(t.order.map(id => [id, 0])), met = Object.fromEntries(t.order.map(id => [id, new Set()]));
  for (const m of t.matches) {
    const [a, b] = m.players;
    if (b) { met[a].add(b); met[b].add(a); }
    if (m.winner === "draw") { pts[a] += 0.5; pts[b] += 0.5; }
    else if (m.winner) pts[m.winner] += 1;
  }
  return { pts, met };
}

// Formats: how each round is paired. `pairs(t)` gives the pairs for round t.round, or null when the
// tournament is over. A new format is one more entry.
export const FORMATS = {
  knockout: {
    name: "Knockout", draws: false,
    // Round one puts the top of the seeded order against the bottom, so the byes go to the top seeds.
    pairs(t) {
      if (t.round === 1) {
        let size = 1;
        while (size < t.order.length) size *= 2;
        return Array.from({ length: size / 2 }, (_, i) => [t.order[i], t.order[size - 1 - i] ?? null]);
      }
      const left = t.matches.filter(m => m.round === t.round - 1).map(m => m.winner);
      return left.length < 2 ? null : Array.from({ length: left.length / 2 }, (_, i) => [left[2 * i], left[2 * i + 1]]);
    },
  },
  roundrobin: {
    name: "Round robin", draws: true,
    // The circle method: the first player stays put and the rest turn one place each round.
    pairs(t) {
      const list = t.order.length % 2 ? [...t.order, null] : [...t.order], m = list.length;
      if (t.round > m - 1) return null;
      const rest = list.slice(1), k = (t.round - 1) % rest.length;
      const ring = [list[0], ...rest.slice(rest.length - k), ...rest.slice(0, rest.length - k)];
      return Array.from({ length: m / 2 }, (_, i) => [ring[i], ring[m - 1 - i]]).map(([a, b]) => a === null ? [b, null] : [a, b]);
    },
  },
  swiss: {
    name: "Swiss", draws: true,
    // As many rounds as a knockout would take. Players on equal points meet where they can, nobody
    // twice; with an odd number the lowest-placed player who hasn't had a bye gets one.
    // A mixed tournament plays at least one round per game where there are players enough for that.
    pairs(t) {
      const n = t.order.length, rounds = Math.max(Math.ceil(Math.log2(n)), Math.min(gamesOf(t).length, n - (n % 2 ? 0 : 1)));
      if (t.round > rounds) return null;
      const { pts, met } = tally(t);
      const ranked = [...t.order].sort((a, b) => pts[b] - pts[a] || t.order.indexOf(a) - t.order.indexOf(b));
      let bye = null;
      if (ranked.length % 2) {
        const hadBye = new Set(t.matches.filter(m => !m.players[1]).map(m => m.players[0]));
        bye = [...ranked].reverse().find(id => !hadBye.has(id)) ?? ranked[ranked.length - 1];
        ranked.splice(ranked.indexOf(bye), 1);
      }
      const out = [];
      while (ranked.length) {
        const a = ranked.shift(), i = Math.max(0, ranked.findIndex(b => !met[a].has(b)));
        out.push([a, ranked.splice(i, 1)[0]]);
      }
      return bye ? [...out, [bye, null]] : out;
    },
  },
};

// The games a tournament is played at, and the one a round or match is.
export const gamesOf = t => t.games && t.games.length ? t.games : [t.game];
export const mixed = t => gamesOf(t).length > 1;
export const matchGame = (t, m) => m.game || t.game;
// Each game once, in a shuffled order, before any comes round again (and not twice in a row).
export function roundGame(t, round) {
  const all = gamesOf(t), k = all.length, cycle = Math.floor((round - 1) / k);
  if (k === 1) return all[0];
  let bag = shuffle(all, (t.seed || 1) + cycle);
  if (cycle && bag[0] === shuffle(all, (t.seed || 1) + cycle - 1)[k - 1]) bag = [...bag.slice(1), bag[0]];
  return bag[(round - 1) % k];
}
const cleanGames = games => Array.isArray(games) ? [...new Set(games.filter(g => typeof g === "string" && g))].slice(0, MAX_GAMES) : [];

export function newTournament({ code, name, game, games, format, owner, at }) {
  if (!FORMATS[format]) return null;
  const list = cleanGames(games);
  if (list.length > 1 && !FORMATS[format].draws) return null;
  return { code, name, game: list[0] || game, ...(list.length > 1 && { games: list }), format, owner: owner.id,
    players: [{ id: owner.id, name: owner.name }], phase: "open", round: 0, order: [], matches: [], created: at };
}
// The owner picks which games a mixed tournament has until it starts: two or more.
export function setGames(t, id, games) {
  const list = cleanGames(games);
  if (t.phase !== "open" || id !== t.owner || !mixed(t) || list.length < 2) return null;
  return { ...t, game: list[0], games: list };
}
export function joinTournament(t, player) {
  if (t.phase !== "open" || t.players.length >= MAX_ENTRANTS || t.players.some(p => p.id === player.id)) return null;
  return { ...t, players: [...t.players, { id: player.id, name: player.name }] };
}
// The owner can't leave: they cancel it instead (the server deletes it).
export function leaveTournament(t, id) {
  if (t.phase !== "open" || id === t.owner || !t.players.some(p => p.id === id)) return null;
  return { ...t, players: t.players.filter(p => p.id !== id) };
}
export function startTournament(t, seed) {
  if (t.phase !== "open" || t.players.length < 2) return null;
  return nextRound({ ...t, phase: "play", round: 0, seed, order: shuffle(t.players.map(p => p.id), seed) });
}
// A player whose account was deleted leaves only this id, which no real one looks like, and no name. Whoever
// meets them in a tournament goes through.
const GONE = "gone:";
export const isGone = id => typeof id === "string" && id.startsWith(GONE);
// Takes a player out of the server's store ({players, secrets, accounts, tournaments, results}). Games they
// played stay in the others' histories, against nobody in particular. mark: random, unlike any other's.
export function forgetPlayer(db, id, mark) {
  const gone = GONE + mark, swap = x => x === id ? gone : x;
  delete db.players[id];
  delete db.secrets[id];
  for (const [account, pid] of Object.entries(db.accounts)) if (pid === id) delete db.accounts[account];
  for (const p of Object.values(db.players)) for (const g of p.history || [])
    if (g.vs.some(o => o.id === id)) g.vs = g.vs.map(o => o.id === id ? { id: null, name: "" } : o);
  for (const r of db.results) if (r.ids.includes(id)) r.ids = r.ids.map(x => x === id ? null : x);
  for (const [code, t] of Object.entries(db.tournaments)) {
    if (t.owner !== id && !t.players.some(p => p.id === id)) continue;
    if (t.phase === "open") {   // not started: as if they had left, or cancelled their own
      if (t.owner === id) delete db.tournaments[code]; else db.tournaments[code] = leaveTournament(t, id);
      continue;
    }
    let next = { ...t, owner: swap(t.owner), players: t.players.map(p => p.id === id ? { id: gone, name: "" } : p), order: t.order.map(swap),
      matches: t.matches.map(m => ({ ...m, players: m.players.map(swap), winner: swap(m.winner) })) };
    const left = next.phase === "play" && next.matches.find(m => !m.winner && m.players.includes(gone));
    if (left) next = reportMatch(next, left.id, left.players.find(x => x !== gone));
    db.tournaments[code] = next;
  }
}

// Pairs the next round, or ends the tournament when its format says it's over.
function nextRound(t) {
  const round = t.round + 1, pairs = FORMATS[t.format].pairs({ ...t, round });
  if (!pairs) return { ...t, phase: "done" };
  const game = roundGame(t, round);
  const made = pairs.map(([a, b], i) => ({ id: `${round}-${i + 1}`, round, game, players: [a, b], winner: !b || isGone(b) ? a : isGone(a) ? b : null, room: null }));
  const next = { ...t, round, matches: [...t.matches, ...made] };
  return made.every(m => m.winner) ? nextRound(next) : next;
}
// A match's result: the winner's id, or "draw". A knockout match can't end drawn: it's played again.
export function reportMatch(t, matchId, winner) {
  const m = t.matches.find(x => x.id === matchId);
  if (t.phase !== "play" || !m || m.winner || !(winner === "draw" || m.players.includes(winner))) return null;
  if (winner === "draw" && !FORMATS[t.format].draws) return { ...t, matches: t.matches.map(x => x === m ? { ...x, room: null } : x) };
  const next = { ...t, matches: t.matches.map(x => x === m ? { ...x, winner, room: null } : x) };
  return next.matches.every(x => x.round < t.round || x.winner) ? nextRound(next) : next;
}
export function setMatchRoom(t, matchId, id, room) {
  const m = t.matches.find(x => x.id === matchId);
  if (t.phase !== "play" || !m || m.winner || m.players[0] !== id) return null;
  return { ...t, matches: t.matches.map(x => x === m ? { ...x, room } : x) };
}

// The match a player has to play now, if any.
export const matchOf = (t, id) => t.phase === "play" ? t.matches.find(m => !m.winner && m.players.includes(id)) || null : null;

// Who's ahead: by points, then wins; in a knockout, by how far they got. Each row: {id, name, points, played, wins}.
export function standings(t) {
  const { pts } = t.order.length ? tally(t) : { pts: {} };
  const name = id => (t.players.find(p => p.id === id) || {}).name || "?";
  const rows = t.players.map(p => {
    const mine = t.matches.filter(m => m.players.includes(p.id) && m.players[1]);
    return { id: p.id, name: name(p.id), points: pts[p.id] || 0, played: mine.filter(m => m.winner).length,
      wins: mine.filter(m => m.winner === p.id).length, reached: Math.max(0, ...t.matches.filter(m => m.players.includes(p.id)).map(m => m.round)) };
  });
  return rows.sort(t.format === "knockout" ? (a, b) => b.reached - a.reached || b.wins - a.wins : (a, b) => b.points - a.points || b.wins - a.wins);
}
export function champion(t) {
  if (t.phase !== "done") return null;
  if (t.format === "knockout") { const last = t.matches[t.matches.length - 1]; return last ? last.winner : null; }
  return standings(t)[0].id;
}
