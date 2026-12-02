// One-off helper: writes public/content.json with kid-friendly starter content.
// The admin page edits this same structure; run `node scripts/make-content.mjs` only to reset it.
import { writeFileSync } from 'node:fs';

const palettes = {
  Animals: [['#f3dcc0', '#9a5b2a', '#fff4e6'], ['#e3ead2', '#5d7a2f', '#f5f9ec']],
  Art: [['#f2e2cf', '#a3542c', '#fbf3ea'], ['#dde3f0', '#3b4f8f', '#f1f4fa']],
  Crafts: [['#f6dede', '#c0392b', '#fff4f4'], ['#e4e0f2', '#5b4a9e', '#f4f2fb'], ['#f8ecc8', '#c99a1e', '#fffaea']],
  Baking: [['#f3c9a0', '#b5452b', '#fff1dc'], ['#e9d3b0', '#8a5a2b', '#f8e9c9'], ['#f6d8c8', '#c2412d', '#ffe9e1']],
  Science: [['#cfe6f2', '#1f6f9c', '#eef7fb'], ['#d8ecdf', '#2f7a52', '#eff8f2']],
  Space: [['#d6dcea', '#2e3f6b', '#eef1f8'], ['#e4e0f2', '#4a3a8e', '#f4f2fb']],
  Nature: [['#dcebd2', '#3f7a2f', '#f2f8ee'], ['#cfe6f2', '#2d6f8c', '#eef7fb']],
  Garden: [['#dcebd2', '#3f7a2f', '#f2f8ee'], ['#e9f0d6', '#76902f', '#f8fbef']],
  Books: [['#efe6d8', '#8a6f4b', '#fbf6ee'], ['#f2d1d1', '#9e3b4a', '#fff0f0']],
  Games: [['#f8ecc8', '#c99a1e', '#fffaea'], ['#e4e0f2', '#5b4a9e', '#f4f2fb']],
  Sports: [['#d8ecdf', '#2f7a52', '#eff8f2'], ['#f5e1c0', '#c27a2c', '#fdf4e4']],
  'Room Ideas': [['#dfe6e9', '#46607a', '#f4f7f9'], ['#efe6d8', '#8a6f4b', '#fbf6ee']],
  Holidays: [['#f6dede', '#c0392b', '#fff4f4'], ['#dcebd2', '#2f6b3a', '#f2f8ee']],
};

// [title, topic, description]
const pinSeeds = [
  ['Paper plate jellyfish', 'Crafts', 'Paint a paper plate, then add ribbon and yarn tentacles.'],
  ['Fluffy slime (no borax)', 'Crafts', 'Glue, shaving cream and contact lens solution. Ask a grown-up to help.'],
  ['Hedgehog pinecone friends', 'Crafts', 'Pinecones, felt and googly eyes make a whole family.'],
  ['Friendship bracelet patterns', 'Crafts', 'Chevron, candy stripe and fishtail, step by step.'],
  ['Origami jumping frogs', 'Crafts', 'Fold a frog, then race it across the table.'],
  ['Painted kindness rocks', 'Art', 'Paint happy messages on rocks and hide them for others to find.'],
  ['Watercolor galaxy painting', 'Art', 'Wet paper, dark blues and purples, then splatter white stars.'],
  ['How to draw a cartoon cat', 'Art', 'Start with a bean shape and build from there.'],
  ['Chalk art sidewalk ideas', 'Art', 'Hopscotch mazes, giant flowers and 3D holes.'],
  ['Funny animal faces', 'Animals', 'Sea otters, quokkas and other animals that look like they are smiling.'],
  ['How to care for a hamster', 'Animals', 'Bedding, wheels, snacks and quiet time.'],
  ['Baby farm animals', 'Animals', 'Lambs, chicks, calves and piglets.'],
  ['Horse breeds to know', 'Animals', 'From tiny Shetland ponies to tall Clydesdales.'],
  ['Ocean animals A to Z', 'Animals', 'Angelfish to zebra shark, one for every letter.'],
  ['Rainbow cupcakes', 'Baking', 'Six colors of batter swirled into one cupcake.'],
  ['Easy banana muffins', 'Baking', 'Mash, stir, bake. A great first recipe.'],
  ['Cookie decorating ideas', 'Baking', 'Sprinkles, icing dots and candy eyes.'],
  ['Mini fruit pizzas', 'Baking', 'Sugar cookie crust, cream cheese and fresh fruit.'],
  ['No-bake energy bites', 'Baking', 'Oats, honey and chocolate chips rolled into balls.'],
  ['Baking soda volcano', 'Science', 'The classic fizzing eruption, with a little dish soap for extra foam.'],
  ['Grow your own crystals', 'Science', 'Salt or sugar crystals on a string, over a week.'],
  ['Walking water rainbow', 'Science', 'Paper towels carry colored water from cup to cup.'],
  ['Make a rain cloud in a jar', 'Science', 'Shaving cream clouds and food-coloring rain.'],
  ['Build a paper airplane that flies far', 'Science', 'Three designs and how to test them.'],
  ['Phases of the moon cookies', 'Space', 'Twist sandwich cookies to show each moon phase.'],
  ['Planets in order', 'Space', 'A simple way to remember all eight.'],
  ['Glow-in-the-dark star ceiling', 'Space', 'Map real constellations above your bed.'],
  ['Backyard bug hotel', 'Nature', 'Sticks, pinecones and bamboo make a cozy home for bugs.'],
  ['Leaf rubbing art', 'Nature', 'Crayons and paper turn fall leaves into prints.'],
  ['Bird feeder from an orange', 'Nature', 'Half an orange, string and birdseed.'],
  ['Cloud shapes guide', 'Nature', 'Cumulus, stratus and cirrus, and what they mean.'],
  ['Grow a bean in a jar', 'Garden', 'Watch roots and shoots appear in a few days.'],
  ['Fairy garden in a pot', 'Garden', 'Moss, pebbles and tiny houses.'],
  ['Easy flowers to grow', 'Garden', 'Sunflowers, marigolds and zinnias.'],
  ['Cozy reading nook', 'Room Ideas', 'Pillows, a little tent and fairy lights.'],
  ['Desk organization with cups and jars', 'Room Ideas', 'Keep pencils, markers and clips in reach.'],
  ['Photo string wall', 'Room Ideas', 'Clothespins and string for favorite pictures.'],
  ['Books about brave girls', 'Books', 'Adventures with heroines you will cheer for.'],
  ['Make a bookmark', 'Books', 'Corner bookmarks shaped like monsters and animals.'],
  ['Summer reading bingo', 'Books', 'A bingo card of book challenges.'],
  ['Board games for rainy days', 'Games', 'Games for two, four or the whole family.'],
  ['Clapping games', 'Games', 'Rhymes and patterns to learn with a friend.'],
  ['Scavenger hunt clues', 'Games', 'Printable clues for inside or outside.'],
  ['Soccer skills to practice', 'Sports', 'Toe taps, dribbling cones and juggling.'],
  ['Cartwheel step by step', 'Sports', 'How to learn a cartwheel safely.'],
  ['Hula hoop tricks', 'Sports', 'Waist, arm and leg spins.'],
  ['Snowflake paper cutting', 'Holidays', 'Fold, snip and unfold six-sided snowflakes.'],
  ['Gingerbread house tips', 'Holidays', 'Sturdy walls, icing glue and candy roofs.'],
  ['Handmade holiday cards', 'Holidays', 'Stamps, glitter and thumbprint reindeer.'],
];

const ratios = [1.5, 1.25, 1.78, 1.0, 1.4, 1.6, 1.2, 1.9, 1.33, 1.5, 1.1, 1.7];
const pins = pinSeeds.map(([title, category, description], i) => {
  const pals = palettes[category];
  return {
    id: `p${i + 1}`,
    title,
    category,
    image: '',
    palette: pals[i % pals.length],
    ratio: ratios[i % ratios.length],
    link: '',
    description,
    visible: true,
  };
});

const idOf = (title) => pins.find((p) => p.title === title).id;
const ids = (...titles) => titles.map(idOf);
const board = (id, title, category, list, places) => ({
  id, title, category, owner: 'Mosaic', pinCount: list.length, age: '', cover: list.slice(0, 3), places, visible: true, pins: list,
});

const boards = [
  board('b1', 'Rainy day crafts', 'Crafts', ids('Paper plate jellyfish', 'Hedgehog pinecone friends', 'Origami jumping frogs', 'Fluffy slime (no borax)', 'Friendship bracelet patterns', 'Make a bookmark'), ['home', 'ideas-festive']),
  board('b2', 'Kitchen science', 'Science', ids('Baking soda volcano', 'Walking water rainbow', 'Grow your own crystals', 'Make a rain cloud in a jar'), ['home', 'ideas-festive']),
  board('b3', 'Baking with a grown-up', 'Baking', ids('Rainbow cupcakes', 'Easy banana muffins', 'Mini fruit pizzas', 'No-bake energy bites', 'Cookie decorating ideas'), ['home', 'ideas-festive']),
  board('b4', 'Animals we love', 'Animals', ids('Funny animal faces', 'Baby farm animals', 'Horse breeds to know', 'Ocean animals A to Z', 'How to care for a hamster'), ['home', 'ideas-festive']),
  board('b5', 'Outside adventures', 'Nature', ids('Backyard bug hotel', 'Bird feeder from an orange', 'Leaf rubbing art', 'Cloud shapes guide', 'Chalk art sidewalk ideas'), ['ideas-festive']),
  board('b6', 'Out of this world', 'Space', ids('Phases of the moon cookies', 'Planets in order', 'Glow-in-the-dark star ceiling', 'Watercolor galaxy painting'), ['ideas-featured']),
  board('b7', 'My dream room', 'Room Ideas', ids('Cozy reading nook', 'Photo string wall', 'Desk organization with cups and jars', 'Fairy garden in a pot'), ['ideas-featured']),
  board('b8', 'Snow day fun', 'Holidays', ids('Snowflake paper cutting', 'Gingerbread house tips', 'Handmade holiday cards', 'Board games for rainy days'), ['ideas-featured']),
  board('b9', 'Get moving', 'Sports', ids('Cartwheel step by step', 'Soccer skills to practice', 'Hula hoop tricks', 'Clapping games'), ['ideas-featured']),
];

const content = {
  version: 1,
  site: {
    name: 'Mosaic',
    tagline: 'Crafts, animals, baking, science and other ideas to try, picked by grown-ups who care.',
  },
  settings: {
    showLoginPrompt: false,
    homefeedCategories: [],
    blockedWords: [],
  },
  categories: ['All', 'Animals', 'Art', 'Crafts', 'Baking', 'Science', 'Space', 'Nature', 'Garden', 'Books', 'Games', 'Sports', 'Room Ideas', 'Holidays'],
  pages: {
    home: {
      heroTitle: 'Find your next idea on Mosaic',
      heroPrimary: 'Log in',
      heroSecondary: 'I already have an account',
      heroPins: ids('Paper plate jellyfish', 'Rainbow cupcakes', 'Funny animal faces', 'Watercolor galaxy painting', 'Backyard bug hotel', 'Cozy reading nook'),
      spotlightTitle: 'Make something today',
      spotlightText: 'Ideas picked by grown-ups who care, for kids who love to create',
      spotlightSlides: [
        { title: 'Rainy day crafts', pins: 6, pin: idOf('Hedgehog pinecone friends') },
        { title: 'Kitchen science', pins: 4, pin: idOf('Baking soda volcano') },
        { title: 'Baking with a grown-up', pins: 5, pin: idOf('Rainbow cupcakes') },
      ],
      boardsTitle: 'Boards to explore',
      featuresTitle: 'Make Mosaic your own',
      featuresText: 'Save the ideas you love, make boards with friends, and share your own creations',
      features: [
        { title: 'Save your favorites', text: 'Tap save on any tile to keep it for later', button: 'Log in', pins: ids('Fluffy slime (no borax)', 'Cookie decorating ideas', 'Origami jumping frogs', 'Painted kindness rocks') },
        { title: 'Make boards together', text: 'Collect ideas with your friends on shared boards', button: 'Log in', pins: ids('Friendship bracelet patterns', 'Clapping games', 'Scavenger hunt clues') },
        { title: 'Share what you made', text: 'Add your own tiles for a grown-up to check', button: 'Log in', pins: ids('Chalk art sidewalk ideas') },
      ],
      signupTitle: 'Ready to create?',
      sections: { hero: true, spotlight: true, boards: true, features: true, signup: true },
    },
    ideas: {
      title: 'Make something today',
      text: 'Ideas picked by grown-ups who care, for kids who love to create',
      spotlight: { title: 'Kitchen science', pins: 4, pin: idOf('Walking water rainbow') },
      festiveTitle: 'Boards to explore',
      featuredTitle: 'More boards',
      newTitle: 'New tiles',
      sections: { spotlight: true, festive: true, featured: true, whatsNew: true },
    },
  },
  pins,
  boards,
};

writeFileSync(new URL('../public/content.json', import.meta.url), JSON.stringify(content, null, 2));
console.log('wrote', pins.length, 'tiles,', boards.length, 'boards');
