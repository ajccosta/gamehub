// Penacova's computer players run inside the rules (rules.js robot), so every device plays them the same;
// the hub only needs their levels to offer them in the lobby.
import { LEVELS } from "./rules.js";

export const ai = { levels: LEVELS.map(({ id, name, def }) => ({ id, name, def })) };
