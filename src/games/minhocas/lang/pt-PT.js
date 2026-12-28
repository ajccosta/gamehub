// European Portuguese for Minhocas.
import { legend } from "../index.js";
import { keysOf, keyList } from "../keys.js";

const WEAPONS = {
  "Bazooka": "Bazuca",
  "Grenade": "Granada",
  "Cluster bomb": "Bomba de fragmentação",
  "Shotgun": "Caçadeira",
  "Dynamite": "Dinamite",
  "Bat": "Taco",
  "Air strike": "Ataque aéreo",
  "Teleport": "Teleporte",
};

const CONTROLS = {
  "Walk": "Andar",
  "Aim": "Apontar",
  "Fire": "Disparar",
  "Fuse": "Rastilho",
  "Jump": "Saltar",
  "Backflip": "Mortal para trás",
  "Change weapon": "Mudar de arma",
  "All weapons": "Todas as armas",
  "End turn": "Terminar a vez",
  "Space": "Espaço",
  "Enter": "Enter",
  "Return": "Return",
  "Backspace": "Backspace",
  "Delete": "Delete",
  "Esc": "Esc",
};
const pt = x => CONTROLS[x.k];

export default {
  ...WEAPONS,
  ...CONTROLS,

  // the card and the rules
  "Earthworms with bazookas take turns blowing up the garden.": "Minhocas com bazucas rebentam a horta, uma de cada vez.",
  "Teams take turns, a different earthworm of theirs each time. Walk, aim and use <b>one weapon</b> before the time runs out, then get away in the few seconds that are left. The last team with an earthworm wins.":
    "As equipas jogam à vez, com uma minhoca diferente de cada vez. Anda, aponta e usa <b>uma arma</b> antes de o tempo acabar, e depois foge nos poucos segundos que restam. Ganha a última equipa com minhocas.",
  ["On a keyboard: " + keyList() + ". Hold " + keysOf("fire") + " for power and let go to fire. On a phone, use the buttons. Drag the sight to aim and the map to look round."]:
    "No teclado: " + keyList(pt) + ". Mantém premido " + keysOf("fire", pt) + " para ganhar força e larga para disparar. No telemóvel, usa os botões. Arrasta a mira para apontar e o mapa para ver à volta.",
  ["Each team has: " + legend() + ". Those without a number never run out. The wind, new every turn, pushes the bazooka's rockets; the shotgun fires twice; dynamite goes off once you've run; for the air strike and the teleport, tap a spot and fire."]:
    "Cada equipa tem: " + legend(x => WEAPONS[x.k]) + ". As que não têm número nunca se esgotam. O vento, que muda a cada vez, empurra os projéteis da bazuca; a caçadeira dispara duas vezes; a dinamite rebenta depois de fugires; para o ataque aéreo e o teleporte, toca num sítio e dispara.",
  "Blasts dig <b>craters</b>, hurt more the nearer they are and throw earthworms about. Long falls hurt too, and the <b>water</b> drowns. After round 12 the sea starts to rise. If nobody is left, it's a draw.":
    "As explosões abrem <b>crateras</b>, magoam mais quanto mais perto estiverem e atiram as minhocas pelo ar. As grandes quedas também magoam, e na <b>água</b> as minhocas afogam-se. Depois da ronda 12, o mar começa a subir. Se não sobrar ninguém, há empate.",
  ["A <b>home run</b> is called for the best kills: an earthworm sent flying a long way into the water, or the one that wins the game. A truly rare shot gets an <b>instant replay</b> once the turn is over. Tap it, or press " + keysOf("fire") + ", to skip it; it can be turned off in the settings."]:
    "Só as melhores têm direito a <b>home run</b>: uma minhoca atirada para bem longe na água, ou a última, que dá a vitória. Uma jogada rara tem direito a <b>repetição</b> no fim da vez. Toca nela, ou carrega em " + keysOf("fire", pt) + ", para a saltar; podes desligá-las nas definições.",
  ["With the <b>swinging aim</b> setting, the sight won't hold still: set the power with " + keysOf("aim") + " (or drag the sight), then hold " + keysOf("fire") + " and the aim swings up and down. Let go to fire where it points. Dots and a circle show <b>more or less</b> where the shot will land. On a phone, hold the fire button."]:
    "Com a definição <b>mira oscilante</b>, a mira não fica quieta: escolhe a força com " + keysOf("aim", pt) + " (ou arrasta a mira) e depois mantém premido " + keysOf("fire", pt) + " para ela oscilar para cima e para baixo. Larga para disparar para onde aponta. Uns pontos e um círculo mostram <b>mais ou menos</b> onde o tiro vai cair. No telemóvel, mantém premido o botão de disparar.",

  // settings
  "Earthworms each": "Minhocas por equipa",
  "{n} {n|earthworm|earthworms} each": "{n} {n|minhoca|minhocas} por equipa",
  "Starting health": "Vida inicial",
  "{n} health": "{n} de vida",
  "Turn time": "Tempo por vez",
  "{n} seconds": "{n} segundos",
  "{n} s a turn": "{n} s por vez",
  "Landscape": "Paisagem",
  "Surprise": "Surpresa",
  "Vegetable garden": "Horta",
  "Dunes": "Dunas",
  "Islets": "Ilhéus",
  "Snowy crags": "Penhascos nevados",
  "Medium": "Médio",
  "Instant replays": "Repetições",
  "no instant replays": "sem repetições",
  "Swinging aim": "Mira oscilante",
  "swinging aim": "mira oscilante",

  // status, notes and results
  "out": "fora",
  "Get away!": "Foge!",
  "One more shot": "Mais um tiro",
  "Your turn: walk, aim and fire": "É a tua vez: anda, aponta e dispara",
  "Nobody left: a draw": "Não sobrou ninguém: empate",
  "{name}: left": "{name}: saiu",
  "{name}: {n} left, {hp} health": "{name}: {n|resta|restam} {n}, {hp} de vida",
  "{name}: all gone": "{name}: não sobrou nenhuma",

  // on the map
  "The sea rises!": "O mar está a subir!",
  "The sea is rising": "O mar está a subir",
  "Wind": "Vento",
  "Wind {n}": "Vento {n}",
  "Pick a spot on the map first": "Primeiro escolhe um sítio do mapa",
  "It doesn't fit there": "Não cabe aí",
  "Follow the action": "Seguir a ação",

  // the instant replay
  "INSTANT REPLAY": "REPETIÇÃO",
  "Skip replay": "Saltar repetição",
  "HI MUM!": "OLÁ, MÃE!",
  "Pitch": "Lançamento",
  "Exit velocity": "Velocidade de saída",
  "{n} km/h": "{n} km/h",
  "Launch angle": "Ângulo de saída",
  "Distance": "Distância",
  "{n} earthworms": "{n} {n|minhoca|minhocas}",
  "Damage": "Estragos",
  "Dignity left": "Dignidade restante",
  "Compost value": "Valor em composto",
  "{n} kg": "{n} kg",
  "Dirt in the eyes": "Terra nos olhos",
  "Plenty": "Bastante",
  "Smell": "Cheiro",
  "Burnt lettuce": "Alface queimada",
  "Chance of a sequel": "Hipótese de sequela",
  "This replay is brought to you by Dirt. Dirt: it's everywhere!": "Esta repetição tem o patrocínio da Terra. Terra: está em todo o lado!",
  "Slug & Sons Life Insurance: sorry, not for earthworms.": "Seguros de vida Lesma & Filhos: lamentamos, não fazemos minhocas.",
  "Try new Compost Light! Now with 20% less banana peel.": "Já há Composto Light! Agora com menos 20% de casca de banana.",
  "The Early Bird restaurant: we'd love to have you for breakfast.": "Restaurante O Pássaro Madrugador: queremos muito ter-te ao pequeno-almoço.",
  "Hats by Leaf. If it falls off a tree, it's in fashion.": "Chapéus Folha. Se caiu da árvore, está na moda.",
  "GRAND SLAM!": "GRAND SLAM!",
  "{n} earthworms gone in one swing!": "{n} minhocas arrumadas de uma tacada!",
  "Somebody wake the gardener!": "Alguém acorde o hortelão!",
  "HOME RUN!": "HOME RUN!",
  "YOU'RE OUT!": "ESTÁS FORA!",
  "{name} just retired one of their own!": "{name} acaba de reformar uma das suas!",
  "Lovely swing. Wrong team.": "Bela tacada. Equipa errada.",
  "TRIPLE PLAY!": "JOGADA TRIPLA!",
  "{n} earthworms, one swing!": "{n} minhocas, uma tacada!",
  "Nobody on base is safe!": "Ninguém está a salvo nas bases!",
  "FLY BALL!": "BOLA AO AR!",
  "Somebody get that earthworm a boarding pass!": "Arranjem um cartão de embarque a essa minhoca!",
  "Air traffic control has been told!": "A torre de controlo já foi avisada!",
  "MOONSHOT!": "FOI À LUA!",
  "All the way from the garden next door!": "Veio da horta do vizinho!",
  "That one had its own postcode!": "Esta até tinha código postal!",

  // a home run, live
  "CRACK!": "PUMBA!",
  "GOING…": "LÁ VAI…",
  "GOING…##again": "LÁ VAI…",
  "WALK-OFF HOME RUN!": "HOME RUN DA VITÓRIA!",
  "{name} sends everybody home!": "{name} manda toda a gente para casa!",
  "Out of the park, and that's the game!": "Fora do estádio, e acabou o jogo!",
  "THAT'S THE GAME!": "ACABOU O JOGO!",
  "The last earthworm is out!": "A última minhoca está fora!",
  "HOME RUNS!": "HOME RUNS!",
  "{n} earthworms out of the park!": "{n} minhocas fora do estádio!",
  "It's raining earthworms!": "Chovem minhocas!",
  "{name}, that was one of yours!": "{name}, essa era das tuas!",
  "Right distance, wrong earthworm!": "Boa distância, minhoca errada!",
  "Out of the garden, over the fence, gone!": "Saiu da horta, passou a vedação, foi-se!",
  "Hope it packed a snorkel!": "Oxalá tenha levado o tubo de mergulho!",
  "The birds are asking for its autograph!": "Os pássaros já lhe pedem autógrafos!",

  // the buttons
  "Walk left": "Andar para a esquerda",
  "Walk right": "Andar para a direita",
  "Aim up": "Apontar para cima",
  "Aim down": "Apontar para baixo",
  "More power": "Mais força",
  "Less power": "Menos força",
  "Power": "Força",
  "Skip": "Passar",
  "Pick a spot": "Escolher um sítio",
  "Hold for power, let go to fire": "Manter: força, largar: disparar",
  "Hold to swing, let go to fire": "Manter: oscilar, largar: disparar",
  "Choose a weapon": "Escolher uma arma",
  "{weapon} ({n} more)": "{weapon} (mais {n})",
  "{n} second fuse": "Rastilho de {n} {n|segundo|segundos}",
};
