// Who a request counts as, and how many it may make, for the matchmaking server (matchmaker-server.cjs,
// feedback.cjs, friends.cjs).

// The addresses one person can easily switch between count as one: an IPv6 network is a /64.
function network(ip) {
  const s = String(ip || "").toLowerCase().replace(/^::ffff:(?=\d+\.)/, "").slice(0, 45);
  if (!s.includes(":")) return s;
  const [head, tail] = s.split("::"), groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : [];
    while (groups.length + end.length < 8) groups.push("0");
    groups.push(...end);
  }
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, "")).join(":");
}

// Counts what each network does, in memory only. rules: [{per: ms, each: from one network, all: from
// everyone}], every one of which must hold. The function it gives says whether a request may go ahead,
// and counts it if so. keyOf: who what it's given counts as, if not its network.
function limiter(rules, keyOf = req => network(req.ip)) {
  const windows = rules.map(rule => ({ ...rule, counts: new Map(), total: 0 }));
  for (const w of windows) setInterval(() => { w.counts = new Map(); w.total = 0; }, w.per).unref();
  return req => {
    const from = keyOf(req);
    if (windows.some(w => w.total >= w.all || (w.counts.get(from) || 0) >= w.each)) return false;
    for (const w of windows) { w.total++; w.counts.set(from, (w.counts.get(from) || 0) + 1); }
    return true;
  };
}

module.exports = { network, limiter };
