// Lissabonne in European Portuguese (see src/i18n.js; the words agreed on are in src/lang/pt-PT.md).
export default {
  "Lay tiles, build cities and roads, claim them.": "Coloca peças, constrói cidades e estradas, e ocupa-as.",

  // rules
  "Each turn, <b>place the tile you drew</b> next to the map so every edge matches: city to city, road to road, field to field. Tap a glowing square, tap again to turn the tile, then confirm.": "Em cada turno, <b>coloca a peça que tiraste</b> junto ao mapa, de modo que todos os lados condigam: cidade com cidade, estrada com estrada, campo com campo. Toca numa casa iluminada, toca outra vez para rodar a peça e depois confirma.",
  "Then you may put one of your 7 <b>followers</b> on a city, road, cloister or field of that tile, if nobody already holds that city, road or field.": "Depois podes pôr um dos teus 7 <b>seguidores</b> numa cidade, estrada, mosteiro ou campo dessa peça, se ainda ninguém ocupar essa cidade, estrada ou campo.",
  "A finished <b>road</b> scores 1 a tile, a finished <b>city</b> 2 a tile and 2 a shield, a <b>cloister</b> with all 8 squares around it filled 9. The most followers on it take the points (ties all score), and the followers come back.": "Uma <b>estrada</b> completa vale 1 ponto por peça, uma <b>cidade</b> completa 2 por peça e 2 por escudo, e um <b>mosteiro</b> com as 8 casas em volta preenchidas vale 9. Os pontos são de quem lá tiver mais seguidores (em caso de empate, todos pontuam), e os seguidores voltam para os donos.",
  "When the tiles run out, unfinished roads, cities (half) and cloisters score what they have, and each <b>field</b> pays its farmers 3 for every finished city it borders. Most points wins.": "Quando as peças acabam, as estradas, as cidades (a metade) e os mosteiros por completar valem o que tiverem, e cada <b>campo</b> dá aos seus camponeses 3 pontos por cada cidade completa com que faz fronteira. Ganha quem tiver mais pontos.",

  // settings
  "Farmers": "Camponeses",
  "no farmers": "sem camponeses",
  "Tiles": "Peças",
  "All 72": "Todas (72)",
  "Quick (40)": "Rápida (40)",
  "quick game ({v} tiles)": "partida rápida ({v} peças)",

  // status and result
  "{n} {n|tile|tiles} left": "{n|falta|faltam} {n} {n|peça|peças}",
  "{name} is placing a tile…": "{name} está a colocar uma peça…",
  "{name} is choosing where to put a follower…": "{name} está a escolher onde pôr um seguidor…",
  "Your turn: place the tile": "É a tua vez: coloca a peça",
  "Your turn: put a follower on the tile, or skip": "É a tua vez: põe um seguidor na peça, ou salta",
  "{name}'s turn: place the tile": "É a vez de {name}: colocar a peça",
  "{name}'s turn: put a follower on the tile, or skip": "É a vez de {name}: pôr um seguidor na peça, ou saltar",
  "{name}: {n} points": "{name}: {n} {n|ponto|pontos}",

  // log
  "A tile that fit nowhere was put aside": "Uma peça que não cabia em lado nenhum foi posta de parte",
  "{names} +{n} for a road": "{names} +{n} por uma estrada",
  "{names} +{n} for an unfinished road": "{names} +{n} por uma estrada por completar",
  "{names} +{n} for a city": "{names} +{n} por uma cidade",
  "{names} +{n} for an unfinished city": "{names} +{n} por uma cidade por completar",
  "{names} +{n} for a cloister": "{names} +{n} por um mosteiro",
  "{names} +{n} for an unfinished cloister": "{names} +{n} por um mosteiro por completar",
  "{names} +{n} for a field": "{names} +{n} por um campo",
  "{names} +{n} for an unfinished field": "{names} +{n} por um campo por completar",
  "{name} left": "{name} saiu",

  // the map and the tile in hand
  "The map": "O mapa",
  "The tile drawn": "A peça tirada",
  "{name}'s tile": "Peça de {name}",
  "Turn the tile": "Rodar a peça",
  "Try the tile here": "Experimentar a peça aqui",
  "Turn ⟳": "Rodar ⟳",
  "Place": "Colocar",
  "Tap a glowing square to try the tile there.": "Toca numa casa iluminada para experimentares lá a peça.",
  "Tap the tile on the map to turn it, then Place.": "Toca na peça no mapa para a rodares e depois em Colocar.",
  "Put a follower on the city": "Pôr um seguidor na cidade",
  "Put a follower on the road": "Pôr um seguidor na estrada",
  "Put a follower on the cloister": "Pôr um seguidor no mosteiro",
  "Put a follower on the field": "Pôr um seguidor no campo",
  "Tap a circle on your tile to put a follower there.": "Toca num círculo da tua peça para pores lá um seguidor.",
  "{name} is deciding on a follower.": "{name} está a decidir se põe um seguidor.",
  "No follower": "Sem seguidor",
  "The tiles have run out.": "Acabaram-se as peças.",

  // the computer's moves
  "no follower": "sem seguidor",
  "follower on the field": "seguidor no campo",
  "follower on the road": "seguidor na estrada",
  "follower on the city": "seguidor na cidade",
  "follower on the cloister": "seguidor no mosteiro",
  "tile {tile} at {x},{y}": "peça {tile} em {x},{y}",
  "tile {tile} at {x},{y}, turned {deg}°": "peça {tile} em {x},{y}, rodada {deg}°",
};
