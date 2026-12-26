// The ids of the games and languages there are, which a player's note may name (src/feedback-rules.js), and
// of the Portals chambers, which an account may have finished (src/friends-rules.js).
// The server doesn't get the games themselves: relay/deploy-matchmaker.sh sends it what this prints.
//   node relay/known.mjs   -> {"games": [...], "langs": [...], "chambers": [...]}
import { GAMES } from "../src/games/index.js";
import { PRIVATE } from "../src/private/games.js";
import { CHAMBERS } from "../src/games/portals/chambers.js";
import { LANGUAGES } from "../src/i18n.js";
import { pathToFileURL } from "node:url";

export const known = { games: [...new Set([...GAMES, ...PRIVATE].map(g => g.id))], langs: LANGUAGES.map(l => l.id), chambers: CHAMBERS.map(c => c.id) };
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(known));
