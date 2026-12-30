// The facts the quizzes draw from, a table each; a new question is one new line. Each entry's `level`, always its
// last value, is 1 easy, 2 medium or 3 hard. SOURCES.md says where they come from and what was left out as disputed.
import { scope } from "../../../i18n.js";

const { msg } = scope("quiz");

// Landmarks, the country they're in, and countries that would be half right as a wrong answer.
export const LANDMARKS = [
  [msg("Eiffel Tower"), "fr", "", 1], [msg("Colosseum"), "it", "", 1], [msg("Big Ben"), "gb", "", 1], [msg("Statue of Liberty"), "us", "", 1],
  [msg("Taj Mahal"), "in", "", 1], [msg("Machu Picchu"), "pe", "", 1], [msg("Great Pyramid of Giza"), "eg", "", 1], [msg("Petra"), "jo", "", 2],
  [msg("Angkor Wat"), "kh", "", 2], [msg("Christ the Redeemer"), "br", "", 1], [msg("Sydney Opera House"), "au", "", 1], [msg("Acropolis"), "gr", "", 1],
  [msg("Sagrada Família"), "es", "", 1], [msg("Alhambra"), "es", "", 2], [msg("Neuschwanstein Castle"), "de", "", 2], [msg("Brandenburg Gate"), "de", "", 1],
  [msg("Belém Tower"), "pt", "", 1], [msg("Dom Luís I Bridge"), "pt", "", 1], [msg("Chichén Itzá"), "mx", "", 2], [msg("Mount Fuji"), "jp", "", 1],
  [msg("Forbidden City"), "cn", "", 2], [msg("Burj Khalifa"), "ae", "", 2], [msg("Petronas Towers"), "my", "", 2], [msg("Marina Bay Sands"), "sg", "", 3],
  [msg("Borobudur"), "id", "", 3], [msg("Stonehenge"), "gb", "", 1], [msg("Leaning Tower of Pisa"), "it", "", 1], [msg("Atomium"), "be", "", 2],
  [msg("The Little Mermaid statue"), "dk", "", 2], [msg("Charles Bridge"), "cz", "", 2], [msg("Hagia Sophia"), "tr", "gr bg ua ru cy", 2], [msg("Cappadocia"), "tr", "", 2],
  [msg("Table Mountain"), "za", "", 2], [msg("Mount Kilimanjaro"), "tz", "ke", 2], [msg("Easter Island statues"), "cl", "", 2], [msg("Perito Moreno Glacier"), "ar", "cl", 3],
  [msg("CN Tower"), "ca", "", 2], [msg("Golden Gate Bridge"), "us", "", 1], [msg("Cliffs of Moher"), "ie", "", 2], [msg("Giant's Causeway"), "gb", "ie", 3],
  [msg("City walls of Dubrovnik"), "hr", "", 2], [msg("Plitvice Lakes"), "hr", "", 3], [msg("Bran Castle"), "ro", "", 2], [msg("Ha Long Bay"), "vn", "", 2],
  [msg("Temples of Bagan"), "mm", "", 3], [msg("Uluru"), "au", "", 2], [msg("Milford Sound"), "nz", "", 2], [msg("Timbuktu"), "ml", "", 3],
  [msg("Rock churches of Lalibela"), "et", "", 3], [msg("Persepolis"), "ir", "", 3], [msg("Registan of Samarkand"), "uz", "", 3], [msg("Meteora monasteries"), "gr", "", 3],
  [msg("Tikal"), "gt", "", 3], [msg("Saint Basil's Cathedral"), "ru", "", 1], [msg("Windmills of Kinderdijk"), "nl", "", 2], [msg("Blue Lagoon and Geysir"), "is", "", 2],
];

// Dishes, the country they're known for, and others that make them too.
export const FOOD = [
  [msg("Sushi"), "jp", "", 1], [msg("Lasagne"), "it", "", 1], [msg("Paella"), "es", "", 1], [msg("Tacos"), "mx", "", 1], [msg("Goulash"), "hu", "sk cz at de hr rs", 2],
  [msg("Pierogi"), "pl", "ua sk by lt", 2], [msg("Pastel de nata"), "pt", "", 1], [msg("Francesinha"), "pt", "", 1], [msg("Caldo verde"), "pt", "br", 1],
  [msg("Fish and chips"), "gb", "ie au nz", 1], [msg("Haggis"), "gb", "", 2], [msg("Kimchi"), "kr", "kp", 1], [msg("Pad thai"), "th", "la", 1], [msg("Phở"), "vn", "la", 2],
  [msg("Cheese fondue"), "ch", "fr it li", 1], [msg("Ceviche"), "pe", "ec cl co mx pa", 2], [msg("Poutine"), "ca", "", 2], [msg("Tiramisu"), "it", "", 1],
  [msg("Bratwurst"), "de", "at ch", 1], [msg("Wiener schnitzel"), "at", "de ch", 2], [msg("Injera"), "et", "er so dj", 3], [msg("Asado"), "ar", "uy py cl br", 2],
  [msg("Smørrebrød"), "dk", "no se", 3], [msg("Tzatziki"), "gr", "tr cy bg", 1], [msg("Ramen"), "jp", "cn kr", 1], [msg("Peking duck"), "cn", "", 1],
  [msg("Nasi goreng"), "id", "my sg bn", 2], [msg("Bibimbap"), "kr", "kp", 2], [msg("Gazpacho"), "es", "pt", 1], [msg("Ratatouille"), "fr", "", 1], [msg("Coq au vin"), "fr", "", 1],
  [msg("Spaghetti carbonara"), "it", "", 1], [msg("Guacamole"), "mx", "", 1], [msg("Pão de queijo"), "br", "", 1], [msg("Khachapuri"), "ge", "", 3],
  [msg("Stroopwafel"), "nl", "be", 2], [msg("Lamington"), "au", "nz", 3], [msg("Bobotie"), "za", "na", 3], [msg("Ackee and saltfish"), "jm", "", 3], [msg("Shopska salad"), "bg", "mk rs", 3],
  [msg("Sachertorte"), "at", "", 2], [msg("Bouillabaisse"), "fr", "", 2], [msg("Okonomiyaki"), "jp", "", 3], [msg("Sauerbraten"), "de", "", 3],
];

export const ELEMENTS = [
  ["H", msg("Hydrogen"), 1], ["He", msg("Helium"), 1], ["Li", msg("Lithium"), 2], ["B", msg("Boron"), 3], ["C", msg("Carbon"), 1], ["N", msg("Nitrogen"), 1], ["O", msg("Oxygen"), 1],
  ["F", msg("Fluorine"), 2], ["Ne", msg("Neon"), 2], ["Na", msg("Sodium"), 1], ["Mg", msg("Magnesium"), 1], ["Al", msg("Aluminium"), 1], ["Si", msg("Silicon"), 2], ["P", msg("Phosphorus"), 2],
  ["S", msg("Sulphur"), 2], ["Cl", msg("Chlorine"), 1], ["Ar", msg("Argon"), 2], ["K", msg("Potassium"), 1], ["Ca", msg("Calcium"), 1], ["Ti", msg("Titanium"), 2], ["Cr", msg("Chromium"), 2],
  ["Mn", msg("Manganese"), 3], ["Fe", msg("Iron"), 1], ["Co", msg("Cobalt"), 2], ["Ni", msg("Nickel"), 2], ["Cu", msg("Copper"), 1], ["Zn", msg("Zinc"), 1], ["As", msg("Arsenic"), 3],
  ["Br", msg("Bromine"), 3], ["Kr", msg("Krypton"), 3], ["Ag", msg("Silver"), 1], ["Sn", msg("Tin"), 2], ["I", msg("Iodine"), 2], ["Xe", msg("Xenon"), 3], ["Ba", msg("Barium"), 3],
  ["W", msg("Tungsten"), 3], ["Pt", msg("Platinum"), 2], ["Au", msg("Gold"), 1], ["Hg", msg("Mercury##element"), 2], ["Pb", msg("Lead##metal"), 2], ["Ra", msg("Radium"), 3], ["U", msg("Uranium"), 1], ["Pu", msg("Plutonium"), 2],
];

// From the Sun outwards; the pictures are in art.js.
export const PLANETS = [["mercury", msg("Mercury")], ["venus", msg("Venus")], ["earth", msg("Earth")], ["mars", msg("Mars")], ["jupiter", msg("Jupiter")], ["saturn", msg("Saturn")], ["uranus", msg("Uranus")], ["neptune", msg("Neptune")]];
export const PLANET_FACTS = [
  [msg("Which planet is closest to the Sun?"), "mercury", 1], [msg("Which planet is the biggest?"), "jupiter", 1], [msg("Which planet is the smallest?"), "mercury", 2],
  [msg("Which planet has the hottest surface?"), "venus", 2], [msg("Which planet is farthest from the Sun?"), "neptune", 1], [msg("Which one is called the Red Planet?"), "mars", 1],
  [msg("Which planet has the highest known volcano, Olympus Mons?"), "mars", 2], [msg("Which planet spins lying on its side?"), "uranus", 2], [msg("Which planet has the Great Red Spot?"), "jupiter", 1],
  [msg("Which planet has the brightest, widest rings?"), "saturn", 1], [msg("Which planet has exactly one moon?"), "earth", 1], [msg("Phobos and Deimos go round which planet?"), "mars", 2],
  [msg("Titan is a moon of which planet?"), "saturn", 2], [msg("Europa and Ganymede are moons of which planet?"), "jupiter", 2], [msg("Triton is a moon of which planet?"), "neptune", 3],
  [msg("Titania and Oberon are moons of which planet?"), "uranus", 3], [msg("Which planet takes longer to spin once than to go round the Sun?"), "venus", 3],
  [msg("Which planet goes round the Sun in 88 days?"), "mercury", 2], [msg("Which planet is less dense than water?"), "saturn", 3], [msg("Which planet did William Herschel discover in 1781?"), "uranus", 3],
  [msg("Which planet was found in 1846 where calculations said it would be?"), "neptune", 3], [msg("Which planet shines brightest in our night sky?"), "venus", 2],
  [msg("Which planet has the rover Perseverance been exploring?"), "mars", 1], [msg("Which planet is third from the Sun?"), "earth", 1], [msg("Which planet did the Cassini probe go round for 13 years?"), "saturn", 3],
];

export const GROUPS = {
  mammal: msg("Mammal"), bird: msg("Bird"), reptile: msg("Reptile"), amphibian: msg("Amphibian"), fish: msg("Fish"), insect: msg("Insect"), arachnid: msg("Arachnid"), crustacean: msg("Crustacean"), mollusc: msg("Mollusc"),
};
export const OTHERS_ARE = {
  mammal: msg("The others are mammals"), bird: msg("The others are birds"), reptile: msg("The others are reptiles"), amphibian: msg("The others are amphibians"), fish: msg("The others are fish"),
  insect: msg("The others are insects"), arachnid: msg("The others are arachnids"), crustacean: msg("The others are crustaceans"), mollusc: msg("The others are molluscs"),
};
export const ANIMALS = [
  [msg("Bat"), "mammal", 1], [msg("Dolphin"), "mammal", 1], [msg("Blue whale"), "mammal", 1], [msg("Platypus"), "mammal", 2], [msg("Seal"), "mammal", 2], [msg("Hedgehog"), "mammal", 1], [msg("Pangolin"), "mammal", 3], [msg("Manatee"), "mammal", 3], [msg("Kangaroo"), "mammal", 1],
  [msg("Penguin"), "bird", 1], [msg("Ostrich"), "bird", 1], [msg("Kiwi##bird"), "bird", 2], [msg("Puffin"), "bird", 2], [msg("Flamingo"), "bird", 1], [msg("Stork"), "bird", 1], [msg("Cassowary"), "bird", 3],
  [msg("Tortoise"), "reptile", 1], [msg("Crocodile"), "reptile", 1], [msg("Chameleon"), "reptile", 1], [msg("Gecko"), "reptile", 2], [msg("Iguana"), "reptile", 2], [msg("Cobra"), "reptile", 1], [msg("Komodo dragon"), "reptile", 2],
  [msg("Frog"), "amphibian", 1], [msg("Toad"), "amphibian", 1], [msg("Salamander"), "amphibian", 2], [msg("Newt"), "amphibian", 2], [msg("Axolotl"), "amphibian", 3], [msg("Olm"), "amphibian", 3],
  [msg("Seahorse"), "fish", 1], [msg("Shark"), "fish", 1], [msg("Eel"), "fish", 2], [msg("Ray##fish"), "fish", 2], [msg("Sardine"), "fish", 1], [msg("Piranha"), "fish", 2], [msg("Sunfish"), "fish", 3],
  [msg("Ladybird"), "insect", 1], [msg("Ant"), "insect", 1], [msg("Dragonfly"), "insect", 1], [msg("Cricket##insect"), "insect", 1], [msg("Termite"), "insect", 2], [msg("Firefly"), "insect", 2], [msg("Praying mantis"), "insect", 2], [msg("Mosquito"), "insect", 1],
  [msg("Scorpion"), "arachnid", 1], [msg("Tarantula"), "arachnid", 1], [msg("Tick##animal"), "arachnid", 2], [msg("Mite"), "arachnid", 3], [msg("Black widow"), "arachnid", 2],
  [msg("Crab"), "crustacean", 1], [msg("Lobster"), "crustacean", 1], [msg("Prawn"), "crustacean", 1], [msg("Woodlouse"), "crustacean", 3], [msg("Barnacle"), "crustacean", 3], [msg("Krill"), "crustacean", 3],
  [msg("Octopus"), "mollusc", 2], [msg("Snail"), "mollusc", 1], [msg("Squid"), "mollusc", 2], [msg("Mussel"), "mollusc", 1], [msg("Oyster"), "mollusc", 1], [msg("Slug"), "mollusc", 2], [msg("Cuttlefish"), "mollusc", 2],
];

// What happened when, for the closest year and for the timeline.
export const EVENTS = [
  [msg("Vesuvius buries Pompeii"), 79, 2], [msg("Battle of Hastings"), 1066, 2], [msg("Magna Carta is sealed"), 1215, 3], [msg("Constantinople falls to the Ottomans"), 1453, 2],
  [msg("Columbus first reaches the Americas"), 1492, 1], [msg("Treaty of Tordesillas"), 1494, 2], [msg("Vasco da Gama reaches India"), 1498, 1], [msg("Pedro Álvares Cabral reaches Brazil"), 1500, 1],
  [msg("Magellan's fleet sets off to sail round the world"), 1519, 2], [msg("Great Fire of London"), 1666, 2], [msg("Great Lisbon earthquake"), 1755, 1], [msg("United States Declaration of Independence"), 1776, 1],
  [msg("The French Revolution begins"), 1789, 1], [msg("Battle of Waterloo"), 1815, 2], [msg("Mary Shelley publishes Frankenstein"), 1818, 3], [msg("Brazil becomes independent"), 1822, 1],
  [msg("Darwin publishes On the Origin of Species"), 1859, 2], [msg("The American Civil War begins"), 1861, 2], [msg("The Suez Canal opens"), 1869, 3], [msg("The Eiffel Tower opens"), 1889, 1],
  [msg("First modern Olympic Games, in Athens"), 1896, 1], [msg("The Wright brothers' first powered flight"), 1903, 2], [msg("Portugal becomes a republic"), 1910, 1], [msg("Amundsen reaches the South Pole"), 1911, 2],
  [msg("The Titanic sinks"), 1912, 1], [msg("The First World War begins"), 1914, 1], [msg("The Russian Revolution"), 1917, 1], [msg("Fleming discovers penicillin"), 1928, 2], [msg("First football World Cup"), 1930, 1],
  [msg("The Second World War begins"), 1939, 1], [msg("The Second World War ends"), 1945, 1], [msg("First confirmed climb to the top of Everest"), 1953, 2], [msg("Sputnik, the first satellite, is launched"), 1957, 2],
  [msg("Yuri Gagarin goes into space"), 1961, 2], [msg("First people walk on the Moon"), 1969, 1], [msg("Carnation Revolution in Portugal"), 1974, 1], [msg("First Star Wars film"), 1977, 2],
  [msg("Pac-Man comes out"), 1980, 2], [msg("Portugal and Spain join the European Community"), 1986, 1], [msg("The Berlin Wall falls"), 1989, 1], [msg("The Hubble telescope is launched"), 1990, 3],
  [msg("Nelson Mandela becomes president"), 1994, 1], [msg("First Toy Story film"), 1995, 2], [msg("Dolly the sheep is born"), 1996, 2], [msg("First Harry Potter book"), 1997, 1], [msg("World exhibition in Lisbon (Expo 98)"), 1998, 1],
  [msg("Wikipedia starts"), 2001, 2], [msg("Euro notes and coins come into use"), 2002, 1], [msg("The first iPhone goes on sale"), 2007, 1],
];

// Who made it. `not`: people who made something that goes by the same name.
export const FIELDS = {
  paint: { ask: msg("Who painted this?"), others: msg("The others are painters") }, write: { ask: msg("Who wrote this?"), others: msg("The others are writers") },
  compose: { ask: msg("Who composed this?"), others: msg("The others are composers") }, science: { ask: msg("Who was it?"), others: msg("The others are scientists and inventors") },
};
export const WORKS = [
  ["paint", msg("Mona Lisa"), msg("Leonardo da Vinci"), "", 1], ["paint", msg("The Starry Night"), msg("Vincent van Gogh"), "Edvard Munch", 1], ["paint", msg("Guernica"), msg("Pablo Picasso"), "", 1], ["paint", msg("The Scream"), msg("Edvard Munch"), "", 1],
  ["paint", msg("Girl with a Pearl Earring"), msg("Johannes Vermeer"), "", 2], ["paint", msg("The Night Watch"), msg("Rembrandt"), "", 2], ["paint", msg("The Birth of Venus"), msg("Sandro Botticelli"), "", 2], ["paint", msg("The Persistence of Memory"), msg("Salvador Dalí"), "", 2],
  ["paint", msg("Las Meninas"), msg("Diego Velázquez"), "Pablo Picasso", 2], ["paint", msg("The Kiss"), msg("Gustav Klimt"), "Edvard Munch|Pablo Picasso", 2], ["paint", msg("Water Lilies"), msg("Claude Monet"), "", 1], ["paint", msg("The Garden of Earthly Delights"), msg("Hieronymus Bosch"), "", 3],
  ["paint", msg("Ceiling of the Sistine Chapel"), msg("Michelangelo"), "", 1], ["paint", msg("Nighthawks"), msg("Edward Hopper"), "", 3], ["paint", msg("The School of Athens"), msg("Raphael"), "", 3], ["paint", msg("The Broken Column"), msg("Frida Kahlo"), "", 2], ["paint", msg("The Third of May 1808"), msg("Francisco de Goya"), "", 3],
  ["write", msg("Romeo and Juliet"), msg("William Shakespeare"), "", 1], ["write", msg("Don Quixote"), msg("Miguel de Cervantes"), "", 1], ["write", msg("The Lusiads"), msg("Luís de Camões"), "", 1], ["write", msg("Pride and Prejudice"), msg("Jane Austen"), "", 2],
  ["write", msg("Oliver Twist"), msg("Charles Dickens"), "", 1], ["write", msg("War and Peace"), msg("Leo Tolstoy"), "", 2], ["write", msg("Crime and Punishment"), msg("Fyodor Dostoevsky"), "", 2], ["write", msg("The Metamorphosis"), msg("Franz Kafka"), "", 2],
  ["write", msg("One Hundred Years of Solitude"), msg("Gabriel García Márquez"), "", 2], ["write", msg("Animal Farm"), msg("George Orwell"), "", 2], ["write", msg("The Little Prince"), msg("Antoine de Saint-Exupéry"), "", 1], ["write", msg("The Hobbit"), msg("J. R. R. Tolkien"), "", 1],
  ["write", msg("Frankenstein"), msg("Mary Shelley"), "", 2], ["write", msg("Dracula"), msg("Bram Stoker"), "", 2], ["write", msg("Les Misérables"), msg("Victor Hugo"), "", 1], ["write", msg("Around the World in Eighty Days"), msg("Jules Verne"), "", 1],
  ["write", msg("Blindness"), msg("José Saramago"), "", 1], ["write", msg("The Book of Disquiet"), msg("Fernando Pessoa"), "", 1], ["write", msg("The Maias"), msg("Eça de Queirós"), "", 1], ["write", msg("Alice's Adventures in Wonderland"), msg("Lewis Carroll"), "", 1],
  ["write", msg("Murder on the Orient Express"), msg("Agatha Christie"), "", 1], ["write", msg("Treasure Island"), msg("Robert Louis Stevenson"), "", 2], ["write", msg("The Divine Comedy"), msg("Dante Alighieri"), "", 2], ["write", msg("The Old Man and the Sea"), msg("Ernest Hemingway"), "", 2],
  ["compose", msg("The Four Seasons"), msg("Antonio Vivaldi"), "Pyotr Tchaikovsky", 1], ["compose", msg("The Magic Flute"), msg("Wolfgang Amadeus Mozart"), "", 1], ["compose", msg("Für Elise"), msg("Ludwig van Beethoven"), "", 1], ["compose", msg("Swan Lake"), msg("Pyotr Tchaikovsky"), "", 1],
  ["compose", msg("Carmen"), msg("Georges Bizet"), "", 2], ["compose", msg("Aida"), msg("Giuseppe Verdi"), "", 2], ["compose", msg("Ride of the Valkyries"), msg("Richard Wagner"), "", 2], ["compose", msg("Boléro"), msg("Maurice Ravel"), "", 2],
  ["compose", msg("Brandenburg Concertos"), msg("Johann Sebastian Bach"), "", 2], ["compose", msg("The Blue Danube"), msg("Johann Strauss II"), "", 2], ["compose", msg("Messiah"), msg("George Frideric Handel"), "", 3], ["compose", msg("Rhapsody in Blue"), msg("George Gershwin"), "", 3],
  ["compose", msg("The Planets"), msg("Gustav Holst"), "", 3], ["compose", msg("Peer Gynt"), msg("Edvard Grieg"), "", 3], ["compose", msg("The Barber of Seville"), msg("Gioachino Rossini"), "", 2], ["compose", msg("Clair de lune"), msg("Claude Debussy"), "", 3],
  ["science", msg("Published the law of universal gravitation"), msg("Isaac Newton"), "", 1], ["science", msg("Published the theory of relativity"), msg("Albert Einstein"), "", 1], ["science", msg("Wrote On the Origin of Species"), msg("Charles Darwin"), "", 1],
  ["science", msg("Discovered penicillin"), msg("Alexander Fleming"), "", 2], ["science", msg("Discovered radium, with husband Pierre"), msg("Marie Curie"), "", 1], ["science", msg("Printed Bibles with movable type in Mainz"), msg("Johannes Gutenberg"), "", 2],
  ["science", msg("Invented dynamite"), msg("Alfred Nobel"), "", 2], ["science", msg("Invented the World Wide Web"), msg("Tim Berners-Lee"), "", 2], ["science", msg("Made the first battery"), msg("Alessandro Volta"), "", 2], ["science", msg("Developed a vaccine against rabies"), msg("Louis Pasteur"), "", 2],
  ["science", msg("Published the periodic table in 1869"), msg("Dmitri Mendeleev"), "", 2], ["science", msg("Put the Sun at the centre in a book of 1543"), msg("Nicolaus Copernicus"), "", 2], ["science", msg("Saw four moons of Jupiter in 1610"), msg("Galileo Galilei"), "", 2],
  ["science", msg("Tested a vaccine against smallpox in 1796"), msg("Edward Jenner"), "", 3], ["science", msg("Discovered X-rays"), msg("Wilhelm Röntgen"), "", 3], ["science", msg("Worked out heredity by growing peas"), msg("Gregor Mendel"), "", 2],
];

// Counted or measured things: the closest number wins. The third value is how far off scores nothing.
export const NUMBERS = [
  [msg("How many bones does an adult human have?"), 206, 100, 1], [msg("How many teeth are in a full adult set?"), 32, 12, 1], [msg("How many keys does a standard piano have?"), 88, 40, 1], [msg("How many small squares are on a chessboard?"), 64, 30, 1],
  [msg("How many cards are in a standard pack, without jokers?"), 52, 20, 1], [msg("How many dots are on a die in total?"), 21, 12, 1], [msg("How many letters does the Greek alphabet have?"), 24, 10, 2], [msg("How many hearts does an octopus have?"), 3, 4, 2],
  [msg("How many minutes are in a day?"), 1440, 700, 1], [msg("How many hours are in a week?"), 168, 80, 1], [msg("How tall is the Eiffel Tower, in metres?"), 330, 150, 1], [msg("How high is Mount Everest, in metres?"), 8849, 2500, 1],
  [msg("How long is a marathon, in metres?"), 42195, 6000, 1], [msg("How far away is the Moon on average, in km?"), 384400, 200000, 2], [msg("How wide is the Earth at the equator, in km?"), 12756, 6000, 2], [msg("How fast is light in empty space, in km per second?"), 299792, 150000, 2],
  [msg("How many years did the Hundred Years' War last?"), 116, 25, 2], [msg("How many strings does a concert harp have?"), 47, 25, 3], [msg("How many tiles are in a double-six domino set?"), 28, 14, 2], [msg("How many small coloured squares cover a 3×3 Rubik's cube?"), 54, 25, 1],
  [msg("How many stars are on the flag of the European Union?"), 12, 6, 1], [msg("How many states does the United States have?"), 50, 20, 1], [msg("How many states does Brazil have, without the federal district?"), 26, 14, 2], [msg("How many stripes are on the flag of the United States?"), 13, 7, 2],
  [msg("How many legs does a spider have?"), 8, 5, 1], [msg("How many pairs of ribs do most people have?"), 12, 7, 2], [msg("How many chromosomes are in a human body cell?"), 46, 24, 2], [msg("How many bones are in a giraffe's neck?"), 7, 12, 3],
  [msg("How tall is the Burj Khalifa, in metres?"), 828, 400, 2], [msg("How high is Mount Kilimanjaro, in metres?"), 5895, 2500, 3], [msg("How high is Mount Pico, in the Azores, in metres?"), 2351, 1000, 1], [msg("How long is a year on Mars, in Earth days?"), 687, 350, 3],
  [msg("How many balls are on the table when a game of snooker begins?"), 22, 11, 3], [msg("How many small squares does a sudoku grid have?"), 81, 35, 1], [msg("How many numbered sectors does a dartboard have?"), 20, 9, 2], [msg("What is the most three darts can score?"), 180, 90, 2],
  [msg("What is a perfect score in ten-pin bowling?"), 300, 150, 2], [msg("How many symphonies did Beethoven complete?"), 9, 7, 2], [msg("How many wives did Henry VIII of England have?"), 6, 4, 1], [msg("How many countries are members of the United Nations?"), 193, 80, 2],
  [msg("How many players are on the pitch when a football match begins?"), 22, 11, 1], [msg("How many seconds are in an hour?"), 3600, 1500, 1], [msg("How many black keys does a standard piano have?"), 36, 18, 3], [msg("How many cantos does The Lusiads have?"), 10, 8, 2],
];

export const STATEMENTS = [
  [msg("Venus is hotter than Mercury."), 1, 2], [msg("Bananas are berries, to a botanist."), 1, 2], [msg("Sound can't travel through empty space."), 1, 1], [msg("Lightning is hotter than the surface of the Sun."), 1, 2],
  [msg("The Great Wall of China can be seen from the Moon with the naked eye."), 0, 1], [msg("Russia has a land border with Norway."), 1, 2], [msg("Sydney is the capital of Australia."), 0, 1], [msg("A goldfish forgets everything after three seconds."), 0, 1],
  [msg("Bulls charge because the cape is red."), 0, 1], [msg("We only use a tenth of our brain."), 0, 1], [msg("Sharks are mammals."), 0, 1], [msg("Bats are blind."), 0, 1], [msg("Wild penguins live at the North Pole."), 0, 1],
  [msg("Diamonds are made of carbon."), 1, 1], [msg("Water boils at a lower temperature on a high mountain."), 1, 1], [msg("The Sun is a star."), 1, 1], [msg("The Moon makes its own light."), 0, 1], [msg("A polar bear's skin is black."), 1, 2],
  [msg("An ostrich's eye is bigger than its brain."), 1, 2], [msg("Spiders are insects."), 0, 1], [msg("Glass is made mostly from sand."), 1, 1], [msg("Part of Istanbul is in Europe and part in Asia."), 1, 1], [msg("The Nile flows north."), 1, 2],
  [msg("The shore of the Dead Sea is below sea level."), 1, 1], [msg("Blood is blue until it meets the air."), 0, 1], [msg("Snails have teeth."), 1, 2], [msg("Koalas are bears."), 0, 1], [msg("A violin has four strings."), 1, 1], [msg("A standard guitar has five strings."), 0, 1],
  [msg("Mozart was born in Vienna."), 0, 2], [msg("Zero is an even number."), 1, 1], [msg("One is a prime number."), 0, 2], [msg("Jupiter has solid ground to stand on."), 0, 2], [msg("Lisbon is farther west than Dublin."), 1, 2],
  [msg("Rome is farther north than New York."), 1, 3], [msg("Brazil is bigger than Australia."), 1, 2], [msg("Cleopatra lived closer to the Moon landing than to the building of the Great Pyramid."), 1, 3], [msg("The University of Oxford is older than the Aztec city of Tenochtitlan."), 1, 3],
  [msg("Starfish have no central brain."), 1, 2], [msg("Light is faster than sound."), 1, 1], [msg("A magnet attracts gold."), 0, 2], [msg("Water takes up more room when it freezes."), 1, 1], [msg("A baby has fewer bones than an adult."), 0, 2],
  [msg("Peanuts are nuts, to a botanist."), 0, 2], [msg("Bamboo is a grass."), 1, 2], [msg("The year 1900 was a leap year."), 0, 3], [msg("The year 2000 was a leap year."), 1, 2], [msg("Vasco da Gama reached India by land."), 0, 1],
  [msg("Dolphins breathe air."), 1, 1], [msg("Antarctica is a desert."), 1, 2], [msg("Chameleons change colour only to hide."), 0, 2], [msg("A worker honey bee usually dies after stinging a person."), 1, 2], [msg("The Mona Lisa hangs in the Louvre."), 1, 1], [msg("The Atlantic is the biggest ocean."), 0, 1],
  [msg("Napoleon was born in Corsica."), 1, 2], [msg("An octopus has blue blood."), 1, 3], [msg("Bucharest is the capital of Hungary."), 0, 1], [msg("The skin is an organ."), 1, 1],
];

// Things that belong together, for the odd one out: three from one group and one from another of its family.
export const FAMILIES = [
  [{ others: msg("The others are string instruments"), of: [msg("Violin"), msg("Cello"), msg("Guitar"), msg("Harp"), msg("Ukulele")] },
    { others: msg("The others are wind instruments"), of: [msg("Flute"), msg("Clarinet"), msg("Trumpet"), msg("Saxophone"), msg("Oboe")] },
    { others: msg("The others are percussion instruments"), of: [msg("Snare drum"), msg("Cymbals"), msg("Triangle##instrument"), msg("Xylophone"), msg("Tambourine")] }],
  [{ others: msg("The others are cheeses"), of: [msg("Brie"), msg("Gouda"), msg("Cheddar"), msg("Parmesan"), msg("Feta"), msg("Roquefort")] },
    { others: msg("The others are kinds of pasta"), of: [msg("Penne"), msg("Fusilli"), msg("Ravioli"), msg("Linguine"), msg("Farfalle"), msg("Tagliatelle")] }],
  [{ others: msg("The others are rivers"), of: [msg("Danube"), msg("Thames"), msg("Amazon"), msg("Nile"), msg("Tagus"), msg("Rhine")] },
    { others: msg("The others are mountains"), of: [msg("Everest"), msg("Mont Blanc"), msg("Aconcagua"), msg("K2"), msg("Matterhorn"), msg("Denali")] }],
  [{ others: msg("The others are planets"), of: PLANETS.slice(1).map(p => p[1]) }, { others: msg("The others are moons"), of: [msg("Titan"), msg("Europa##moon"), msg("Ganymede"), msg("Triton"), msg("Callisto"), msg("Io")] }],
  [{ others: msg("The others are metals"), of: [msg("Iron"), msg("Copper"), msg("Tin"), msg("Zinc"), msg("Nickel"), msg("Silver")] }, { others: msg("The others are gases in the air around us"), of: [msg("Oxygen"), msg("Helium"), msg("Neon"), msg("Nitrogen"), msg("Argon")] }],
  [{ others: msg("The others are trees"), of: [msg("Oak"), msg("Pine"), msg("Beech"), msg("Willow"), msg("Chestnut"), msg("Birch")] }, { others: msg("The others are flowers you'd put in a vase"), of: [msg("Rose"), msg("Tulip"), msg("Daisy"), msg("Orchid"), msg("Lily"), msg("Carnation")] }],
  [{ others: msg("The others are played with a ball"), of: [msg("Football"), msg("Tennis"), msg("Basketball"), msg("Golf"), msg("Handball")] }, { others: msg("The others aren't played with a ball"), of: [msg("Judo"), msg("Fencing"), msg("Archery"), msg("Rowing"), msg("Badminton"), msg("Ice hockey")] }],
];
export const CONTINENT_OTHERS = { eu: msg("The others are in Europe"), as: msg("The others are in Asia"), af: msg("The others are in Africa"), na: msg("The others are in North or Central America"), sa: msg("The others are in South America"), oc: msg("The others are in Oceania") };

// Players of one team in play at the start.
export const TEAMS = [
  [msg("Football"), 11, 1], [msg("Basketball"), 5, 1], [msg("Volleyball"), 6, 1], [msg("Handball"), 7, 1], [msg("Rugby union"), 15, 1], [msg("Rugby league"), 13, 3], [msg("Ice hockey"), 6, 2], [msg("Baseball"), 9, 2], [msg("Water polo"), 7, 2],
  [msg("Beach volleyball"), 2, 1], [msg("Futsal"), 5, 1], [msg("Cricket##sport"), 11, 2], [msg("Field hockey"), 11, 2], [msg("American football"), 11, 2], [msg("Netball"), 7, 3], [msg("Curling (not doubles)"), 4, 2], [msg("Polo (on grass)"), 4, 3], [msg("Australian rules football (men)"), 18, 3],
];
// Words of one sport.
export const SPORT_WORDS = [
  [msg("Shuttlecock"), msg("Badminton"), 1], [msg("Puck"), msg("Ice hockey"), 1], [msg("Foil, épée and sabre"), msg("Fencing"), 1], [msg("Bunker, birdie and bogey"), msg("Golf"), 1], [msg("Scrum and line-out"), msg("Rugby"), 1],
  [msg("Pommel horse"), msg("Gymnastics"), 1], [msg("Strike and spare"), msg("Bowling"), 1], [msg("Ippon and tatami"), msg("Judo"), 2], [msg("Peloton and sprinter"), msg("Cycling"), 1], [msg("Libero and spike"), msg("Volleyball"), 2],
  [msg("Double top and bull's-eye"), msg("Darts"), 2], [msg("Coxswain and oars"), msg("Rowing"), 2], [msg("Butterfly and backstroke"), msg("Swimming"), 1], [msg("Hammer, discus and javelin"), msg("Athletics"), 1], [msg("Home run and pitcher"), msg("Baseball"), 1],
  [msg("Slam dunk"), msg("Basketball"), 1], [msg("Touchdown and quarterback"), msg("American football"), 1], [msg("Stones and brooms"), msg("Curling"), 2], [msg("Piaffe and passage"), msg("Dressage"), 3], [msg("Wicket, over and maiden"), msg("Cricket##sport"), 3],
];

// Words in many languages. Languages that would write it the same or nearly so share a family: never two in one question.
export const LANGUAGES = {
  pt: [msg("Portuguese"), "ib"], es: [msg("Spanish"), "ib"], ca: [msg("Catalan"), "ib"], fr: [msg("French"), "fr"], it: [msg("Italian"), "it"], de: [msg("German"), "de"], nl: [msg("Dutch"), "de"], sv: [msg("Swedish"), "no"], no: [msg("Norwegian"), "no"], is: [msg("Icelandic"), "no"],
  fi: [msg("Finnish"), "fi"], et: [msg("Estonian"), "fi"], hu: [msg("Hungarian"), "hu"], pl: [msg("Polish"), "sl"], cs: [msg("Czech"), "sl"], hr: [msg("Croatian"), "sl"], ru: [msg("Russian"), "cy"], uk: [msg("Ukrainian"), "cy"], el: [msg("Greek"), "el"],
  ro: [msg("Romanian"), "ro"], tr: [msg("Turkish"), "tr"], ja: [msg("Japanese"), "ja"], zh: [msg("Chinese"), "ja"], ko: [msg("Korean"), "ko"], th: [msg("Thai"), "th"], vi: [msg("Vietnamese"), "vi"], id: [msg("Indonesian"), "id"], ar: [msg("Arabic"), "ar"],
  hi: [msg("Hindi"), "hi"], sw: [msg("Swahili"), "sw"], ga: [msg("Irish"), "ga"], cy: [msg("Welsh"), "cyw"], eu: [msg("Basque"), "eu"], lt: [msg("Lithuanian"), "ba"], lv: [msg("Latvian"), "ba"], sq: [msg("Albanian"), "sq"],
};
export const THANKS = msg("“Thank you”"), COUNTING = msg("“One, two, three”");
export const WORDS = [
  [THANKS, "gracias", "es", 1], [THANKS, "gràcies", "ca", 3], [THANKS, "merci beaucoup", "fr", 1], [THANKS, "grazie", "it", 1], [THANKS, "danke schön", "de", 1], [THANKS, "dank je wel", "nl", 2], [THANKS, "tack så mycket", "sv", 2],
  [THANKS, "tusen takk", "no", 3], [THANKS, "kiitos", "fi", 2], [THANKS, "aitäh", "et", 3], [THANKS, "köszönöm", "hu", 2], [THANKS, "dziękuję", "pl", 2], [THANKS, "děkuji", "cs", 3], [THANKS, "hvala", "hr", 3], [THANKS, "спасибо", "ru", 1], [THANKS, "дякую", "uk", 3],
  [THANKS, "ευχαριστώ", "el", 1], [THANKS, "mulțumesc", "ro", 2], [THANKS, "teşekkür ederim", "tr", 2], [THANKS, "ありがとう", "ja", 1], [THANKS, "谢谢", "zh", 2], [THANKS, "감사합니다", "ko", 2], [THANKS, "ขอบคุณ", "th", 2], [THANKS, "cảm ơn", "vi", 2],
  [THANKS, "terima kasih", "id", 3], [THANKS, "شكرا", "ar", 1], [THANKS, "धन्यवाद", "hi", 2], [THANKS, "asante", "sw", 3], [THANKS, "go raibh maith agat", "ga", 3], [THANKS, "diolch", "cy", 3], [THANKS, "eskerrik asko", "eu", 3], [THANKS, "ačiū", "lt", 3], [THANKS, "paldies", "lv", 3], [THANKS, "faleminderit", "sq", 3],
  [COUNTING, "uno, dos, tres", "es", 1], [COUNTING, "un, deux, trois", "fr", 1], [COUNTING, "uno, due, tre", "it", 1], [COUNTING, "eins, zwei, drei", "de", 1], [COUNTING, "een, twee, drie", "nl", 2], [COUNTING, "ett, två, tre", "sv", 2],
  [COUNTING, "einn, tveir, þrír", "is", 3], [COUNTING, "yksi, kaksi, kolme", "fi", 2], [COUNTING, "egy, kettő, három", "hu", 3], [COUNTING, "jeden, dwa, trzy", "pl", 2], [COUNTING, "unu, doi, trei", "ro", 2], [COUNTING, "bir, iki, üç", "tr", 2],
  [COUNTING, "ichi, ni, san", "ja", 1], [COUNTING, "satu, dua, tiga", "id", 3], [COUNTING, "moja, mbili, tatu", "sw", 3], [COUNTING, "bat, bi, hiru", "eu", 3], [COUNTING, "un, dau, tri", "cy", 3],
];

// A bit of everything: the question, the right answer and three wrong ones.
export const TRIVIA = [
  [msg("Which gas do plants take from the air to grow?"), msg("Carbon dioxide"), [msg("Oxygen"), msg("Helium"), msg("Neon")], 1],
  [msg("What do bees collect from flowers to make honey?"), msg("Nectar"), [msg("Sap"), msg("Wax"), msg("Dew")], 1],
  [msg("Which is the longest bone in the human body?"), msg("Thigh bone"), [msg("Shin bone"), msg("Spine"), msg("Upper arm bone")], 2],
  [msg("Which part of the body makes insulin?"), msg("Pancreas"), [msg("Liver"), msg("Kidneys"), msg("Stomach")], 2],
  [msg("What is the hardest natural material here?"), msg("Diamond"), [msg("Granite"), msg("Quartz"), msg("Marble")], 1],
  [msg("Which grain is sake made from?"), msg("Rice"), [msg("Barley"), msg("Wheat"), msg("Maize")], 2],
  [msg("Chocolate is made from the seeds of which plant?"), msg("Cacao tree"), [msg("Coffee plant"), msg("Carob tree"), msg("Vanilla orchid")], 1],
  [msg("Which spice comes from the crocus flower?"), msg("Saffron"), [msg("Turmeric"), msg("Paprika"), msg("Cinnamon")], 2],
  [msg("What is hummus mostly made of?"), msg("Chickpeas"), [msg("Lentils"), msg("Broad beans"), msg("Potatoes")], 1],
  [msg("Which ocean lies between Africa and Australia?"), msg("Indian Ocean"), [msg("Atlantic Ocean"), msg("Pacific Ocean"), msg("Arctic Ocean")], 1],
  [msg("Which is the largest hot desert?"), msg("Sahara"), [msg("Gobi"), msg("Kalahari"), msg("Atacama")], 1],
  [msg("Which river flows through Porto?"), msg("Douro"), [msg("Tagus"), msg("Mondego"), msg("Guadiana")], 1],
  [msg("Which river flows through Paris?"), msg("Seine"), [msg("Rhine"), msg("Loire"), msg("Rhône")], 1],
  [msg("Who was the first king of Portugal?"), msg("Afonso Henriques"), [msg("John I"), msg("Denis"), msg("Manuel I")], 1],
  [msg("Which queen ruled Egypt in Julius Caesar's time?"), msg("Cleopatra"), [msg("Nefertiti"), msg("Hatshepsut"), msg("Boudica")], 1],
  [msg("Who was the first emperor of Rome?"), msg("Augustus"), [msg("Nero"), msg("Julius Caesar"), msg("Trajan")], 2],
  [msg("Which people built Machu Picchu?"), msg("Incas"), [msg("Aztecs"), msg("Maya"), msg("Vikings")], 1],
  [msg("On which ship did Darwin sail round the world?"), msg("Beagle"), [msg("Endeavour"), msg("Victoria##ship"), msg("Mayflower")], 2],
  [msg("Who is the Greek god of the sea?"), msg("Poseidon"), [msg("Zeus"), msg("Hades"), msg("Apollo")], 1],
  [msg("In Norse myth, who owns the hammer Mjölnir?"), msg("Thor"), [msg("Odin"), msg("Loki"), msg("Freyr")], 1],
  [msg("What killed Achilles, in the legend?"), msg("An arrow in the heel"), [msg("A snake bite"), msg("Poisoned wine"), msg("A fall from a horse")], 1],
  [msg("Which note comes after sol (G) in the scale?"), msg("La (A)"), [msg("Fa (F)"), msg("Mi (E)"), msg("Do (C)")], 1],
  [msg("Which of these is the lowest singing voice?"), msg("Bass"), [msg("Tenor"), msg("Alto"), msg("Baritone")], 1],
  [msg("Which chess piece can jump over others?"), msg("Knight"), [msg("Bishop"), msg("Rook"), msg("Queen##chess")], 1],
  [msg("Mixing blue and yellow paint makes which colour?"), msg("Green"), [msg("Orange##colour"), msg("Purple"), msg("Brown")], 1],
  [msg("Which mammal lays eggs?"), msg("Platypus"), [msg("Koala"), msg("Armadillo"), msg("Otter")], 1],
  [msg("What is the fastest land animal over a short run?"), msg("Cheetah"), [msg("Lion"), msg("Greyhound"), msg("Antelope")], 1],
  [msg("How does a bat find its way in the dark?"), msg("By the echo of its calls"), [msg("By smell"), msg("By the stars"), msg("By touch")], 1],
  [msg("What is frozen carbon dioxide called?"), msg("Dry ice"), [msg("Black ice"), msg("Permafrost"), msg("Hoarfrost")], 2],
  [msg("Which instrument measures air pressure?"), msg("Barometer"), [msg("Thermometer"), msg("Hygrometer"), msg("Anemometer")], 2],
  [msg("What do we call an angle of more than 90° and less than 180°?"), msg("Obtuse"), [msg("Acute"), msg("Right"), msg("Straight")], 2],
  [msg("How many sides does a hexagon have?"), msg("Six"), [msg("Five"), msg("Seven"), msg("Eight")], 1],
  [msg("Which layer of the air protects us from ultraviolet light?"), msg("Ozone layer"), [msg("Cloud layer"), msg("Troposphere"), msg("Magnetosphere")], 2],
  [msg("Which blood cells carry oxygen?"), msg("Red blood cells"), [msg("White blood cells"), msg("Platelets"), msg("Nerve cells")], 1],
  [msg("Which country gave the United States the Statue of Liberty?"), msg("France"), [msg("Spain"), msg("Italy"), msg("Germany")], 1],
  [msg("Which language has the most native speakers?"), msg("Mandarin Chinese"), [msg("English"), msg("Spanish"), msg("Portuguese")], 2],
];
