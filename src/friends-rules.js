// Accounts and friends: what a request may hold, who may do what to whom, and what a friend gets to see.
// Plain functions over JSON. The server that keeps it all (relay/friends.cjs) follows this file, and so do
// the hub's screens (friends.js, account-sync.js), so a new action, setting, status or picture is one
// more entry in its table here. It imports nothing: the server runs a copy of it.
//
// A person: {code, friends: [id], asked: {id: day} (waiting for their answer), asks: {id: day} (waiting for
// ours), blocked: [id], hidden, open, pic: {figure, colour}, kept: {...SYNCED}, played: {game: [n, vs computer]}}
// The book is {people: {player id: person}}, changed in place, as it's the server's store. Days are whole
// days since 1970: nothing here needs to know more about when.
export const MAX = { friends: 200, asked: 50, asks: 50, blocked: 200, kept: 200, games: 100 };
export const ASK_DAYS = 30;                       // then a request nobody answered goes
export const IDLE_DAYS = 180;
export const HERE_EVERY = 45e3, AWAY_AFTER = 150e3;   // how often a device says it's here; after how long without, it isn't
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", CODE_LENGTH = 10;
export const FIGURES = ["cat", "fox", "frog", "owl", "bear", "robot", "ghost", "rocket"];   // drawn in pictures.js
export const COLOURS = ["red", "orange", "green", "teal", "blue", "purple"];

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
const plain = v => !!v && typeof v === "object" && !Array.isArray(v);
const size = o => Object.keys(o).length;
export const dayOf = ms => Math.floor(ms / 864e5);

// What follows the account to another device. read(v) gives the value kept, or undefined to refuse it;
// merge(old, new) joins two devices' (without one, the newer wins).
const oneOf = (...list) => v => list.includes(v) ? v : undefined;
export const SYNCED = {
  language: { read: v => typeof v === "string" && /^(auto|[a-z]{2}(-[A-Z]{2})?)$/.test(v) ? v : undefined },
  theme: { read: oneOf("auto", "light", "dark") },
  sound: { read: v => typeof v === "number" && v >= 0 && v <= 1 ? v : undefined },
  talk: { read: oneOf("toggle", "hold") },
  portals: {   // the chambers finished. Only those the server knows of are kept (known.mjs), so nothing else fills it
    known: "chambers",
    read: v => Array.isArray(v) && v.length <= MAX.kept && v.every(id => typeof id === "string" && /^[a-z0-9-]{1,32}$/.test(id)) ? [...new Set(v)] : undefined,
    merge: (a, b) => [...new Set([...a, ...b])].slice(0, MAX.kept),
  },
};

// Reads an object field by field with a table of readers: anything not in it, or not right, refuses it all.
function each(v, read, most) {
  if (!plain(v) || size(v) > most) return undefined;
  const out = {};
  for (const k of Object.keys(v)) {
    const got = read(k, v[k]);
    if (got === undefined) return undefined;
    out[k] = got;
  }
  return out;
}
const string = (re, max = 64) => v => typeof v === "string" && v.length <= max && re.test(v) ? v : undefined;
const flag = v => typeof v === "boolean" ? v : undefined;
const GAME = /^[a-z0-9-]{1,24}$/;
const FIELDS = {
  tab: string(/^[A-Za-z0-9_-]{8}$/),              // one page open in a browser, made up by it
  playing: string(/^([a-z0-9-]{1,24})?$/),        // the game, or "" for one it won't name
  peer: string(/^[a-z0-9-]+$/), token: string(/./),   // proof that this page hosts a room
  code: string(/^/),                              // whatever was typed: a malformed one is just not found
  who: string(/^[A-Za-z0-9_-]{10}$/),
  hidden: flag, open: flag, sure: v => v === true ? v : undefined,
  pic: v => plain(v) && size(v) === 2 && FIGURES.includes(own(v, "figure")) && COLOURS.includes(own(v, "colour")) ? { figure: v.figure, colour: v.colour } : undefined,
  kept: v => each(v, (k, x) => own(SYNCED, k) && SYNCED[k].read(x), 20),
  played: v => each(v, (k, x) => GAME.test(k) && Array.isArray(x) && x.length === 2 && x.every(Number.isInteger) && x[0] >= 1 && x[0] <= 1000 && x[1] >= 0 && x[1] <= x[0] ? [x[0], x[1]] : undefined, MAX.games),
};
// What can be asked of the server, and the fields each must and may bring.
export const REQUESTS = {
  look: {},                                       // everything of one's own, and the friends' status
  start: {},                                      // the same, starting an account's extras if there are none
  here: { must: ["tab"], may: ["playing", "peer", "token"] },
  bye: { must: ["tab"] },
  code: {},                                       // a new friend code instead of the old one
  peek: { must: ["code"] },                       // whose code it is
  add: { must: ["code"] },
  accept: { must: ["who"] }, decline: { must: ["who"] }, cancel: { must: ["who"] },
  remove: { must: ["who"] }, block: { must: ["who"] }, unblock: { must: ["who"] },
  set: { may: ["hidden", "open", "pic"] },
  keep: { must: ["kept"] },
  played: { must: ["played"] },
  data: {},                                       // everything the server has on this player
  others: {},                                     // signs out the player's other devices
  delete: { must: ["sure"] },
};
// What someone sent -> a new object {do, pid, secret, ...fields}, or null when it isn't exactly right.
export function readRequest(sent) {
  if (!plain(sent)) return null;
  const what = own(sent, "do"), shape = typeof what === "string" ? own(REQUESTS, what) : undefined;
  if (!shape) return null;
  const out = { do: what }, must = shape.must || [], may = shape.may || [];
  for (const k of ["pid", "secret"]) {
    const v = own(sent, k);
    if (typeof v !== "string" || !v || v.length > 64) return null;
    out[k] = v;
  }
  if (must.some(k => own(sent, k) === undefined)) return null;
  for (const k of Object.keys(sent)) {
    if (k in out) { if (Object.prototype.hasOwnProperty.call(out, k)) continue; return null; }
    if (!must.includes(k) && !may.includes(k)) return null;
    const v = FIELDS[k](sent[k]);
    if (v === undefined) return null;
    out[k] = v;
  }
  return out;
}

export const newBook = () => ({ people: {} });
// seen: the day they last opened the hub, to tell who has gone for good (idle, below).
export const newPerson = (code, today = 0) => ({ code, seen: today, friends: [], asked: {}, asks: {}, blocked: [], hidden: false, open: false, pic: null, kept: {}, played: {} });
export const personOf = (book, id) => own(book.people, id);

const without = (list, id) => list.filter(x => x !== id);
function befriend(a, me, b, them) {
  if (a.friends.length >= MAX.friends) return "many";
  if (b.friends.length >= MAX.friends) return "full";
  a.friends = [...without(a.friends, them), them];
  b.friends = [...without(b.friends, me), me];
  for (const [p, id] of [[a, them], [b, me]]) { delete p.asked[id]; delete p.asks[id]; }
  return "ok";
}
// What one person can do to another. Each gives "ok", or why not: "you" (it's yourself), "friend" (already),
// "blocked" (by you), "none" (nothing there to act on), "many" (your list is full), "full" (theirs is).
// Declining and blocking say nothing to the other person: their request goes on waiting. "full" is
// answered before looking at blocks, so that it doesn't tell either.
export const FRIEND_ACTIONS = {
  add(book, me, them, day) {
    const a = personOf(book, me), b = personOf(book, them);
    if (me === them) return "you";
    if (a.friends.includes(them)) return "friend";
    if (a.blocked.includes(them)) return "blocked";
    if (own(b.asked, me) !== undefined) return befriend(a, me, b, them);   // both want to
    if (own(a.asked, them) !== undefined) return "ok";
    if (size(a.asked) >= MAX.asked) return "many";
    if (size(b.asks) >= MAX.asks) return "full";
    a.asked[them] = day;
    if (!b.blocked.includes(me)) b.asks[me] = day;
    return "ok";
  },
  accept(book, me, them) {
    const a = personOf(book, me), b = personOf(book, them);
    return b && own(a.asks, them) !== undefined ? befriend(a, me, b, them) : "none";
  },
  decline(book, me, them) {
    const a = personOf(book, me);
    if (own(a.asks, them) === undefined) return "none";
    delete a.asks[them];
    return "ok";
  },
  cancel(book, me, them) {
    const a = personOf(book, me), b = personOf(book, them);
    if (own(a.asked, them) === undefined) return "none";
    delete a.asked[them];
    if (b) delete b.asks[me];
    return "ok";
  },
  remove(book, me, them) {
    const a = personOf(book, me), b = personOf(book, them);
    if (!a.friends.includes(them)) return "none";
    a.friends = without(a.friends, them);
    if (b) b.friends = without(b.friends, me);
    return "ok";
  },
  // Only someone there is already something with, so this can't be used to try out ids.
  block(book, me, them) {
    const a = personOf(book, me), b = personOf(book, them);
    if (a.blocked.includes(them)) return "ok";
    if (!a.friends.includes(them) && own(a.asks, them) === undefined && own(a.asked, them) === undefined) return "none";
    if (a.blocked.length >= MAX.blocked) return "many";
    FRIEND_ACTIONS.remove(book, me, them);
    FRIEND_ACTIONS.cancel(book, me, them);
    delete a.asks[them];
    a.blocked = [...a.blocked, them];
    return "ok";
  },
  unblock(book, me, them) {
    const a = personOf(book, me);
    if (!a.blocked.includes(them)) return "none";
    a.blocked = without(a.blocked, them);
    return "ok";
  },
};

// Keeps synced things, merged with what was there. Totals of games only ever grow.
export function keep(person, kept, known = {}) {
  for (const k of Object.keys(kept)) {
    const { merge, known: list } = SYNCED[k], old = own(person.kept, k);
    const fresh = list ? kept[k].filter(x => (known[list] || []).includes(x)) : kept[k];
    person.kept[k] = merge && old !== undefined ? merge(old, fresh) : fresh;
  }
}
export function addPlayed(person, played, games) {
  for (const g of Object.keys(played)) {
    if (!games.includes(g)) continue;             // a game this server doesn't know yet
    const [n, cpu] = own(person.played, g) || [0, 0];
    if (n < 1e6) person.played[g] = [n + played[g][0], cpu + played[g][1]];
  }
}

// Takes someone out of the book, and out of everyone else's lists.
export function forget(book, id) {
  delete book.people[id];
  for (const p of Object.values(book.people)) {
    delete p.asked[id]; delete p.asks[id];
    if (p.friends.includes(id)) p.friends = without(p.friends, id);
    if (p.blocked.includes(id)) p.blocked = without(p.blocked, id);
  }
}

// What a friend sees of someone, best first. devices: [{at, playing?, room?}], one for each page they have
// open; room is a room they host that friends may join. Appearing offline and being away give the very same.
export const STATUSES = ["playing", "online", "offline"];
export function statusOf(devices, hidden, now) {
  const live = hidden ? [] : devices.filter(d => now - d.at < AWAY_AFTER && now >= d.at);
  if (!live.length) return { is: "offline" };
  const d = live.find(x => x.playing !== undefined) || live.find(x => x.room) || live[0];
  return { is: d.playing !== undefined ? "playing" : "online", ...(d.playing && { game: d.playing }), ...(d.room && { room: d.room }) };
}

// Everything a person gets to see: their own, and of each other person no more than a name, a picture and,
// for friends only, the status. nameOf(id): undefined for a player who is gone. devicesOf(id): as above.
export function viewOf(book, me, { nameOf, devicesOf, now }) {
  const p = personOf(book, me), today = dayOf(now);
  const card = id => ({ id, name: nameOf(id), pic: (personOf(book, id) || {}).pic || null });
  const cards = ids => ids.map(card).filter(c => c.name !== undefined);
  const waiting = list => cards(Object.keys(list).filter(id => today - list[id] < ASK_DAYS));
  // Both sides have to have the other: whatever happened to one list, nobody sees a stranger's status.
  const friends = cards(p.friends).map(c => {
    const f = personOf(book, c.id);
    return { ...c, ...(f && f.friends.includes(me) ? statusOf(devicesOf(c.id), f.hidden, now) : { is: "offline" }) };
  });
  return { code: p.code, hidden: p.hidden, open: p.open, pic: p.pic, kept: p.kept, played: p.played,
    friends, asks: waiting(p.asks), asked: waiting(p.asked), blocked: cards(p.blocked) };
}
// Requests past their time leave both lists on the same day.
export function tidy(book, today) {
  let gone = 0;
  for (const p of Object.values(book.people)) for (const list of [p.asked, p.asks])
    for (const id of Object.keys(list)) if (today - list[id] >= ASK_DAYS) { delete list[id]; gone++; }
  return gone;
}

// Players who never signed in with an account and haven't been back for IDLE_DAYS: their browser has most
// likely forgotten them, and nobody else can be them. signedIn: a Set of players.
export const idle = (book, today, signedIn) => Object.keys(book.people).filter(id => !signedIn.has(id) && today - book.people[id].seen >= IDLE_DAYS);

// A typed code or a friend link as the code alone, or "" when it can't be one.
export function codeIn(s) {
  const code = String(s).replace(/^.*#friend=/i, "").replace(/[\s-]/g, "").toUpperCase();
  return code.length === CODE_LENGTH && [...code].every(c => CODE_CHARS.includes(c)) ? code : "";
}
