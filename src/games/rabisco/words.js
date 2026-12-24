// Rabisco's words, and how guesses are matched against them. A language is one entry in LANGS: its
// name in the lobby (a msg), its id in src/i18n.js, the articles a guess may start with ("a cat" is
// "cat") and its words: `easy`, common things that can be drawn, `hard`, and `words`, all of them. The
// setting is the entry's place in the table, so add new ones at the end.
import { scope } from "../../i18n.js";

const { msg } = scope("rabisco");
const list = text => text.trim().split(/\s*[,\n]\s*/).filter(Boolean);

const ENGLISH = list(`
cat, dog, horse, cow, pig, sheep, goat, chicken, duck, goose
rabbit, mouse, squirrel, hedgehog, fox, wolf, bear, panda, lion, tiger
elephant, giraffe, zebra, hippo, rhino, monkey, gorilla, kangaroo, koala, camel
crocodile, snake, turtle, frog, lizard, dinosaur, dragon, unicorn, shark, whale
dolphin, octopus, jellyfish, crab, lobster, starfish, seahorse, penguin, owl, parrot
eagle, flamingo, peacock, swan, bat, bee, butterfly, ladybird, spider, ant
snail, worm, caterpillar, mosquito, scorpion, seal, deer, beaver, donkey, bull
apple, banana, orange, lemon, strawberry, cherry, grapes, pineapple, watermelon, pear
peach, coconut, avocado, tomato, carrot, potato, onion, garlic, pepper, corn
mushroom, pumpkin, broccoli, aubergine, cucumber, peas, bread, cheese, egg, bacon
pizza, hamburger, hot dog, sandwich, spaghetti, soup, salad, sushi, popcorn, chips
cake, biscuit, doughnut, pancake, ice cream, chocolate, lollipop, honey, jam, birthday cake
milk, coffee, teapot, juice, water bottle, straw, cup, plate, bowl, fork
knife, spoon, frying pan, saucepan, fridge, oven, toaster, kettle, microwave, dishwasher
house, castle, tent, igloo, lighthouse, windmill, church, tower, bridge, pyramid
school, hospital, farm, barn, factory, skyscraper, tree house, fence, gate, door
window, roof, chimney, stairs, ladder, lift, balcony, swimming pool, garden, fountain
bed, pillow, chair, table, sofa, lamp, candle, mirror, wardrobe, shelf
carpet, curtain, bathtub, shower, toilet, toilet paper, toothbrush, toothpaste, soap, towel
comb, scissors, hairdryer, bucket, broom, sponge, vacuum cleaner, washing machine, iron, bin
hammer, saw, screwdriver, nail, axe, shovel, rake, wheelbarrow, paintbrush, rope
key, padlock, light bulb, torch, battery, plug, magnet, compass, telescope, microscope
clock, watch, alarm clock, hourglass, calendar, book, newspaper, letter, envelope, stamp
pencil, pen, ruler, rubber, notebook, backpack, blackboard, globe, map, calculator
computer, keyboard, laptop, telephone, camera, television, radio, headphones, microphone, robot
car, bus, taxi, lorry, tractor, train, tram, bicycle, motorbike, scooter
ambulance, fire engine, police car, aeroplane, helicopter, hot air balloon, rocket, parachute, boat, ship
submarine, sailing boat, canoe, anchor, wheel, traffic light, road, tunnel, petrol station, airport
sun, moon, star, planet, cloud, rain, snow, lightning, rainbow, tornado
mountain, volcano, island, beach, desert, river, waterfall, forest, cave, wave
tree, palm tree, flower, rose, sunflower, tulip, cactus, leaf, grass, mud
eye, nose, mouth, ear, hand, foot, finger, tooth, tongue, beard
moustache, hair, heart, brain, bone, skeleton, skull, muscle, arm, leg
hat, cap, crown, helmet, glasses, sunglasses, scarf, gloves, tie, shirt
trousers, shorts, skirt, dress, coat, sock, shoe, boot, slipper, umbrella
ring, necklace, earring, handbag, suitcase, wallet, coin, treasure, diamond, button
football, basketball, tennis racket, golf, bowling, boxing, skateboard, surfboard, skis, ice skates
goal, medal, trophy, whistle, dice, playing cards, chess, puzzle, kite, yo-yo
swing, slide, seesaw, sandcastle, trampoline, roller coaster, circus, balloon, teddy bear, doll
guitar, piano, violin, drum, trumpet, flute, harp, accordion, bell, saxophone
king, queen, prince, princess, knight, pirate, witch, wizard, ghost, vampire
mermaid, angel, monster, alien, astronaut, clown, snowman, scarecrow, superhero, ninja
doctor, dentist, firefighter, police officer, teacher, cook, farmer, painter, baby, family
sword, shield, cannon, bow and arrow, magic wand, treasure map, flag, present, christmas tree, campfire
nest, feather, spider web, beehive, footprint, shadow, sleep, dance, swim, fishing
`);

const PORTUGUESE = list(`
gato, cão, cavalo, vaca, porco, ovelha, cabra, galinha, galo, pato
coelho, rato, esquilo, ouriço, raposa, lobo, urso, panda, leão, tigre
elefante, girafa, zebra, hipopótamo, rinoceronte, macaco, gorila, canguru, coala, camelo
crocodilo, cobra, tartaruga, sapo, lagarto, dinossauro, dragão, unicórnio, tubarão, baleia
golfinho, polvo, alforreca, caranguejo, lagosta, estrela-do-mar, cavalo-marinho, pinguim, coruja, papagaio
águia, flamingo, pavão, cisne, morcego, abelha, borboleta, joaninha, aranha, formiga
caracol, minhoca, lagarta, mosquito, escorpião, foca, veado, castor, burro, touro
sardinha, bacalhau, andorinha, cegonha, gaivota, pombo, peru, peixe, mosca, grilo
maçã, banana, laranja, limão, morango, cereja, uvas, ananás, melancia, pera
pêssego, coco, abacate, tomate, cenoura, batata, cebola, alho, pimento, milho
cogumelo, abóbora, brócolos, beringela, pepino, ervilhas, pão, queijo, ovo, castanha
piza, hambúrguer, cachorro-quente, sandes, esparguete, sopa, salada, pipocas, batatas fritas, arroz
bolo, bolacha, dónute, panqueca, gelado, chocolate, chupa-chupa, mel, pastel de nata, bolo de anos
leite, café, bule, sumo, garrafa, palhinha, chávena, prato, tigela, garfo
faca, colher, frigideira, panela, frigorífico, forno, torradeira, chaleira, micro-ondas, azeite
casa, castelo, tenda, iglu, farol, moinho, igreja, torre, ponte, pirâmide
escola, hospital, quinta, celeiro, fábrica, arranha-céus, casa na árvore, cerca, portão, porta
janela, telhado, chaminé, escadas, escadote, elevador, varanda, piscina, jardim, fonte
cama, almofada, cadeira, mesa, sofá, candeeiro, vela, espelho, armário, prateleira
tapete, cortina, banheira, chuveiro, sanita, papel higiénico, escova de dentes, pasta de dentes, sabonete, toalha
pente, tesoura, secador, balde, vassoura, esponja, aspirador, máquina de lavar, ferro de engomar, caixote do lixo
martelo, serrote, chave de fendas, prego, machado, pá, ancinho, carrinho de mão, pincel, corda
chave, cadeado, lâmpada, lanterna, pilha, tomada, íman, bússola, telescópio, microscópio
relógio, despertador, ampulheta, calendário, livro, jornal, carta, envelope, selo, azulejo
lápis, caneta, régua, borracha, caderno, mochila, quadro, globo, mapa, calculadora
computador, teclado, rato de computador, telemóvel, máquina fotográfica, televisão, rádio, auscultadores, microfone, robô
carro, autocarro, táxi, camião, trator, comboio, elétrico, bicicleta, mota, trotinete
ambulância, carro dos bombeiros, carro da polícia, avião, helicóptero, balão de ar quente, foguetão, paraquedas, barco, navio
submarino, barco à vela, canoa, âncora, roda, semáforo, estrada, túnel, bomba de gasolina, aeroporto
sol, lua, estrela, planeta, nuvem, chuva, neve, relâmpago, arco-íris, tornado
montanha, vulcão, ilha, praia, deserto, rio, cascata, floresta, gruta, onda
árvore, palmeira, flor, rosa, girassol, tulipa, cato, folha, relva, cravo
olho, nariz, boca, orelha, mão, pé, dedo, dente, língua, barba
bigode, cabelo, coração, cérebro, osso, esqueleto, caveira, músculo, braço, perna
chapéu, boné, coroa, capacete, óculos, óculos de sol, cachecol, luvas, gravata, camisa
calças, calções, saia, vestido, casaco, meia, sapato, bota, chinelo, guarda-chuva
anel, colar, brinco, mala de mão, mala de viagem, carteira, moeda, tesouro, diamante, botão
futebol, basquetebol, raquete, golfe, bowling, boxe, skate, prancha de surf, esquis, patins
baliza, medalha, taça, apito, dado, cartas, xadrez, puzzle, papagaio de papel, pião
baloiço, escorrega, castelo de areia, trampolim, montanha-russa, circo, balão, urso de peluche, boneca, carrossel
guitarra, piano, violino, tambor, trompete, flauta, harpa, acordeão, sino, saxofone
rei, rainha, príncipe, princesa, cavaleiro, pirata, bruxa, feiticeiro, fantasma, vampiro
sereia, anjo, monstro, extraterrestre, astronauta, palhaço, boneco de neve, espantalho, super-herói, ninja
médico, dentista, bombeiro, polícia, professor, cozinheiro, agricultor, pintor, bebé, família
espada, escudo, canhão, arco e flecha, varinha mágica, mapa do tesouro, bandeira, presente, árvore de Natal, fogueira
ninho, pena, teia de aranha, colmeia, pegada, sombra, dormir, dançar, nadar, pescar
`);

// Harder ones: ideas, situations, trades and actions, to be hinted at more than drawn.
const ENGLISH_HARD = list(`
gravity, echo, silence, jealousy, boredom, courage, patience, luck, freedom, friendship
nightmare, daydream, memory, secret, surprise, revenge, danger, victory, defeat, peace
time travel, black hole, solar eclipse, shooting star, northern lights, earthquake, avalanche, quicksand, drought, flood
hibernation, evolution, extinction, camouflage, migration, photosynthesis, recycling, pollution, global warming, food chain
traffic jam, roundabout, speed limit, parking ticket, flat tyre, hitchhiker, shortcut, dead end, lost luggage, jet lag
sleepwalking, snoring, sneezing, yawning, hiccups, sunburn, toothache, headache, insomnia, dizziness
blind date, honeymoon, wedding, divorce, twins, family tree, babysitter, midlife crisis, retirement, inheritance
job interview, pay rise, deadline, night shift, coffee break, strike, bankruptcy, tax, discount, auction
password, computer virus, spam, search engine, selfie, video call, low battery, software update, hacker, screenshot
detective, spy, bodyguard, lawyer, judge, archaeologist, surgeon, plumber, electrician, beekeeper
ventriloquist, tightrope walker, stuntman, magician, fortune teller, conductor, sculptor, lifeguard, referee, hairdresser
pickpocket, kidnapping, bank robbery, prison break, fingerprint, alibi, witness, handcuffs, getaway car, lie detector
juggling, whispering, eavesdropping, procrastination, hide and seek, tug of war, arm wrestling, leapfrog, pillow fight, treasure hunt
penalty shoot-out, photo finish, own goal, relay race, pole vault, synchronised swimming, fencing, marathon, weightlifting, hurdles
expiry date, leftovers, food poisoning, recipe, picnic, buffet, vegetarian, hangover, brain freeze, midnight snack
haunted house, shipwreck, desert island, message in a bottle, ghost town, oasis, mirage, labyrinth, drawbridge, trapdoor
escalator, revolving door, fire escape, spiral staircase, scaffolding, crane, demolition, greenhouse, water wheel, dam
stethoscope, thermometer, wheelchair, crutches, plaster cast, vaccine, x-ray, blood donor, first aid, hearing aid
optical illusion, shadow puppet, self-portrait, stained glass, mosaic, origami, tattoo, graffiti, comic strip, stage fright
election, passport, border, rush hour, lost property, power cut, last minute, second hand, leap year, time zone
`);
const PORTUGUESE_HARD = list(`
gravidade, eco, silêncio, ciúme, tédio, coragem, paciência, sorte, liberdade, amizade
pesadelo, sonhar acordado, memória, segredo, surpresa, vingança, perigo, vitória, derrota, paz
viagem no tempo, buraco negro, eclipse solar, estrela cadente, aurora boreal, terramoto, avalanche, areia movediça, seca, inundação
hibernação, evolução, extinção, camuflagem, migração, fotossíntese, reciclagem, poluição, aquecimento global, cadeia alimentar
engarrafamento, rotunda, limite de velocidade, multa, pneu furado, boleia, atalho, beco sem saída, mala perdida, portagem
sonâmbulo, ressonar, espirro, bocejo, soluços, escaldão, dor de dentes, dor de cabeça, insónia, tonturas
encontro às cegas, lua de mel, casamento, divórcio, gémeos, árvore genealógica, padrinho, crise de meia-idade, reforma, herança
entrevista de emprego, aumento, prazo, turno da noite, pausa para café, greve, falência, imposto, desconto, leilão
palavra-passe, vírus informático, publicidade, motor de busca, selfie, videochamada, bateria fraca, atualização, pirata informático, captura de ecrã
detetive, espião, guarda-costas, advogado, juiz, arqueólogo, cirurgião, canalizador, eletricista, apicultor
ventríloquo, equilibrista, duplo de cinema, ilusionista, vidente, maestro, escultor, nadador-salvador, árbitro, cabeleireiro
carteirista, rapto, assalto ao banco, fuga da prisão, impressão digital, álibi, testemunha, algemas, carro de fuga, detetor de mentiras
malabarismo, sussurrar, escutar à porta, preguiça, jogo das escondidas, puxar a corda, braço de ferro, saltar ao eixo, luta de almofadas, caça ao tesouro
penálti, linha de meta, autogolo, corrida de estafetas, salto à vara, natação sincronizada, esgrima, maratona, halterofilismo, corrida de barreiras
prazo de validade, restos, intoxicação alimentar, receita, piquenique, rodízio, vegetariano, ressaca, sardinhada, magusto
casa assombrada, naufrágio, ilha deserta, mensagem na garrafa, aldeia abandonada, oásis, miragem, labirinto, ponte levadiça, alçapão
escadas rolantes, porta giratória, saída de emergência, escada em caracol, andaime, grua, demolição, estufa, nora, barragem
estetoscópio, termómetro, cadeira de rodas, muletas, gesso, vacina, raio-x, dador de sangue, primeiros socorros, aparelho auditivo
ilusão de ótica, sombras chinesas, autorretrato, vitral, calçada portuguesa, origami, tatuagem, grafíti, banda desenhada, medo do palco
eleições, passaporte, fronteira, hora de ponta, perdidos e achados, falha de energia, última hora, segunda mão, ano bissexto, fuso horário
saudade, fado, marcha popular, manjerico, santo popular, romaria, maré baixa, nevoeiro, desenrascanço, fila de espera
`);

const both = (easy, hard) => ({ easy, hard, words: [...easy, ...hard] });
export const LANGS = [
  { name: msg("English"), id: "en", articles: ["a", "an", "the"], ...both(ENGLISH, ENGLISH_HARD) },
  { name: msg("Portuguese (Portugal)"), id: "pt-PT", articles: ["o", "a", "os", "as", "um", "uma", "uns", "umas"], ...both(PORTUGUESE, PORTUGUESE_HARD) },
];

// How hard the words are: one entry a level, naming the list each of the three words offered comes
// from. The setting is the entry's place, so add new ones at the end.
export const LEVELS = [
  { name: msg("Mixed words"), from: ["easy", "hard", "hard"] },
  { name: msg("Easy words"), from: ["easy", "easy", "easy"] },
  { name: msg("Hard words"), from: ["hard", "hard", "hard"] },
];

// Letters and digits only, lower case, no accents: how words are compared.
export const plain = text => text.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Edits between two words: a letter added, dropped or changed, or two neighbours swapped.
export function edits(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

// How a guess does against the word: "right", "close" (one letter out, two in a long word) or "wrong".
export function judge(guess, word, lang) {
  const w = plain(word), [first, ...rest] = guess.trim().split(/\s+/);
  const tries = [plain(guess)];
  if (rest.length && LANGS[lang].articles.includes(first.toLowerCase())) tries.push(plain(rest.join("")));
  if (tries.includes(w)) return "right";
  return tries.some(t => {
    const n = Math.max(t.length, w.length);
    return n >= 4 && edits(t, w) <= (n >= 8 ? 2 : 1);
  }) ? "close" : "wrong";
}
