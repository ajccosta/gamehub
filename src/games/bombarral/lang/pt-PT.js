// European Portuguese for Bombarral.
import { legend } from "../index.js";

const POWERS = {
  "Extra bomb": "Mais uma bomba",
  "Longer flame": "Chama mais longa",
  "Speed": "Velocidade",
  "Kick": "Pontapé",
};

export default {
  ...POWERS,

  // the card and the rules
  "Lay bombs, break crates, corner the others: last one standing.": "Põe bombas, parte caixotes, encurrala os outros: ganha quem ficar de pé.",
  "Walk with the <b>arrow keys</b> or <b>WASD</b> and lay a bomb with <b>space</b>; hold two ways at once to take the next corner. On a phone, a stick walks and a button lays the bomb.":
    "Anda com as <b>setas</b> ou <b>WASD</b> e põe uma bomba com o <b>espaço</b>; mantém premidas duas direções ao mesmo tempo para virar na próxima esquina. No telemóvel, andas com um manípulo e pões a bomba com um botão.",
  "A bomb goes off after a few seconds in a <b>cross of flames</b> that stone stops, and sets off any bomb it reaches. Flames knock out anyone they touch, whoever laid the bomb. Once you step off a bomb it blocks the way.":
    "Uma bomba rebenta ao fim de uns segundos numa <b>cruz de chamas</b> que só a pedra trava, e faz rebentar as bombas a que chegar. As chamas eliminam quem tocarem, seja de quem for a bomba. Assim que sais de cima de uma bomba, ela tapa o caminho.",
  ["Crates break and may hide a power-up: " + legend() + " (walk into a bomb to send it sliding)."]:
    "Os caixotes partem-se e podem esconder um bónus: " + legend(x => POWERS[x.k]) + " (anda contra uma bomba para a fazeres deslizar).",
  "The <b>last one standing</b> takes the round; if the last ones go together, nobody does. When time runs out, blocks fall from the rim inwards. The first to win enough rounds wins. Alone, you play a computer; add more in the lobby.":
    "Ganha a ronda <b>quem ficar de pé até ao fim</b>; se os últimos caírem ao mesmo tempo, ninguém a ganha. Quando o tempo acaba, caem blocos da borda para o centro. Ganha o jogo quem chegar primeiro ao número de rondas escolhido. Se jogares a sós, defrontas um computador; podes juntar mais na sala.",

  // settings and levels
  "Arena": "Arena",
  "The Orchard": "O Pomar",
  "The Wine Cellar": "A Adega",
  "The Town Square": "A Praça da Vila",
  "The Open Field": "O Campo Aberto",
  "Rounds to win": "Rondas para ganhar",
  "first to {n}": "ganha quem chegar a {n}",
  "Round length": "Duração da ronda",
  "{n} min": "{n} min",
  "{n} min rounds": "rondas de {n} min",
  "Medium": "Médio",

  // status and results
  "Round {n}: first to {rounds}": "Ronda {n}: ganha quem chegar a {rounds}",
  "The computer wins": "O computador ganhou",
  "{name}: {n} {n|round|rounds}": "{name}: {n} {n|ronda|rondas}",
  "{name}: {n} {n|round|rounds} (left)": "{name}: {n} {n|ronda|rondas} (saiu)",

  // on the board
  "Lay a bomb": "Pôr uma bomba",
  "Nobody takes it": "Ninguém ganha a ronda",
  "You take the round": "Ganhaste a ronda",
  "{name} takes the round": "{name} ganhou a ronda",
  "Time's up!": "Acabou o tempo!",
  "Walk": "Andar",
};
