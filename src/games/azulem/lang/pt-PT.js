// Azulém in European Portuguese (see src/i18n.js; the words agreed on are in src/lang/pt-PT.md).
export default {
  "Draft coloured tiles and lay a palace wall, row by row.": "Escolhe azulejos de várias cores e reveste a parede de um palácio, fila a fila.",

  // rules
  "On your turn, <b>take every tile of one colour</b> from one plate (the rest slide to the centre) or from the centre. The first to take from the centre also takes the <b>1</b> marker: it costs a floor space, but they start the next round.": "Na tua vez, <b>tira todos os azulejos de uma cor</b> de um prato (os outros passam para o centro) ou do centro. Quem for o primeiro a tirar do centro fica também com a peça <b>1</b>: ocupa um espaço do chão, mas começa a ronda seguinte.",
  "Put the tiles on one of your five <b>pattern lines</b> (holding 1 to 5): a line takes one colour, and not a colour already on that row of your wall. Tiles that don't fit fall to the <b>floor</b>, each space costing 1 to 3 points.": "Põe os azulejos numa das tuas cinco <b>linhas</b> (onde cabem de 1 a 5): cada linha leva uma só cor, que não pode estar já nessa fila da tua parede. Os que não couberem caem ao <b>chão</b>, onde cada espaço custa de 1 a 3 pontos.",
  "When the plates and centre are empty, each full line moves one tile across to its row of the <b>wall</b>; it scores 1, or the length of the row and column of tiles it joins. Then the floor costs, and new tiles come out.": "Quando os pratos e o centro ficam vazios, cada linha cheia passa um azulejo para a sua fila da <b>parede</b>; vale 1 ponto, ou o comprimento da fila e da coluna de azulejos a que se junta. Depois desconta-se o chão e saem azulejos novos.",
  "The game ends after a round in which someone completes a row. Bonuses: 2 per complete row, 7 per column, 10 per colour laid five times. Most points wins; ties go to the most complete rows.": "A partida acaba depois de uma ronda em que alguém complete uma fila. Bónus: 2 por fila completa, 7 por coluna e 10 por cada cor com os cinco azulejos na parede. Ganha quem tiver mais pontos; em caso de empate, quem tiver mais filas completas.",

  // tiles
  "{n} blue": "{n} {n|azul|azuis}",
  "{n} yellow": "{n} {n|amarelo|amarelos}",
  "{n} red": "{n} {n|vermelho|vermelhos}",
  "{n} black": "{n} {n|preto|pretos}",
  "{n} teal": "{n} turquesa",

  // status and result
  "{name} is choosing tiles… · round {n}": "{name} está a escolher azulejos… · ronda {n}",
  "Your turn: take tiles of one colour, then pick a line · round {n}": "É a tua vez: tira azulejos de uma cor e escolhe uma linha · ronda {n}",
  "{name}'s turn: take tiles of one colour, then pick a line · round {n}": "É a vez de {name}: tirar azulejos de uma cor e escolher uma linha · ronda {n}",
  "{name}: {n} {n|point|points} ({rows} {rows|row|rows}, {cols} {cols|column|columns}, {colours} {colours|colour|colours} complete)": "{name}: {n} {n|ponto|pontos} (completou {rows} {rows|fila|filas}, {cols} {cols|coluna|colunas} e {colours} {colours|cor|cores})",
  "{name}: {n} {n|point|points} ({rows} {rows|row|rows}, {cols} {cols|column|columns}, {colours} {colours|colour|colours} complete) (left)": "{name}: {n} {n|ponto|pontos} (completou {rows} {rows|fila|filas}, {cols} {cols|coluna|colunas} e {colours} {colours|cor|cores}) (saiu)",

  // table
  "centre": "centro",
  "floor": "chão",
  "{name} (left)": "{name} (saiu)",
  "Tap a tile on a plate or in the centre to take every tile of its colour there.": "Toca num azulejo de um prato ou do centro para tirares de lá todos os dessa cor.",
  "{tiles} picked up: tap a line to put {n|it|them} on, or the floor.": "Tens {tiles} na mão: toca numa linha para {n|o|os} pores lá, ou no chão.",
  "{name} took {tiles} from the centre to the floor.": "{name} tirou {tiles} do centro para o chão.",
  "{name} took {tiles} from the centre to line {line}.": "{name} tirou {tiles} do centro para a linha {line}.",
  "{name} took {tiles} from plate {plate} to the floor.": "{name} tirou {tiles} do prato {plate} para o chão.",
  "{name} took {tiles} from plate {plate} to line {line}.": "{name} tirou {tiles} do prato {plate} para a linha {line}.",
  "Round {n}: {gains}": "Ronda {n}: {gains}",
  "{name} {v}, bonus +{b}": "{name} {v}, bónus +{b}",

  // the computer's moves
  "{tiles} → floor": "{tiles} → chão",
  "{tiles} → line {k}": "{tiles} → linha {k}",
};
