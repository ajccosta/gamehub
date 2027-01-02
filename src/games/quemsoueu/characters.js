// The characters, in groups the lobby can choose from. A group is one entry here and its picture in art.js. A
// character is one line: its name, or "English = Portuguese" where the two differ. The English name is what the game
// keeps, so each player reads it in their own language.
import { scope, language } from "../../i18n.js";

const { msg } = scope("quemsoueu");

const PT = new Map();   // English name -> Portuguese, where it's another
const list = text => text.trim().split("\n").map(line => {
  const [en, pt] = line.split("=").map(s => s.trim());
  if (pt) PT.set(en, pt);
  return en;
});

export const GROUPS = [
  { id: "cartoons", name: msg("Cartoons"), list: list(`
Mickey Mouse = Rato Mickey
Donald Duck = Pato Donald
Goofy = Pateta
Scrooge McDuck = Tio Patinhas
Bugs Bunny
Tom and Jerry = Tom e Jerry
Scooby-Doo
SpongeBob SquarePants = SpongeBob
Homer Simpson
Bart Simpson
Shrek
Donkey from Shrek = Burro do Shrek
Puss in Boots = Gato das Botas
Elsa from Frozen = Elsa de Frozen
Olaf
Simba
Nemo
Dory
Woody
Buzz Lightyear
Lightning McQueen = Faísca McQueen
Winnie the Pooh
Garfield
Snoopy
Pink Panther = Pantera Cor-de-Rosa
Popeye
Asterix = Astérix
Obelix = Obélix
Tintin
Lucky Luke
Smurfette = Estrumpfina
Peppa Pig = Porquinha Peppa
Minion = Mínimo
Doraemon
Son Goku
Pikachu
Noddy
Maya the Bee = Abelha Maia`) },
  { id: "screen", name: msg("Film and TV"), list: list(`
Darth Vader
Yoda
Luke Skywalker
Chewbacca
Harry Potter
Hermione Granger
Lord Voldemort
Dumbledore
Gandalf
Frodo
Gollum
Indiana Jones
James Bond
Jack Sparrow
E.T.
King Kong
Godzilla
Terminator = Exterminador Implacável
Rocky Balboa
Rambo
Forrest Gump
Neo from The Matrix = Neo de Matrix
Mr. Bean
Sherlock Holmes
Barbie
Mary Poppins
The Grinch = Grinch
Wednesday Addams
Walter White
Jon Snow
Daenerys Targaryen
Doctor House = Dr. House
MacGyver
Charlie Chaplin's Tramp = Charlot`) },
  { id: "heroes", name: msg("Heroes and villains"), list: list(`
Superman = Super-Homem
Batman
Robin
Joker
Catwoman
Wonder Woman = Mulher-Maravilha
The Flash = Flash
Aquaman
Spider-Man = Homem-Aranha
Iron Man = Homem de Ferro
Captain America = Capitão América
Thor
Hulk
Black Widow = Viúva Negra
Black Panther = Pantera Negra
Deadpool
Wolverine
Thanos
Loki
Groot
Venom
Harley Quinn
Zorro
Ninja Turtles = Tartarugas Ninja`) },
  { id: "games", name: msg("Video games"), list: list(`
Super Mario
Luigi
Princess Peach = Princesa Peach
Bowser
Yoshi
Donkey Kong
Sonic
Pac-Man
Link from Zelda = Link de Zelda
Kirby
Lara Croft
Crash Bandicoot
Kratos
Steve from Minecraft = Steve do Minecraft
Creeper from Minecraft = Creeper do Minecraft
Red from Angry Birds = Red dos Angry Birds
Rayman
Master Chief
A Tetris piece = Uma peça de Tetris
A Sim = Um Sim
Wario
Toad`) },
  { id: "tales", name: msg("Tales and legends"), list: list(`
Snow White = Branca de Neve
Cinderella = Cinderela
Sleeping Beauty = Bela Adormecida
Little Red Riding Hood = Capuchinho Vermelho
The Big Bad Wolf = Lobo Mau
Pinocchio = Pinóquio
Peter Pan
Captain Hook = Capitão Gancho
Tinker Bell = Sininho
Alice in Wonderland = Alice no País das Maravilhas
Aladdin
The Little Mermaid = A Pequena Sereia
Rapunzel
Goldilocks = Caracóis Dourados
Robin Hood = Robin dos Bosques
King Arthur = Rei Artur
Merlin
Dracula = Drácula
Frankenstein's monster = Monstro de Frankenstein
Don Quixote = Dom Quixote
The Little Prince = O Principezinho
Father Christmas = Pai Natal
The Tooth Fairy = Fada dos Dentes
Zeus
Hercules = Hércules
Medusa
Tarzan
Mowgli = Mogli
Bigfoot = Pé Grande
The Loch Ness Monster = Monstro do Lago Ness`) },
  { id: "history", name: msg("History and science"), list: list(`
Albert Einstein
Isaac Newton
Marie Curie
Charles Darwin
Galileo Galilei = Galileu Galilei
Stephen Hawking
Leonardo da Vinci
Mona Lisa
Vincent van Gogh
Pablo Picasso
Frida Kahlo
Mozart
Beethoven
William Shakespeare
Cleopatra = Cleópatra
Tutankhamun = Tutankhamon
Julius Caesar = Júlio César
Alexander the Great = Alexandre, o Grande
Socrates = Sócrates
Genghis Khan = Gengis Cão
Joan of Arc = Joana d'Arc
Christopher Columbus = Cristóvão Colombo
Marco Polo
Henry VIII = Henrique VIII
Napoleon Bonaparte = Napoleão Bonaparte
Queen Victoria = Rainha Vitória
Abraham Lincoln
Winston Churchill
Queen Elizabeth II = Rainha Isabel II
Mahatma Gandhi
Nelson Mandela
Martin Luther King
Neil Armstrong`) },
  { id: "stars", name: msg("Music and sport"), list: list(`
Michael Jackson
Madonna
Elvis Presley
Freddie Mercury
John Lennon
Bob Marley
David Bowie
Elton John
Beyoncé
Rihanna
Lady Gaga
Taylor Swift
Shakira
Adele
Eminem
Ed Sheeran
Pelé
Diego Maradona
Lionel Messi
David Beckham
Michael Jordan
LeBron James
Muhammad Ali
Usain Bolt
Serena Williams
Roger Federer
Rafael Nadal
Tiger Woods
Ayrton Senna
Michael Schumacher
Lewis Hamilton`) },
  { id: "brands", name: msg("Brands and mascots"), list: list(`
The Fairy droplet = Gotinha do Fairy
Popota
Leopoldina
Gervásio the chimp = Chimpanzé Gervásio
Ambrósio from Ferrero Rocher = Ambrósio do Ferrero Rocher
The Telecel shepherd = Pastor da Telecel
The Regisconta man = Homem da Regisconta
The Sandeman man = Homem da Sandeman
Vitinho
Gil from Expo 98 = Gil da Expo 98
Rik and Rok = Rik e Rok
Captain Iglo = Capitão Iglo
The Michelin Man = Boneco da Michelin
Ronald McDonald
Colonel Sanders from KFC = Coronel Sanders do KFC
Tony the Tiger = Tigre Tony
The Nesquik bunny = Coelho do Nesquik
The Chocapic dog = Cão do Chocapic
Chester from Cheetos = Chester dos Cheetos
The Pringles man = Senhor das Pringles
An M&M = Um M&M
The Laughing Cow = A Vaca que Ri
The Milka cow = Vaca da Milka
The Green Giant = Gigante Verde
The Duracell bunny = Coelhinho da Duracell
The Android robot = Robô do Android`) },
  { id: "portugal", name: msg("Portugal"), list: list(`
Cristiano Ronaldo
José Mourinho
Eusébio
Luís Figo
Rosa Mota
Amália Rodrigues
Salvador Sobral
Quim Barreiros
Tony Carreira
Mariza
Herman José
Ricardo Araújo Pereira
Luís de Camões
Fernando Pessoa
José Saramago
Eça de Queirós
Vasco da Gama
Ferdinand Magellan = Fernão de Magalhães
Pedro Álvares Cabral
Prince Henry the Navigator = Infante D. Henrique
Afonso Henriques = D. Afonso Henriques
King Sebastian = D. Sebastião
Inês de Castro
The Marquis of Pombal = Marquês de Pombal
Viriathus = Viriato
The Baker of Aljubarrota = Padeira de Aljubarrota
Zé Povinho
The Rooster of Barcelos = Galo de Barcelos
Adamastor
Saint Anthony = Santo António`) },
];

const GROUP_OF = new Map(GROUPS.flatMap(g => g.list.map(c => [c, g.id])));
export const groupOf = c => GROUP_OF.get(c);
export const nameOf = (c, lang = language()) => lang === "pt-PT" && PT.get(c) || c;
