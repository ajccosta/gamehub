// Cantanhede in European Portuguese (see src/i18n.js; the words agreed on are in src/lang/pt-PT.md).
import { RULE_PICS } from "../art.js";

export default {
  "Roll four dice and climb: push on, or stop before you bust.": "Lança quatro dados e sobe: arrisca mais um pouco, ou para antes de rebentares.",

  // rules
  [`Climb the eleven columns, 2 to 12, each as tall as its sum is unlikely. On your turn, <b>roll four dice</b> ${RULE_PICS.dice} and split them into two pairs: each pair's sum moves a <b>runner</b> ${RULE_PICS.runner} one step up that column (3 and 5 make 8, 2 and 6 make 8 again: two steps).`]:
    `Sobe as onze colunas, de 2 a 12: quanto mais provável é a soma, mais alta é a coluna. Na tua vez, <b>lança quatro dados</b> ${RULE_PICS.dice} e divide-os em dois pares: a soma de cada par faz um <b>alpinista</b> ${RULE_PICS.runner} subir um degrau nessa coluna (3 e 5 são 8, 2 e 6 são outra vez 8: dois degraus).`,
  "You have <b>three runners</b> a turn. Once they're all out, only their columns can move. Roll again as often as you dare, or <b>stop</b> to keep the climb: your markers move up to the runners.": "Tens <b>três alpinistas</b> por turno. Quando já estiverem todos a subir, só podes avançar nas colunas deles. Volta a lançar enquanto te atreveres, ou <b>para</b> e guarda a subida: os teus marcadores sobem até aos alpinistas.",
  "A roll you can't use at all is a <b>bust</b>: the runners go home and the turn's climb is lost.": "Se não puderes usar nada do que saiu, <b>rebentas</b>: os alpinistas voltam para casa e perdes o que subiste nesse turno.",
  [`Stop at the top of a column to <b>claim</b> it ${RULE_PICS.flag}: nobody climbs it again. <b>Claim three columns</b> to win (two or four, by the setting). If every column is claimed before that, the most columns wins.`]:
    `Para no topo de uma coluna para a <b>conquistares</b> ${RULE_PICS.flag}: mais ninguém sobe por ela. <b>Conquista três colunas</b> para ganhar (ou duas, ou quatro, conforme as definições). Se todas as colunas forem conquistadas antes disso, ganha quem tiver mais.`,

  // settings
  "Columns to win": "Colunas para ganhar",
  "Two (quick)": "Duas (rápida)",
  "Three": "Três",
  "Four (long)": "Quatro (longa)",
  "{v} columns to win": "{v} colunas para ganhar",

  // status and result
  " and ": " e ",
  "You bust on {dice}.": "Rebentaste com {dice}.",
  "{name} bust on {dice}.": "{name} rebentou com {dice}.",
  "You claimed {cols}!": "Conquistaste {n|a coluna|as colunas} {cols}!",
  "{name} claimed {cols}!": "{name} conquistou {n|a coluna|as colunas} {cols}!",
  "You stopped.": "Paraste.",
  "{name} stopped.": "{name} parou.",
  "Your turn: rolled {dice}, pick the pairs": "É a tua vez: saiu {dice}, escolhe os pares",
  "{name}'s turn: rolled {dice}, pick the pairs": "É a vez de {name}: saiu {dice}, escolher os pares",
  "Your turn: roll on or stop": "É a tua vez: volta a lançar ou para",
  "{name}'s turn: roll on or stop": "É a vez de {name}: voltar a lançar ou parar",
  "{name}: claimed {cols}": "{name}: conquistou {n|a coluna|as colunas} {cols}",
  "{name}: claimed {cols} (left)": "{name}: conquistou {n|a coluna|as colunas} {cols} (saiu)",
  "{name}: no columns": "{name}: nenhuma coluna",
  "{name}: no columns (left)": "{name}: nenhuma coluna (saiu)",

  // table
  "and": "e",
  "Move up {a}": "Subir na {a}",
  "Move up {a} and {b}": "Subir na {a} e na {b}",
  "Stop": "Parar",
  "Bust! No pair fits: the runners go home.": "Rebentou! Nenhum par serve: os alpinistas voltam para casa.",
  "Pick how to pair the dice": "Escolhe como juntar os dados",
  "{n} of 3 runners out. Roll on, or stop to keep the climb": "{n} de 3 alpinistas a subir. Volta a lançar, ou para e guarda a subida",
  "Roll four dice": "Lança quatro dados",
  "Dice: {dice}": "Dados: {dice}",
  "Dice not rolled": "Dados por lançar",

  // the computer's moves
  "roll on": "voltar a lançar",
  "stop": "parar",
  "{a} and {b}": "{a} e {b}",
  "pick": "escolher",
};
