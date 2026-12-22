// Setúbal in European Portuguese (see src/i18n.js; the words agreed on are in src/lang/pt-PT.md).
import { MODS } from "../rules.js";
import { row } from "../art.js";

export default {
  "Push your luck for seven different numbers, and don't draw one twice.": "Desafia a sorte até teres sete números diferentes, sem tirar nenhum repetido.",

  // rules
  "Each round everyone is dealt a card. Then, in turn, <b>hit</b> (take another card) or <b>stay</b> (bank this round's points and sit out the rest of it).": "Em cada ronda, todos recebem uma carta. Depois, à vez, cada um pode <b>pedir</b> (mais uma carta) ou <b>ficar</b> (guarda os pontos e já não joga mais nessa ronda).",
  [`Draw a number you already have and you <b>bust</b>: nothing this round. The deck has one 0, one 1, two 2s… up to twelve 12s ${row([0, 1, 2, 12])}, so high numbers come up often.`]:
    `Se te sair um número que já tens, <b>rebentas</b>: zero pontos nesta ronda. O baralho tem um 0, um 1, dois 2… até doze 12 ${row([0, 1, 2, 12])}, por isso os números altos saem muitas vezes.`,
  "Collect <b>7 different numbers</b> and the round ends at once, with <b>15 bonus points</b>.": "Se juntares <b>7 números diferentes</b>, a ronda acaba logo e ganhas <b>15 pontos de bónus</b>.",
  [`Your round's points are your numbers, doubled by a <b>×2</b>, plus any <b>+2 to +10</b> ${row(MODS)}. Modifiers never bust you.`]:
    `Os teus pontos da ronda são a soma dos números, a dobrar se tiveres um <b>×2</b>, mais as cartas de <b>+2 a +10</b> ${row(MODS)}. Estas cartas nunca te fazem rebentar.`,
  [`<b>Action cards</b> go to any player still in (you choose): <b>Freeze</b> makes them stay now, <b>Flip Three</b> makes them take three cards, and a <b>Second Chance</b> ${row(["freeze", "flip3", "second"])} is kept to cancel one duplicate (hold one at most; a spare goes to someone else).`]:
    `As <b>cartas de ação</b> vão para qualquer jogador ainda em jogo (escolhes tu): <b>Congelar</b> obriga-o a ficar já, <b>Virar Três</b> obriga-o a tirar três cartas, e uma <b>Segunda Oportunidade</b> ${row(["freeze", "flip3", "second"])} guarda-se para anular um número repetido (no máximo uma por jogador; se te sair outra, vai para outra pessoa).`,
  "The round ends when nobody is left in. First past the target (200 unless set otherwise) at the end of a round wins; a tie at the top plays on. 94 cards in all.": "A ronda acaba quando já não houver ninguém em jogo. Se no fim de uma ronda alguém tiver chegado à meta (200, se não a mudarem), ganha quem tiver mais pontos; se houver empate no topo, joga-se outra ronda. São 94 cartas ao todo.",

  // settings
  "Play to": "Meta",
  "{v} points": "{v} pontos",
  "to {v}": "até {v}",

  // cards
  "Freeze": "Congelar",
  "Flip Three": "Virar Três",
  "Second Chance": "Segunda Oportunidade",

  // status and result
  " and ": " e ",
  "Round {n}: {names} scored {best}.": "Ronda {n}, quem fez mais: {names}, com {best}.",
  "You drew a second {card}: bust!": "Saiu-te outro {card}: rebentaste!",
  "{name} drew a second {card}: bust!": "Saiu outro {card} a {name}: rebentou!",
  "Your Second Chance saved you from a second {card}.": "A tua Segunda Oportunidade salvou-te de outro {card}.",
  "{name}'s Second Chance saved them from a second {card}.": "A Segunda Oportunidade de {name} evitou outro {card}.",
  "You gave {card} to yourself.": "Ficaste com a carta {card}.",
  "{name} gave {card} to themself.": "{name} ficou com a carta {card}.",
  "You gave {card} to {to}.": "Deste a carta {card} a {to}.",
  "{name} gave {card} to you.": "{name} deu-te a carta {card}.",
  "{name} gave {card} to {to}.": "{name} deu a carta {card} a {to}.",
  "You drew {card}: pick who gets it": "Saiu-te {card}: escolhe quem a recebe",
  "{name} drew {card}: pick who gets it": "Saiu {card} a {name}: escolher quem a recebe",
  "{name} drew {card}: choosing who gets it…": "Saiu {card} a {name}: está a escolher quem a recebe…",
  "{name} is thinking…": "{name} está a pensar…",
  "Your turn: {n} {n|number|numbers}, {pts} {pts|point|points} so far. Hit or stay?": "É a tua vez: {n} {n|número|números}, {pts} {pts|ponto|pontos} até agora. Pedes ou ficas?",
  "{name}'s turn: {n} {n|number|numbers}, {pts} {pts|point|points} so far. Hit or stay?": "É a vez de {name}: {n} {n|número|números}, {pts} {pts|ponto|pontos} até agora. Pedir ou ficar?",
  "{name}: {n}": "{name}: {n}",
  "{name}: {n} (left)": "{name}: {n} (saiu)",

  // table
  "Stayed": "Ficou",
  "Frozen": "Congelou",
  "Bust": "Rebentou",
  "Seven!": "Sete!",
  "Left": "Saiu",
  "{n} {n|card|cards} in the deck": "{n} {n|carta|cartas} no baralho",
  "{n} {n|card|cards} in the discard pile": "{n} {n|carta|cartas} no descarte",
  "Round {n} scored": "Pontos da ronda {n}",
  "Round {n} · to {target}": "Ronda {n} · até {target}",
  "Give {card} to {name}": "Dar {card} a {name}",
  "Give {card} to:": "Dar {card} a:",
  "{name} gives {card}…": "{name} vai dar {card}…",
  "Hit": "Pedir",
  "Stay": "Ficar",
  "Take a card: {n}% chance of a number you have": "Pedir uma carta: {n}% de probabilidade de sair um número que já tens",
  "Bust risk {n}%": "Risco de rebentar: {n}%",

  // the computer's moves
  "hit": "pedir",
  "stay": "ficar",
  "{card} to {name}": "{card} a {name}",
};
