// What other devices send (a room, a move, live data, a recording, a shared game) goes through here where
// it arrives. Views draw much of it as HTML: colours, counts, picks. In an honest game none of that can
// be markup, but the sender decides what it holds. So the characters that could start a tag or end an
// attribute become ones that look alike, and a colour has to be written like one. Chat stays as typed:
// it's only ever shown as text. Everything is changed in place, as it's ours alone.
const ALIKE = { "<": "‹", ">": "›", '"': "”" };
const plain = s => /[<>"]/.test(s) ? s.replace(/[<>"]/g, c => ALIKE[c]) : s;

// A colour as CSS writes it, or "" for anything else.
export const safeColor = c => typeof c === "string" && /^[#\w(). %,-]{0,40}$/.test(c) ? c : "";

export function tidy(v, key) {
  if (typeof v === "string") return key === "color" ? safeColor(v) : plain(v);
  if (!v || typeof v !== "object" || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = tidy(v[i], key); return v; }
  for (const k of Object.keys(v)) {
    const is = tidy(v[k], k), name = plain(k);
    if (name !== k) { delete v[k]; v[name] = is; } else if (is !== v[k]) v[k] = is;
  }
  return v;
}

// A message between a host and a guest: {t, …}, with the room in it or not. `view`: of the game being
// played. One with `exact` gets its live data as it was sent: it never draws it, but passes it on to a page
// of its own (private/view.js).
export function tidyMessage(msg, view) {
  if (!msg || typeof msg !== "object") return null;
  const { text, data } = msg, chat = msg.room && Array.isArray(msg.room.chat) ? msg.room.chat : [];
  const said = chat.map(m => m && m.text);
  if (view && view.exact) delete msg.data;
  tidy(msg);
  if (typeof text === "string") msg.text = text;
  if (view && view.exact) msg.data = data;
  chat.forEach((m, i) => { if (m && typeof said[i] === "string") m.text = said[i]; });
  return msg;
}
