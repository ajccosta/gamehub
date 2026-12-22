// Cinfães in European Portuguese (see src/i18n.js; the words agreed on are in src/lang/pt-PT.md).
import { boxById } from "../rules.js";
import { die, boxPic } from "../art.js";

// The rules have pictures in them, drawn here as in index.js.
const inline = svg => `<span class="cf-inline">${svg}</span>`;
const box = id => inline(boxPic(boxById(id)));
const dice = inline([5, 5, 2, 5, 3].map(v => die(v)).join(""));

export default {
  "Five dice, three rolls, thirteen boxes: fill them well.": "Cinco dados, três lançamentos, treze casas: preenche-as bem.",

  // rules
  [`On your turn, <b>roll five dice</b> ${dice} up to <b>three times</b>. Between rolls, tap the dice you want to keep. Then write the result in one of your open boxes, even if it scores zero there. Each box is used once.`]:
    `Na tua vez, <b>lanças cinco dados</b> ${dice} até <b>três vezes</b>. Entre lançamentos, toca nos dados que queres guardar. Depois escreve o resultado numa das tuas casas livres, mesmo que lá valha zero. Cada casa só se usa uma vez.`,
  [`<b>Ones to sixes</b> ${box("n1")}${box("n6")} score the sum of that face. Get 63 or more there (three of each) for <b>35 more</b>.`]:
    `As casas <b>de uns a seis</b> ${box("n1")}${box("n6")} valem a soma dos dados com essa face. Com 63 ou mais no conjunto delas (três de cada), ganhas <b>mais 35</b>.`,
  [`<b>Three</b> ${box("three")} and <b>four of a kind</b> ${box("four")} and <b>chance</b> ${box("chance")} score the sum of all five dice. A <b>full house</b> ${box("full")} (three and two) is 25, a <b>small straight</b> ${box("small")} (four in a row) 30, a <b>large straight</b> ${box("large")} (five in a row) 40, and <b>five of a kind</b> ${box("five")} 50.`]:
    `<b>3 iguais</b> ${box("three")}, <b>4 iguais</b> ${box("four")} e <b>sorte</b> ${box("chance")} valem a soma dos cinco dados. Um <b>full</b> ${box("full")} (três e dois) vale 25, uma <b>sequência curta</b> ${box("small")} (quatro seguidos) 30, uma <b>sequência longa</b> ${box("large")} (cinco seguidos) 40 e <b>5 iguais</b> ${box("five")} 50.`,
  "Once your five of a kind box is filled, another five of a kind is a <b>joker</b>: <b>100 more</b> if that box holds its 50. Write it in that face's own box if it's open; if not, in any lower box, where it counts as a full house or a straight too; if those are full, it's a zero in another box. (A setting turns this off.)":
    "Com a casa dos 5 iguais já preenchida, outros cinco iguais são um <b>jóquer</b>: <b>mais 100</b> se essa casa tiver os seus 50. Escreve-o na casa dessa face, se estiver livre; se não, em qualquer casa de baixo, onde também conta como full ou sequência; se essas estiverem cheias, é um zero noutra casa. (Há uma opção para desligar isto.)",
  "When every box is full, the highest total wins. The quick game leaves out ones to sixes: seven turns each.": "Com todas as casas cheias, ganha o total mais alto. O jogo rápido deixa de fora as casas de uns a seis: sete vezes para cada um.",

  // the boxes
  "Ones": "Uns",
  "Twos": "Dois",
  "Threes": "Três",
  "Fours": "Quatros",
  "Fives": "Cincos",
  "Sixes": "Seis",
  "3 of a kind": "3 iguais",
  "4 of a kind": "4 iguais",
  "Full house": "Full",
  "Small straight": "Sequência curta",
  "Large straight": "Sequência longa",
  "5 of a kind": "5 iguais",
  "Chance": "Sorte",

  // settings and levels
  "Later fives of a kind": "Mais 5 iguais",
  "+100 and a joker": "+100 e um jóquer",
  "Nothing extra": "Nada a mais",
  "no jokers": "sem jóqueres",
  "Score sheet": "Folha de pontos",
  "All thirteen boxes": "As treze casas",
  "Combinations only (quick)": "Só combinações (rápido)",
  "combinations only": "só combinações",
  "Medium": "Médio",

  // status and result
  "You scored {n} in {box}. ": "Marcaste {n} em «{box}». ",
  "{name} scored {n} in {box}. ": "{name} marcou {n} em «{box}». ",
  "Your turn: keep dice and roll again, or pick a box": "É a tua vez: guarda dados e volta a lançar, ou escolhe uma casa",
  "{name}'s turn: keep dice and roll again, or pick a box": "É a vez de {name}: guardar dados e voltar a lançar, ou escolher uma casa",
  "Your turn: pick a box": "É a tua vez: escolhe uma casa",
  "{name}'s turn: pick a box": "É a vez de {name}: escolher uma casa",
  "{name}: {n}": "{name}: {n}",
  " (left)": " (saiu)",

  // the dice
  "Die {n}: {v}": "Dado {n}: {v}",
  "Die {n}: {v}, kept": "Dado {n}: {v}, guardado",
  "Die {n}, not rolled": "Dado {n}, por lançar",
  "Roll again · {n} left": "Voltar a lançar · {n|resta|restam} {n}",
  "No rolls left": "Sem lançamentos",
  "Roll all five dice": "Lança os cinco dados",
  "Unlock a die to roll, or pick a box": "Solta um dado para lançar, ou escolhe uma casa",
  "Tap dice to keep them, or pick a box": "Toca nos dados para os guardar, ou escolhe uma casa",
  "Pick a box": "Escolhe uma casa",

  // the sheet
  "{box}, {name}: {n}": "{box}, {name}: {n}",
  "{box}, {name}: score {n}": "{box}, {name}: marcar {n}",
  "{box}, {name}: open": "{box}, {name}: livre",
  "Bonus at {n}": "Bónus aos {n}",
  "Jokers": "Jóqueres",
};
