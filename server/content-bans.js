// Content bans that always apply on Mosaic, for curators and kids alike.
// Unlike the admin's "Blocked words" setting, this list can't be switched off from the
// admin page: anything that matches is refused automatically, with the reason shown.
// Whatever gets past it is still checked by a person.
//
// Matching is whole-word and case-insensitive ("wine" does not match "twine", "gun" does
// not match "begun"). Words that are often innocent in kid content are left out on
// purpose (for example "shot", "pot", "high", "weed" as in garden weeds, "diet"), so a
// person reviews those instead of the filter refusing them.

export const BAN_CATEGORIES = {
  drugs: {
    label: 'drugs or smoking',
    words: [
      'drug', 'drugs', 'cocaine', 'heroin', 'meth', 'methamphetamine', 'fentanyl', 'opioid', 'opioids',
      'mdma', 'ecstasy pill', 'lsd', 'xanax', 'oxy', 'oxycodone', 'percocet', 'ketamine',
      'marijuana', 'cannabis', 'thc', 'cbd gummies', 'edibles', 'stoner', 'blunt', 'bong', 'joint rolling',
      '420', 'getting high', 'get high', 'stoned', 'tripping', 'shrooms', 'magic mushrooms', 'psychedelic',
      'vape', 'vapes', 'vaping', 'juul', 'cigarette', 'cigarettes', 'cigar', 'cigars', 'smoking', 'tobacco', 'nicotine',
      'hookah', 'snus', 'dab pen',
    ],
  },
  alcohol: {
    label: 'alcohol',
    words: [
      'alcohol', 'alcoholic', 'beer', 'beers', 'wine', 'wines', 'rosé', 'vodka', 'whiskey', 'whisky', 'bourbon',
      'tequila', 'rum', 'gin', 'prosecco', 'margarita', 'margaritas', 'mojito', 'sangria',
      'cocktail', 'cocktails', 'booze', 'boozy', 'liquor', 'hangover', 'drunk', 'tipsy', 'jello shots', 'tequila shots', 'vodka shots',
      'keg', 'kegger', 'beer pong', 'drinking game', 'drinking games', 'happy hour', 'bar crawl', 'pub crawl',
      'mimosa', 'mimosas', 'spiked', 'hard seltzer', 'white claw', 'brewery', 'winery',
    ],
  },
  eatingDisorders: {
    label: 'eating disorders or extreme dieting',
    words: [
      'anorexia', 'anorexic', 'bulimia', 'bulimic', 'proana', 'pro-ana', 'pro ana', 'promia', 'pro-mia', 'pro mia',
      'thinspo', 'thinspiration', 'bonespo', 'meanspo', 'fitspo', 'skinny goals', 'thigh gap', 'bikini bridge',
      'collarbone goals', 'purging', 'purge', 'binge and purge', 'fasting challenge', 'water fast',
      'diet pills', 'weight loss', 'lose weight', 'calorie counting', 'calorie deficit', 'laxative',
      'laxatives', 'appetite suppressant', 'flat tummy tea', 'waist trainer', 'body check', 'ed twitter',
    ],
  },
  sexual: {
    label: 'sexual content',
    words: [
      'sex', 'sexy', 'sexual', 'porn', 'porno', 'pornography', 'nsfw', 'nude', 'nudes', 'naked', 'nudity',
      'lingerie', 'thong', 'erotic', 'erotica', 'fetish', 'kink', 'kinky', 'bdsm', 'onlyfans', 'strip club',
      'stripper', 'boobs', 'busty', 'cleavage', 'seductive', 'sensual', 'hookup', 'hook up', 'dating app',
      'xxx', 'horny', 'orgasm', 'escort', 'playboy', 'twerk', 'twerking', 'thirst trap', 'boudoir',
    ],
  },
  violence: {
    label: 'violence or weapons',
    words: [
      'gun', 'guns', 'rifle', 'rifles', 'pistol', 'handgun', 'shotgun', 'ar-15', 'ammo', 'ammunition', 'firearm',
      'firearms', 'weapon', 'weapons', 'murder', 'murdered', 'kill', 'killing', 'killed', 'killer', 'gore', 'gory',
      'blood', 'bloody', 'stabbing', 'stabbed', 'shooting', 'massacre', 'beheading', 'torture', 'assault',
      'fight video', 'street fight', 'school shooting', 'bomb', 'bombing', 'terrorist', 'serial killer',
      'true crime', 'corpse', 'dead body', 'slasher', 'horror movie', 'execution', 'brass knuckles',
    ],
  },
  selfHarm: {
    label: 'self-harm',
    words: [
      'suicide', 'suicidal', 'self harm', 'self-harm', 'selfharm', 'cutting myself', 'kill myself', 'kms', 'kys',
      'want to die', 'overdose', 'noose', 'hanging myself', 'razor blade',
    ],
  },
  gambling: {
    label: 'gambling',
    words: ['gambling', 'casino', 'casinos', 'betting', 'sports betting', 'poker', 'slot machine', 'slot machines', 'lottery'],
  },
  hate: {
    label: 'hate or bullying',
    words: ['nazi', 'nazis', 'swastika', 'kkk', 'white power', 'hate speech', 'retard', 'retarded', 'kill yourself'],
  },
};

// Everyday phrases that contain a banned word but aren't about it ("bath bomb", "glue gun",
// "root beer", "nude nails"). They're taken out of the text before the bans are checked, so the
// rest of the text is still checked as usual. Austin asked (Dec 20) for the filter to stop
// holding back things it doesn't need to; curators can also approve anything held anyway.
export const INNOCENT_PHRASES = [
  // bomb
  'bath bomb', 'bath bombs', 'cocoa bomb', 'cocoa bombs', 'hot cocoa bomb', 'hot cocoa bombs', 'hot chocolate bomb',
  'hot chocolate bombs', 'chocolate bomb', 'chocolate bombs', 'seed bomb', 'seed bombs', 'glitter bomb', 'glitter bombs',
  'confetti bomb', 'confetti bombs', 'photo bomb', 'photo bombs', 'flavor bomb', 'flavour bomb',
  'bomb pop', 'bomb pops', 'yarn bomb', 'yarn bombing', 'bomb diggity', 'water balloon bomb',
  // gun, weapon, shooting, kill, blood
  'glue gun', 'glue guns', 'hot glue gun', 'water gun', 'water guns', 'squirt gun', 'squirt guns', 'nerf gun', 'nerf guns',
  'bubble gun', 'bubble guns', 'confetti gun', 'heat gun', 'staple gun', 'paint gun', 'top gun', 'finger gun', 'finger guns',
  'secret weapon', 'shooting star', 'shooting stars', 'photo shooting', 'killer whale', 'killer whales', 'kill time',
  'blood orange', 'blood oranges', 'blood moon', 'blood cell', 'blood cells', 'blood type', 'blood donation', 'blood drive',
  'blunt scissors', 'blunt cut', 'blunt bob', 'blunt bangs', 'blunt fringe', 'dead sea', 'dead end',
  // drinks that aren't alcohol
  'root beer', 'root beer float', 'root beer floats', 'ginger beer', 'butterbeer', 'butter beer', 'birch beer',
  'virgin mojito', 'virgin mojitos', 'virgin margarita', 'virgin margaritas', 'virgin pina colada', 'virgin sangria',
  'fruit cocktail', 'shrimp cocktail', 'cocktail dress', 'cocktail dresses', 'cocktail sauce', 'cocktail weenies',
  'cocktail sausages', 'cocktail party dress', 'drunken noodles', 'rum raisin ice cream',
  'wine red', 'wine colored', 'wine coloured', 'wine color', 'wine colour', 'grape juice', 'gin gin mints',
  // colours and cake styles
  'nude nails', 'nude nail', 'nude nail polish', 'nude color', 'nude colour', 'nude colored', 'nude coloured',
  'nude tone', 'nude shade', 'nude pink', 'nude heels', 'nude shoes', 'nude lip', 'nude lipstick', 'nude makeup',
  'nude palette', 'nude manicure', 'naked cake', 'naked cakes', 'naked eye', 'naked mole rat', 'naked mole rats',
  // other everyday uses
  'spiked hair', 'spiked collar', 'spiked bracelet', 'drug store', 'drugstore makeup', 'drug store makeup',
  'hook up the', 'fire poker',
];
const INNOCENT_RE = new RegExp(`(^|[^\\p{L}\\p{N}])(${[...INNOCENT_PHRASES].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s_-]*')).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'giu');
export const withoutInnocent = (text) => String(text || '').replace(INNOCENT_RE, '$1 ');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Spaces and hyphens in a phrase also match the other ("self harm" = "self-harm").
const wordRe = (w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(w).replace(/[\s-]+/g, '[\\s_-]*')}($|[^\\p{L}\\p{N}])`, 'iu');

const RULES = Object.entries(BAN_CATEGORIES).flatMap(([key, c]) => c.words.map((w) => ({ key, label: c.label, word: w, re: wordRe(w) })));

// Hashtags and run-together words ("#thinspo", "proana") are caught because "#" is not a
// letter, and the run-together spellings are in the lists.
export function checkContentBans(item = {}) {
  const text = typeof item === 'string'
    ? item
    : [item.title, item.description, item.category, item.link].filter(Boolean).join(' \n ');
  const reasons = [];
  const seen = new Set();
  const clean = withoutInnocent(text);
  for (const r of RULES) {
    if (r.re.test(clean) && !seen.has(`${r.key}:${r.word}`)) {
      seen.add(`${r.key}:${r.word}`);
      reasons.push({ category: r.key, label: r.label, word: r.word });
    }
  }
  return { blocked: reasons.length > 0, reasons };
}

// "mentions alcohol (wine), sexual content (sexy)" — for showing to a person.
export function describeBans(reasons) {
  const byLabel = new Map();
  for (const r of reasons || []) {
    if (!byLabel.has(r.label)) byLabel.set(r.label, []);
    byLabel.get(r.label).push(r.word);
  }
  return [...byLabel].map(([label, words]) => `${label} (${words.join(', ')})`).join('; ');
}
