// The home screen's preview: the robots of solutions.js walk through the test track. Starting a
// chamber queues everything they do in it, and "sync" keeps the clock moving in between.
export const demo = g => {
  if (g.done) return null;
  return { seat: 0, action: { t: g.shown === g.chamber ? "sync" : "show" } };
};
