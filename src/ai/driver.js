// Plays the computer seats. The hosting tab calls driveAI after every change to the room: when it's a
// computer's turn, the worker (client.js) thinks, and the move goes in like anyone else's, once the
// board has finished showing the last one and at least a moment has passed, so it can be followed.
import { state } from "../state.js";
import { gameById } from "../games/index.js";
import { hostAct } from "../host.js";
import { think } from "./client.js";

const MIN_WAIT = 700;   // ms between a move landing and a computer answering it
let thinking = null;    // the game state a computer is answering, while it thinks
let answering = null;   // the game state computers off their turn are answering (a trade offer), while they wait

export function driveAI() {
  const room = state.room;
  if (state.role !== "host" || !room || room.phase !== "game" || state.handover) return;
  const game = gameById(room.gameId), g = room.game, turn = game.turnOf(g), seat = room.seats[turn];
  if (game.ai && game.ai.respond && answering !== g) answerOffers(room, game, g);
  if (!game.ai || turn < 0 || !seat || !seat.ai || game.result(g) || thinking === g) return;
  const job = thinking = g, t0 = Date.now();
  think(game.id, g, seat.ai.level, seat.ai.brain, turn).then(r => {
    const still = () => thinking === job && state.room === room && room.game === g;
    const go = () => {
      if (!still()) return;
      if (Date.now() - t0 < MIN_WAIT || (game.view.busy && game.view.busy())) { setTimeout(go, 100); return; }
      thinking = null;
      if (r.action) hostAct(turn, r.action);
    };
    go();
  }, e => { console.error("computer player", e); if (thinking === job) thinking = null; });
}

// Computers not on the move answer what asks them (a trade offer) through the game's ai.respond,
// one at a time and after a moment, like a player reading it. A game that decides for itself (ai.decide)
// works the answer out in the worker at the seat's level; respond only says who has something to answer.
function answerOffers(room, game, g) {
  const i = room.seats.findIndex((seat, i) => seat && seat.ai && game.ai.respond(g, i));
  if (i < 0) return;
  answering = g;
  const t0 = Date.now(), seat = room.seats[i];
  const answer = game.ai.decide ? think(game.id, g, seat.ai.level, seat.ai.brain, i).then(r => r.action) : Promise.resolve(game.ai.respond(g, i));
  answer.then(action => setTimeout(() => {
    if (answering !== g) return;
    answering = null;
    if (state.room === room && room.game === g && action) hostAct(i, action);
  }, Math.max(0, MIN_WAIT - (Date.now() - t0))), e => { console.error("computer player", e); if (answering === g) answering = null; });
}
