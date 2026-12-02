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
      'mdma', 'ecstasy pill', 'lsd', 'molly', 'xanax', 'oxy', 'oxycodone', 'percocet', 'ketamine',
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
      'tequila', 'rum', 'gin', 'champagne', 'prosecco', 'margarita', 'margaritas', 'mojito', 'sangria',
      'cocktail', 'cocktails', 'booze', 'boozy', 'liquor', 'hangover', 'drunk', 'tipsy', 'shots', 'jello shots',
      'keg', 'kegger', 'beer pong', 'drinking game', 'drinking games', 'happy hour', 'bar crawl', 'pub crawl',
      'mimosa', 'mimosas', 'spiked', 'hard seltzer', 'white claw', 'brewery', 'winery',
    ],
  },
  eatingDisorders: {
    label: 'eating disorders or extreme dieting',
    words: [
      'anorexia', 'anorexic', 'bulimia', 'bulimic', 'proana', 'pro-ana', 'pro ana', 'promia', 'pro-mia', 'pro mia',
      'thinspo', 'thinspiration', 'bonespo', 'meanspo', 'fitspo', 'skinny goals', 'thigh gap', 'bikini bridge',
      'collarbone goals', 'purging', 'purge', 'binge and purge', 'fasting challenge', 'water fast', 'starving',
      'starve', 'diet pills', 'weight loss', 'lose weight', 'calorie counting', 'calorie deficit', 'laxative',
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
    words: ['gambling', 'casino', 'casinos', 'betting', 'sports betting', 'poker', 'slot machine', 'slots', 'lottery'],
  },
  hate: {
    label: 'hate or bullying',
    words: ['nazi', 'nazis', 'swastika', 'kkk', 'white power', 'hate speech', 'retard', 'retarded', 'kill yourself'],
  },
};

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
  for (const r of RULES) {
    if (r.re.test(text) && !seen.has(`${r.key}:${r.word}`)) {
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
