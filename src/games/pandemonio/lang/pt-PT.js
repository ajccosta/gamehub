// Pandemónio in European Portuguese (see src/i18n.js; the words agreed on are in src/lang/pt-PT.md).
// Colours stand for the diseases, so they are feminine ("a azul", "a amarela"). Some cities take an
// article and some don't ("no Porto", "em Lisboa"): sentences keep the city's name apart.
export default {
  // Home screen, rules and settings
  "Four diseases loose in Iberia: work together to cure them all.": "Quatro doenças à solta na Península Ibérica: colaborem para as curar a todas.",
  "Everyone plays <b>together</b>: find the cure for all four diseases to win. You all lose at <b>8 outbreaks</b>, when a disease runs out of cubes, or when the player cards run out.":
    "Jogam todos <b>em conjunto</b>: para ganhar, descubram a cura das quatro doenças. Perdem todos ao fim de <b>8 surtos</b>, quando se acabam os cubos de uma doença ou quando se acabam as cartas de jogador.",
  "On your turn take <b>4 actions</b>: <b>drive</b> along a road; <b>fly</b> to a city by spending its card, or anywhere by spending the card of the city you're in; <b>shuttle</b> between stations; <b>treat</b> (take a cube off your city); <b>build</b> a station by spending your city's card; <b>give or take</b> the card of the city you're both in; at a station, <b>cure</b> a disease with 4 cards of its colour.":
    "Na tua vez, faz <b>4 ações</b>: <b>ir de carro</b> por uma estrada; <b>voar</b> para uma cidade gastando a carta dela, ou para qualquer uma gastando a carta da cidade onde estás; <b>viajar entre estações</b>; <b>tratar</b> (tirar um cubo da tua cidade); <b>construir</b> uma estação gastando a carta da tua cidade; <b>dar ou receber</b> a carta da cidade onde estão os dois; numa estação, <b>curar</b> uma doença com 4 cartas da cor dela.",
  "Then draw 2 cards (keep at most 7) and the infection spreads: cities from the infection deck get a cube each. A city with 3 cubes of a colour that gets another <b>breaks out</b> into every neighbour. An <b>epidemic</b> card raises the rate, puts 3 cubes on a fresh city and sends the infected cities back to the top of the deck.":
    "Depois tiras 2 cartas (ficas com 7, no máximo) e a infeção alastra: cada cidade que sai do baralho de infeção recebe um cubo. Quando uma cidade com 3 cubos de uma cor recebe mais um, há um <b>surto</b>, que passa para todas as vizinhas. Uma carta de <b>epidemia</b> aumenta o ritmo de infeção, põe 3 cubos numa nova cidade e devolve as cidades infetadas ao topo do baralho.",
  "Each of you is a specialist: <b>Field Medic</b> (treating removes every cube of that colour. Cured diseases vanish wherever the medic goes); <b>Virologist</b> (discovers a cure with 3 cards instead of 4); <b>Archivist</b> (can give any city card to a player in the same city, who can also take any card from the archivist); <b>Engineer</b> (builds a station without a card. Once a turn, from a station, flies anywhere for any city card); <b>Warden</b> (no cubes land in the warden's city or the cities next to it); <b>Coordinator</b> (as an action, moves any pawn to a city where another pawn is).":
    "Cada jogador tem uma especialidade: <b>Socorrista</b> (ao tratar, retira todos os cubos dessa cor; as doenças curadas desaparecem por onde passa); <b>Virologista</b> (descobre uma cura com 3 cartas em vez de 4); <b>Arquivista</b> (pode dar qualquer carta de cidade a quem estiver na mesma cidade, que também lhe pode tirar qualquer carta); <b>Projetista</b> (constrói estações sem gastar carta; uma vez por turno, a partir de uma estação, voa para qualquer cidade gastando uma carta qualquer); <b>Vigilante</b> (não entram cubos na cidade onde está nem nas vizinhas); <b>Chefe de operações</b> (como ação, leva qualquer peão para uma cidade onde esteja outro peão).",
  "Difficulty": "Dificuldade",
  "Introductory": "Iniciação",
  "Standard": "Normal",
  "Heroic": "Heroica",
  "Introductory (4 epidemics)": "Iniciação (4 epidemias)",
  "Standard (5 epidemics)": "Normal (5 epidemias)",
  "Heroic (6 epidemics)": "Heroica (6 epidemias)",

  // The specialists
  "Field Medic": "Socorrista",
  "Treating removes every cube of that colour. Cured diseases vanish wherever the medic goes.":
    "Ao tratar, retira todos os cubos dessa cor. As doenças curadas desaparecem por onde passa.",
  "Virologist": "Virologista",
  "Discovers a cure with {n} cards instead of {usual}.": "Descobre uma cura com {n} cartas em vez de {usual}.",
  "Archivist": "Arquivista",
  "Can give any city card to a player in the same city, who can also take any card from the archivist.":
    "Pode dar qualquer carta de cidade a quem estiver na mesma cidade, que também lhe pode tirar qualquer carta.",
  "Engineer": "Projetista",
  "Builds a station without a card. Once a turn, from a station, flies anywhere for any city card.":
    "Constrói estações sem gastar carta. Uma vez por turno, a partir de uma estação, voa para qualquer cidade gastando uma carta qualquer.",
  "Warden": "Vigilante",
  "No cubes land in the warden's city or the cities next to it.": "Não entram cubos na cidade onde está nem nas vizinhas.",
  "Coordinator": "Chefe de operações",
  "As an action, moves any pawn to a city where another pawn is.": "Como ação, leva qualquer peão para uma cidade onde esteja outro peão.",

  // Diseases and cities
  "Blue": "Azul",
  "Yellow": "Amarela",
  "Red": "Vermelha",
  "Purple": "Roxa",
  "blue": "azul",
  "yellow": "amarela",
  "red": "vermelha",
  "purple": "roxa",
  "A Coruña": "Corunha",
  "Sevilla": "Sevilha",
  "Cádiz": "Cádis",
  "Córdoba": "Córdova",
  "Almería": "Almeria",
  "Murcia": "Múrcia",
  "León": "Leão",
  "Bilbao": "Bilbau",
  "Zaragoza": "Saragoça",
  "Valencia": "Valência",

  // Status and result
  "{role} · {n} {n|card|cards}": "{role} · {n} {n|carta|cartas}",
  "All four cures found!": "As quatro curas foram descobertas!",
  "All four cures found.": "As quatro curas foram descobertas.",
  "All four cures found: everyone wins!": "As quatro curas foram descobertas: ganharam todos!",
  "All four cures found, with {n} {n|outbreak|outbreaks}.": "As quatro curas foram descobertas, com {n} {n|surto|surtos}.",
  "Everyone loses": "Perderam todos",
  "{name}: too many cards, discard one": "{name}: tens cartas a mais, descarta uma",
  "Waiting for {name} to discard…": "À espera de que {name} descarte…",
  "{name} in {city}: {n} {n|action|actions} left": "{name} ({city}): {n|falta|faltam} {n} {n|ação|ações}",
  "{name}'s turn ({n} left)…": "É a vez de {name} ({n|falta|faltam} {n})…",
  "{name}: {role}": "{name}: {role}",
  "{name}: {role} (left)": "{name}: {role} (saiu)",

  // The log, and how it ends
  "Outbreak in {city}!": "Surto: {city}!",
  "Epidemic in {city}!": "Epidemia: {city}!",
  "{name} discarded {city}.": "{name} descartou {city}.",
  "{name} built a station in {city}.": "{name} construiu uma estação ({city}).",
  "{name} gave {city} to {other}.": "{name} deu a carta {city} a {other}.",
  "{name} took {city} from {other}.": "{name} recebeu a carta {city} de {other}.",
  "{name} found the cure for {colour}!": "{name} descobriu a cura da doença {colour}!",
  "{n} outbreaks: the region is lost.": "{n} surtos: a região está perdida.",
  "The {colour} cubes ran out.": "Acabaram-se os cubos da doença {colour}.",
  "The player deck ran out.": "Acabou-se o baralho de jogador.",
  "{name} called it off.": "{name} deu a partida por terminada.",
  "Everyone left.": "Saíram todos.",

  // The tracks
  "Outbreaks ({n} lose)": "Surtos (com {n}, perdem)",
  "Infection rate: cities infected each turn": "Ritmo de infeção: cidades infetadas em cada turno",
  "Player cards left": "Cartas de jogador que restam",
  "{disease}: no cure yet": "{disease}: ainda sem cura",
  "{disease}: cured": "{disease}: curada",
  "{disease}: eradicated": "{disease}: erradicada",
  "{disease} cubes left": "{disease}: cubos que restam",

  // The panel
  "<b>{name}</b>, {role}: {n} {n|action|actions} left": "<b>{name}</b>, {role}: {n|falta|faltam} {n} {n|ação|ações}",
  "{name} holds too many cards: tap one to discard": "{name} tem cartas a mais: toca numa para a descartar",
  "{name} holds too many cards: waiting for a discard…": "{name} tem cartas a mais: à espera de que descarte uma…",
  "Tap a city to see its cubes.": "Toca numa cidade para veres os cubos.",
  "Tap a ringed city to move there.": "Toca numa cidade assinalada para ires até lá.",
  "You can't get there from {city} this action.": "Daqui ({city}) não chegas lá com esta ação.",
  "no cards": "sem cartas",
  "no cubes": "sem cubos",
  "Drive": "Ir de carro",
  "Shuttle (station to station)": "Viajar entre estações",
  "Fly, spending {city}": "Voar, gastando {city}",
  "Charter, spending {city}": "Voo fretado, gastando {city}",
  "Engineer's flight (spends a spare card)": "Voo de projetista (gasta uma carta dispensável)",
  "Send {name} here": "Enviar {name} para lá",
  "Bring {name} here": "Trazer {name} para aqui",
  "Build a station": "Construir uma estação",
  "Treat {colour}": "Tratar a {colour}",
  "Cure {colour}": "Curar a {colour}",
  "Give {city} to {name}": "Dar {city} a {name}",
  "Take {city} from {name}": "Receber {city} de {name}",
  "End turn (skip {n} actions)": "Terminar a vez (saltar {n} ações)",

  // The computer's moves, in the review
  "Drive to {city}": "Ir de carro: {city}",
  "Shuttle to {city}": "Entre estações: {city}",
  "Fly to {city}": "Voar: {city}",
  "Station in {city}": "Estação: {city}",
  "Give {city}": "Dar {city}",
  "Take {city}": "Receber {city}",
  "Send {name} to {city}": "Enviar {name}: {city}",
  "Discard {city}": "Descartar {city}",
};
