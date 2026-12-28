// Cantigas de Amigo's computer players write inside the rules (rules.js giveBot), so every device sees the same;
// the hub only needs their levels to offer them in the lobby.
import { LEVELS } from "./compose.js";

export const ai = { levels: LEVELS.map(({ id, name, def }) => ({ id, name, def })) };
