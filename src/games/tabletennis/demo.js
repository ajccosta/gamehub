// Table tennis's automatic player: the computer takes both paddles, then the ball's clock only has to
// keep moving.
export function demo(g) {
  if (g.done) return null;
  const human = g.robot.indexOf(false);
  return human >= 0 ? { seat: human, action: { t: "robot" } } : { seat: 0, action: { t: "sync" } };
}
