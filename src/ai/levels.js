// How strong a computer player is. One entry per level: the lobby offers them in this order, and a
// computer seat keeps its level's id. ms is the thinking time per move; maxDepth caps how far ahead it
// looks; temperature above 0 makes it pick among good moves at random (see search.js). `def` marks the
// level a computer gets when nobody picked one. A game whose computer doesn't search (a real-time one
// that plays its computer seats inside its rules) lists its own levels as `ai.levels` instead.
export const LEVELS = [
  { id: "easy", name: "Easy", ms: 200, maxDepth: 1, temperature: 0.25 },
  { id: "normal", name: "Normal", ms: 500, maxDepth: 3, temperature: 0.04, def: true },
  { id: "hard", name: "Hard", ms: 1500 },
  { id: "max", name: "Strongest", ms: 5000 },
];
export const levelById = id => LEVELS.find(l => l.id === id) || LEVELS[1];
// A level as a game's search runs it (an id, or a level of its own): a game whose moves score close together (ai.temperature < 1)
// narrows the random pick to match, so Easy still prefers a good move to a bad one.
export const searchLevel = (ai, id) => {
  const l = typeof id === "object" ? id : levelById(id);
  return l.temperature && ai.temperature ? { ...l, temperature: l.temperature * ai.temperature } : l;
};
export const levelsOf = ai => (ai && ai.levels) || LEVELS;
export const defaultLevel = ai => levelsOf(ai).find(l => l.def) || levelsOf(ai)[0];
export const levelOf = (ai, id) => levelsOf(ai).find(l => l.id === id) || defaultLevel(ai);
// Whether finished games can be reviewed move by move: only with a search to rate the moves.
export const reviewable = game => !!(game && game.ai && game.ai.encode);

// What a computer player scores positions with: the game's hand-written heuristic, or one of the
// networks the game lists in `ai.nets` ({id, name, url}).
export const HEURISTIC = { id: "heuristic", name: "Hand-written" };
export const brainsOf = ai => [HEURISTIC, ...(ai.nets || [])];

// Names the lobby gives computer players.
export const AI_NAMES = ["André", "Inês", "Lourenço", "Miguel", "Sofia", "Francisco"];
