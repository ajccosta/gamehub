// What a private game's page sends the other player's, as live data (ctx.live), which has to stay short
// (LIVE_MAX in host.js): the message's JSON cut in pieces {k: which, p: text, end: 1 on the last}.
const LENGTH = 130, MOST = 64;   // short enough with every character escaped

export function pieces(data) {
  const text = JSON.stringify(data) ?? "", n = Math.max(1, Math.ceil(text.length / LENGTH));
  if (n > MOST) return [];
  return Array.from({ length: n }, (_, k) => ({ k, p: text.slice(k * LENGTH, (k + 1) * LENGTH), ...(k === n - 1 && { end: 1 }) }));
}

// Puts one sender's pieces together: give it each as it comes -> {data} once a message is whole, or null.
// Pieces come in order; one missing loses the message, and the page asks for it again.
export function joiner() {
  let have = null;
  return piece => {
    if (!piece || typeof piece.p !== "string") return null;
    if (piece.k === 0) have = [];
    if (!have || piece.k !== have.length || have.length >= MOST) { have = null; return null; }
    have.push(piece.p);
    if (!piece.end) return null;
    const text = have.join("");
    have = null;
    try { return { data: JSON.parse(text) }; } catch { return null; }
  };
}
