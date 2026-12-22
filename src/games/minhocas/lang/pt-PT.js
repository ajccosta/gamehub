// European Portuguese for Minhocas.
import { legend } from "../index.js";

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

export default {
  ...WEAPONS,

  // the card and the rules
  "Earthworms with bazookas take turns blowing up the garden.": "Minhocas com bazucas rebentam a horta, uma de cada vez.",
  "Teams take turns, a different earthworm of theirs each time. Walk, aim and use <b>one weapon</b> before the time runs out, then get away in the few seconds that are left. The last team with an earthworm wins.":
    "As equipas jogam à vez, com uma minhoca diferente de cada vez. Anda, aponta e usa <b>uma arma</b> antes de o tempo acabar, e depois foge nos poucos segundos que restam. Ganha a última equipa com minhocas.",
  "Walk with <b>← →</b>, aim with <b>↑ ↓</b> (or drag the sight), jump with <b>Enter</b> and backflip with <b>Backspace</b>. Hold <b>space</b> for power and let go to fire. <b>Q</b>, <b>E</b> and <b>R</b> choose a weapon, <b>1–5</b> the fuse, <b>X</b> ends the turn. On a phone, use the buttons; drag the map to look round.":
    "Anda com <b>← →</b>, aponta com <b>↑ ↓</b> (ou arrasta a mira), salta com <b>Enter</b> e dá um mortal para trás com <b>Backspace</b>. Mantém premido o <b>espaço</b> para ganhar força e larga para disparar. <b>Q</b>, <b>E</b> e <b>R</b> escolhem a arma, <b>1–5</b> o rastilho e <b>X</b> termina a vez. No telemóvel, usa os botões; arrasta o mapa para ver à volta.",
  ["Each team has: " + legend() + ". Those without a number never run out. The wind, new every turn, pushes the bazooka's rockets; the shotgun fires twice; dynamite goes off once you've run; for the air strike and the teleport, tap a spot and fire."]:
    "Cada equipa tem: " + legend(x => WEAPONS[x.k]) + ". As que não têm número nunca se esgotam. O vento, que muda a cada vez, empurra os projéteis da bazuca; a caçadeira dispara duas vezes; a dinamite rebenta depois de fugires; para o ataque aéreo e o teleporte, toca num sítio e dispara.",
  "Blasts dig <b>craters</b>, hurt more the nearer they are and throw earthworms about. Long falls hurt too, and the <b>water</b> drowns. After round 12 the sea starts to rise. If nobody is left, it's a draw.":
    "As explosões abrem <b>crateras</b>, magoam mais quanto mais perto estiverem e atiram as minhocas pelo ar. As grandes quedas também magoam, e na <b>água</b> as minhocas afogam-se. Depois da ronda 12, o mar começa a subir. Se não sobrar ninguém, há empate.",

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
  "Tap a spot on the map first": "Primeiro toca num sítio do mapa",
  "It doesn't fit there": "Não cabe aí",
  "Follow the action": "Seguir a ação",

  // the buttons
  "Walk left": "Andar para a esquerda",
  "Walk right": "Andar para a direita",
  "Jump": "Saltar",
  "Backflip": "Mortal para trás",
  "Aim up": "Apontar para cima",
  "Aim down": "Apontar para baixo",
  "Fire": "Disparar",
  "Choose a weapon": "Escolher uma arma",
  "{weapon} ({n} more)": "{weapon} (mais {n})",
  "{n} second fuse": "Rastilho de {n} {n|segundo|segundos}",
};
