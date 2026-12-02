// How strong a computer player is. One entry per level: the lobby offers them in this order, and a
// computer seat keeps its level's id. ms is the thinking time per move; maxDepth caps how far ahead it
// looks; temperature above 0 makes it pick among good moves at random (see search.js).
export const LEVELS = [
  { id: "easy", name: "Easy", ms: 200, maxDepth: 1, temperature: 0.25 },
  { id: "normal", name: "Normal", ms: 500, maxDepth: 3, temperature: 0.04 },
  { id: "hard", name: "Hard", ms: 1500 },
  { id: "max", name: "Strongest", ms: 5000 },
];
export const levelById = id => LEVELS.find(l => l.id === id) || LEVELS[1];

// What a computer player scores positions with: the game's hand-written heuristic, or one of the
// networks the game lists in `ai.nets` ({id, name, url}).
export const HEURISTIC = { id: "heuristic", name: "Hand-written" };
export const brainsOf = ai => [HEURISTIC, ...(ai.nets || [])];

// Names the lobby gives computer players.
export const AI_NAMES = ["André", "Inês", "Lourenço", "Miguel", "Sofia", "Francisco"];
