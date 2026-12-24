// Cabeceiras' automatic player for the hover preview: the computer takes both places (rules.js robot),
// then the preview only has to keep the match's clock moving.
export function demo(g) {
  if (g.done) return null;
  const human = g.robot.indexOf(false);
  return human >= 0 ? { seat: human, action: { t: "robot" } } : { seat: 0, action: { t: "sync" } };
}
