// One-off helper: writes public/content.json with neutral sample content.
// The admin page edits this same structure; run `node scripts/make-content.mjs` only to reset it.
import { writeFileSync } from 'node:fs';

const palettes = {
  Food: [['#f3c9a0', '#b5452b', '#fff1dc'], ['#e9d3b0', '#8a5a2b', '#f8e9c9'], ['#f6d8c8', '#c2412d', '#ffe9e1'], ['#dfe7c6', '#5c7a2d', '#f4f8e6']],
  Beauty: [['#f2d1d1', '#9e3b4a', '#fff0f0'], ['#e8cdbf', '#7b3f2e', '#f9e6dc'], ['#efd6e4', '#8b3a6b', '#fbeef6']],
  Home: [['#dfe6e9', '#46607a', '#f4f7f9'], ['#efe6d8', '#8a6f4b', '#fbf6ee'], ['#d9e4d6', '#4f6b48', '#f1f6ef']],
  Fashion: [['#e3dcd2', '#3d3a36', '#f7f3ee'], ['#f0d6c6', '#b24a2a', '#fbeee6'], ['#d6dcea', '#2e3f6b', '#eef1f8']],
  Travel: [['#cfe6f2', '#1f6f9c', '#eef7fb'], ['#f5e1c0', '#c27a2c', '#fdf4e4'], ['#d8ecdf', '#2f7a52', '#eff8f2']],
  Crafts: [['#f6dede', '#c0392b', '#fff4f4'], ['#e4e0f2', '#5b4a9e', '#f4f2fb'], ['#f8ecc8', '#c99a1e', '#fffaea']],
  Garden: [['#dcebd2', '#3f7a2f', '#f2f8ee'], ['#e9f0d6', '#76902f', '#f8fbef']],
  Art: [['#f2e2cf', '#a3542c', '#fbf3ea'], ['#dde3f0', '#3b4f8f', '#f1f4fa']],
};

const pinSeeds = [
  ['Sparkling cranberry spritz', 'Food'], ['Cozy reading nook ideas', 'Home'], ['Winter layering outfit', 'Fashion'],
  ['Brown butter sugar cookies', 'Food'], ['Soft glam evening look', 'Beauty'], ['Paper star garland DIY', 'Crafts'],
  ['Mountain cabin weekend', 'Travel'], ['Herb windowsill garden', 'Garden'], ['Citrus and rosemary tart', 'Food'],
  ['Minimal gallery wall', 'Art'], ['Velvet hair bow styles', 'Beauty'], ['Warm neutral living room', 'Home'],
  ['Roasted veggie grain bowl', 'Food'], ['Knit scarf pattern', 'Crafts'], ['Coastal town itinerary', 'Travel'],
  ['Red lip classic', 'Beauty'], ['Wool coat street style', 'Fashion'], ['Holiday table setting', 'Home'],
  ['Gingerbread house tips', 'Food'], ['Watercolor botanicals', 'Art'], ['Indoor plant shelf', 'Garden'],
  ['Pleated skirt outfit', 'Fashion'], ['Snowy village lights', 'Travel'], ['Pomegranate salad', 'Food'],
  ['Clay ornament ideas', 'Crafts'], ['Glossy nail colors', 'Beauty'], ['Bedroom refresh on a budget', 'Home'],
  ['Hot cocoa bar', 'Food'], ['Abstract color study', 'Art'], ['Weekend market haul', 'Fashion'],
  ['Wreath of dried oranges', 'Crafts'], ['Lakeside sunrise hike', 'Travel'], ['Cheese board basics', 'Food'],
  ['Winter skin routine', 'Beauty'], ['Entryway organization', 'Home'], ['Succulent arrangement', 'Garden'],
  ['Cinnamon swirl buns', 'Food'], ['Monochrome knit set', 'Fashion'], ['Linocut prints', 'Art'],
  ['Candlelit dinner ideas', 'Home'], ['Braided updo tutorial', 'Beauty'], ['Holiday mocktail trio', 'Food'],
];

const ratios = [1.5, 1.25, 1.78, 1.0, 1.4, 1.6, 1.2, 1.9, 1.33, 1.5, 1.1, 1.7];
const pins = pinSeeds.map(([title, category], i) => {
  const pals = palettes[category];
  return {
    id: `p${i + 1}`,
    title,
    category,
    image: '',
    palette: pals[i % pals.length],
    ratio: ratios[i % ratios.length],
    link: '',
    description: `A sample idea about ${title.toLowerCase()}. Replace this from the admin page.`,
    visible: true,
  };
});

const byCat = (c) => pins.filter((p) => p.category === c).map((p) => p.id);
const board = (id, title, category, owner, count, age, cover, places) => ({ id, title, category, owner, pinCount: count, age, cover, places, visible: true });

const boards = [
  board('b1', 'Holiday mocktails everyone will love', 'Food', 'Food', 65, '2mo', ['p42', 'p1', 'p28'], ['home', 'ideas-festive']),
  board('b2', 'Cookies to bake this holiday season', 'Food', 'Food', 59, '1mo', ['p4', 'p19', 'p37'], ['home', 'ideas-festive']),
  board('b3', 'Easy appetizers and snacks for holiday hosting', 'Food', 'Food', 65, '1mo', ['p33', 'p24', 'p13'], ['home', 'ideas-festive']),
  board('b4', 'Sleek holiday hair and makeup inspo', 'Beauty', 'Beauty', 66, '2mo', ['p5', 'p16', 'p11'], ['home', 'ideas-festive']),
  board('b5', 'The cozy guide to winter dressing', 'Fashion', 'Style', 65, '2mo', ['p3', 'p17', 'p38'], ['ideas-festive']),
  board('b6', 'Kitchen helpers under $50', 'Home', 'Editors', 65, '3d', ['p40', 'p18', 'p35'], ['ideas-featured']),
  board('b7', 'Gifts for her on sale', 'Fashion', 'Editors', 85, '3h', ['p22', 'p26', 'p30'], ['ideas-featured']),
  board('b8', 'Everything people are saving this year', 'Fashion', 'Editors', 72, '3h', ['p17', 'p2', 'p12'], ['ideas-featured']),
  board('b9', 'Original and affordable gifts for hosts', 'Home', 'Editors', 47, '4h', ['p31', 'p25', 'p6'], ['ideas-featured']),
  board('b10', 'Gifts for him on sale', 'Fashion', 'Editors', 82, '1d', ['p29', 'p39', 'p10'], ['ideas-featured']),
];

const content = {
  version: 1,
  site: {
    name: 'Mosaic',
    tagline: 'Discover recipes, home ideas, style inspiration and other ideas to try.',
  },
  settings: {
    showLoginPrompt: true,
    homefeedCategories: [],
    blockedWords: [],
    adminPassword: 'admin',
  },
  categories: ['All', 'Art', 'Womens Fashion', 'Beauty', 'Home Decor', 'Food And Drink', 'Quotes', 'Diy And Crafts', 'Animals', 'Design', 'Weddings', 'Travel', 'Mens Fashion', 'Tattoos'],
  pages: {
    home: {
      heroTitle: 'Create the life you love on Mosaic',
      heroPrimary: 'Join Mosaic for free',
      heroSecondary: 'I already have an account',
      heroPins: ['p18', 'p17', 'p12', 'p6', 'p37', 'p42'],
      spotlightTitle: 'Make holiday magic happen',
      spotlightText: 'Discover handpicked inspiration for an extra special season',
      spotlightSlides: [
        { title: 'Holiday party looks', pins: 17, pin: 'p5' },
        { title: 'Cookie season', pins: 32, pin: 'p4' },
        { title: 'DIY decorations', pins: 24, pin: 'p6' },
      ],
      boardsTitle: 'More festive finds',
      featuresTitle: 'Bring your favorite ideas to life',
      featuresText: 'With Mosaic, you can unlock tools that spark your creativity and help you find more inspiration',
      features: [
        { title: 'Glow all season long', text: 'Search by skin tone to find beauty ideas made for you', button: 'Join Mosaic', pins: ['p16', 'p5', 'p26', 'p34'] },
        { title: 'Make a shared wishlist', text: 'Try group boards to share wishlists with others', button: 'Join Mosaic', pins: ['p42', 'p31', 'p22'] },
        { title: 'Unwrap more holiday looks', text: 'Search within an image to find festive looks you’ll love', button: 'Join Mosaic', pins: ['p17'] },
      ],
      signupTitle: 'Sign up to get your ideas',
      sections: { hero: true, spotlight: true, boards: true, features: true, signup: true },
    },
    ideas: {
      title: 'Make holiday magic happen',
      text: 'Discover handpicked inspiration for an extra special season',
      spotlight: { title: 'Holiday hosting', pins: 26, pin: 'p18' },
      festiveTitle: 'More festive finds',
      featuredTitle: 'Explore featured boards',
      newTitle: 'What’s new',
      sections: { spotlight: true, festive: true, featured: true, whatsNew: true },
    },
    shopping: {
      title: 'Get shopping inspiration',
      collections: [
        { kicker: 'Polished finds for less', title: 'Gifts for her on sale', pin: 'p22' },
        { kicker: 'Current picks, now marked down', title: 'Trending fashion gifts on sale', pin: 'p17' },
        { kicker: 'Pantry picks and kitchen gems', title: 'Foodie finds on sale this week', pin: 'p33' },
      ],
      trendsTitle: 'Shop trends',
      trends: [
        { title: 'Party Dress', pin: 'p3' }, { title: 'Wool Coats', pin: 'p17' }, { title: 'Knit Sets', pin: 'p38' },
        { title: 'Table Linens', pin: 'p18' }, { title: 'Red Lipstick', pin: 'p16' }, { title: 'Candle Holders', pin: 'p40' },
        { title: 'Formal Looks', pin: 'p22' }, { title: 'Plate Wall', pin: 'p10' },
      ],
      exploreTitle: 'Explore what people are shopping',
      interestsTitle: 'Shop your interests',
      interests: [
        { title: 'Home', pin: 'p12' }, { title: 'Beauty', pin: 'p26' }, { title: 'Fashion', pin: 'p30' },
        { title: 'Kitchen', pin: 'p33' }, { title: 'Garden', pin: 'p21' },
      ],
      sections: { collections: true, trends: true, explore: true, interests: true },
    },
  },
  pins,
  boards,
};

writeFileSync(new URL('../public/content.json', import.meta.url), JSON.stringify(content, null, 2));
console.log('wrote', pins.length, 'pins,', boards.length, 'boards');
