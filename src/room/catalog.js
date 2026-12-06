// Everything a kid can pick or earn in their room: looks, furniture, wall and floor styles,
// room sizes and goals. Shared by the browser and the server (the server checks that a kid
// only uses what they have unlocked), so this file must not touch the DOM.
//
// Goals reward healthy things only: making real stuff, finishing on time, things a grown-up
// says happened. Nothing here rewards staying on longer, coming back every day, or streaks.
// Every goal happens once and never runs out. Most looks are free from the start.

export const SKIN = ['#ffe3cc', '#f7cfa8', '#e5ad82', '#c98a5c', '#91603f', '#5f3c27'];
export const HAIR_COLORS = ['#2e211b', '#5b3b24', '#a86a2c', '#ecc777', '#d9582f', '#f4a7c8', '#8fb8ff', '#b9a2ff'];
// Body shapes. Saved characters from before figures existed have no `figure` and load as 'girl'.
// (avatar-soft.js also knows 'soft', an earlier body that is not offered.)
export const FIGURES = [
  { id: 'girl', name: 'Girl' },
  { id: 'boy', name: 'Boy' },
];
// `set` only groups the picker; every style fits every figure. Ids must match avatar-soft.js.
export const HAIR_STYLES = [
  { id: 'bob', name: 'Bob', set: 'girl' },
  { id: 'long', name: 'Long', set: 'girl' },
  { id: 'pigtails', name: 'Puffs', set: 'girl' },
  { id: 'bun', name: 'Bun', set: 'girl' },
  { id: 'pixie', name: 'Pixie', set: 'girl' },
  { id: 'curtain', name: 'Curtain bangs', set: 'girl' },
  { id: 'bangs', name: 'Front bangs', set: 'girl' },
  { id: 'wavy', name: 'Wavy', set: 'girl' },
  { id: 'curly', name: 'Curly', set: 'girl' },
  { id: 'shag', name: 'Shag', set: 'girl' },
  { id: 'halfup', name: 'Half up', set: 'girl' },
  { id: 'braid', name: 'Braid', set: 'girl' },
  { id: 'cloud', name: 'Cloud', set: 'girl' },
  { id: 'short', name: 'Short', set: 'boy' },
  { id: 'crop', name: 'Textured crop', set: 'boy' },
  { id: 'sweep', name: 'Side sweep', set: 'boy' },
  { id: 'slick', name: 'Slick back', set: 'boy' },
  { id: 'quiff', name: 'Quiff', set: 'boy' },
  { id: 'curlytop', name: 'Curly top', set: 'boy' },
  { id: 'flow', name: 'Flow', set: 'boy' },
  { id: 'mop', name: 'Mop top', set: 'boy' },
  { id: 'buzz', name: 'Buzz cut', set: 'boy' },
];
export const TOPS = ['#ff8fa3', '#ffc46b', '#8fd6a8', '#7cc4ff', '#b49cff', '#ffffff', '#3f3a52'];
export const BOTTOMS = ['#5566d9', '#3f3a52', '#f4a7c8', '#8fd6a8', '#ffc46b', '#ffffff'];
export const SHOES = ['#fdfdfd', '#ff8fa3', '#7cc4ff', '#ffd36b', '#3f3a52'];
export const TOP_STYLES = [
  { id: 'tee', name: 'T-shirt' },
  { id: 'hoodie', name: 'Hoodie' },
  { id: 'stripes', name: 'Stripes' },
];
export const BOTTOM_STYLES = [
  { id: 'pants', name: 'Pants' },
  { id: 'shorts', name: 'Shorts' },
  { id: 'skirt', name: 'Skirt' },
];
export const HATS = [
  { id: 'none', name: 'None' },
  { id: 'bow', name: 'Bow' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'catears', name: 'Cat ears' },
  { id: 'cap', name: 'Cap', goal: 'first' },
  { id: 'headphones', name: 'Headphones', goal: 'timing' },
  { id: 'sunhat', name: 'Sun hat', goal: 'explorer' },
  { id: 'flowers', name: 'Flower crown', goal: 'real' },
  { id: 'bunny', name: 'Bunny ears', goal: 'kitchen' },
];
export const GLASSES = [
  { id: 'none', name: 'None' },
  { id: 'round', name: 'Round' },
  { id: 'star', name: 'Stars', goal: 'me' },
  { id: 'heart', name: 'Hearts', goal: 'interests' },
  { id: 'sun', name: 'Sunglasses', goal: 'outside' },
];
export const BACKS = [
  { id: 'none', name: 'None' },
  { id: 'backpack', name: 'Backpack', goal: 'collector' },
  { id: 'cape', name: 'Cape', goal: 'bigcollector' },
  { id: 'wings', name: 'Wings', goal: 'gift' },
];

// Each look option a kid can pick, by avatar field.
export const LOOK = {
  skin: SKIN.map((id) => ({ id })),
  hairColor: HAIR_COLORS.map((id) => ({ id })),
  top: TOPS.map((id) => ({ id })),
  bottom: BOTTOMS.map((id) => ({ id })),
  shoes: SHOES.map((id) => ({ id })),
  figure: FIGURES,
  hair: HAIR_STYLES,
  topStyle: TOP_STYLES,
  bottomStyle: BOTTOM_STYLES,
  hat: HATS,
  glasses: GLASSES,
  back: BACKS,
};

export const DEFAULT_AVATAR = {
  figure: 'girl', skin: SKIN[1], hair: 'bob', hairColor: HAIR_COLORS[1], top: TOPS[4], topStyle: 'tee',
  bottom: BOTTOMS[0], bottomStyle: 'pants', shoes: SHOES[0], hat: 'none', glasses: 'none', back: 'none',
};

// fp = footprint in half-unit floor squares (wide x deep). walk = the character can walk over it.
export const FURNITURE = {
  bed: { name: 'Bed', icon: '🛏️', fp: [3, 4] },
  rug: { name: 'Rug', icon: '🟩', fp: [5, 4], walk: true },
  desk: { name: 'Desk', icon: '🗒️', fp: [3, 2] },
  chair: { name: 'Chair', icon: '🪑', fp: [2, 2] },
  nightstand: { name: 'Night table', icon: '🕯️', fp: [2, 2] },
  cushion: { name: 'Floor cushion', icon: '🟣', fp: [2, 2] },
  teddy: { name: 'Teddy bear', icon: '🧸', fp: [1, 1] },
  fishbowl: { name: 'Fish bowl', icon: '🐠', fp: [1, 1] },
  plant: { name: 'Plant', icon: '🪴', fp: [1, 1], goal: 'me' },
  lamp: { name: 'Lamp', icon: '💡', fp: [1, 1], goal: 'peek' },
  globe: { name: 'Globe', icon: '🌍', fp: [1, 1], goal: 'first' },
  bookshelf: { name: 'Bookshelf', icon: '📚', fp: [3, 1], goal: 'collector' },
  sofa: { name: 'Sofa', icon: '🛋️', fp: [4, 2], goal: 'bigcollector' },
  cactus: { name: 'Cactus', icon: '🌵', fp: [1, 1], goal: 'interests' },
  telescope: { name: 'Telescope', icon: '🔭', fp: [2, 2], goal: 'explorer' },
  beanbag: { name: 'Beanbag', icon: '🫘', fp: [2, 2], goal: 'timing' },
  easel: { name: 'Easel', icon: '🎨', fp: [2, 1], goal: 'real' },
  catbed: { name: 'Cat and cat bed', icon: '🐱', fp: [2, 2], goal: 'kitchen' },
  tent: { name: 'Play tent', icon: '⛺', fp: [3, 3], goal: 'outside' },
  toybox: { name: 'Toy box', icon: '🎁', fp: [2, 1], goal: 'gift' },
};
export const STARTER_PLACEMENTS = [
  { id: 'bed', i: 0, j: 0, rot: 0 },
  { id: 'rug', i: 5, j: 6, rot: 0 },
  { id: 'nightstand', i: 3, j: 0, rot: 0 },
];

// Wall and floor looks. `goal` = earned, otherwise free.
export const WALLS = [
  { id: 'cream', name: 'Cream', paper: '#fff4e8', dot: 'rgba(190,160,255,0.35)', low: '#eadfff', rail: '#c3adff' },
  { id: 'lilac', name: 'Lilac', paper: '#f1e9ff', dot: 'rgba(255,255,255,0.8)', low: '#ddd0ff', rail: '#a98cff' },
  { id: 'mint', name: 'Mint', paper: '#e7f8ee', dot: 'rgba(120,200,160,0.35)', low: '#cdeedd', rail: '#7fcfa3' },
  { id: 'peach', name: 'Peach', paper: '#ffece3', dot: 'rgba(255,150,130,0.3)', low: '#ffd8c8', rail: '#ff9f86' },
  { id: 'sky', name: 'Sky blue', paper: '#e6f2ff', dot: 'rgba(255,255,255,0.9)', low: '#cfe3ff', rail: '#86b6ff', goal: 'peek' },
];
export const FLOORS = [
  { id: 'honey', name: 'Honey wood', tones: ['#f0c79b', '#ebbd8e', '#f3cfa6', '#e8b887'] },
  { id: 'pale', name: 'Pale wood', tones: ['#f7e6cf', '#f2dcc1', '#faebd7', '#efd6b8'] },
  { id: 'rose', name: 'Rose wood', tones: ['#f2c1b6', '#eeb6aa', '#f5cbc1', '#e9ad9f'] },
];

// The room grows as the kid makes mosaics (boards with at least TILES_TO_COUNT tiles).
// It grows toward the front, so the back-left corner and the furniture never move, and it
// never shrinks again.
export const TILES_TO_COUNT = 3;
export const ROOM_SIZES = [
  { name: 'Cozy room', mosaics: 0, w: 7, d: 7 },
  { name: 'Bigger room', mosaics: 4, w: 9.5, d: 9 },
  { name: 'Big room', mosaics: 7, w: 11.5, d: 9 },
  { name: 'Loft', mosaics: 10, w: 12, d: 11.5 },
];
export function sizeForMosaics(n) {
  let k = 0;
  ROOM_SIZES.forEach((s, i) => { if (n >= s.mosaics) k = i; });
  return k;
}
// Where boards hang on a room of this size. side = which way the character steps so it
// doesn't block the board. Back wall runs along x at z = -3.5, left wall along z at x = -3.5.
export const ORIGIN = -3.5;
export function wallSlots(size) {
  const { w, d } = ROOM_SIZES[size] || ROOM_SIZES[0];
  const slots = [];
  const nb = Math.floor((w - 2.6) / 2.2 + 1e-6) + 1;
  const bx0 = ORIGIN + w / 2 - ((nb - 1) * 2.2) / 2;
  for (let k = 0; k < nb; k++) slots.push({ wall: 'back', x: bx0 + k * 2.2, z: ORIGIN, side: k === nb - 1 ? -1 : 1 });
  // the first one sits clear of the back wall's boards; the cozy room keeps its old spots
  const gap = size ? 2.3 : 2.6;
  const nl = Math.floor((d - 4.4) / gap + 1e-6) + 1;
  for (let k = 0; k < nl; k++) slots.push({ wall: 'left', x: ORIGIN, z: ORIGIN + 2.25 + k * gap, side: k === nl - 1 ? -1 : 1 });
  return slots;
}

// how: 'app' = the app sees it by itself; 'grownup' = a grown-up says it happened (the kid
// can tap "Tell my grown-up"). Friend goals come back once Mosaic has friends.
export const GOALS = [
  { id: 'me', icon: '🙂', title: 'Hello, me!', text: 'Dress up your character.', how: 'app' },
  { id: 'peek', icon: '🖼️', title: 'Room with a view', text: 'Walk up to a board on your wall.', how: 'app' },
  { id: 'first', icon: '🌱', title: 'First mosaic', text: `Make a mosaic with ${TILES_TO_COUNT} tiles.`, how: 'app' },
  { id: 'collector', icon: '🗂️', title: 'Collector', text: 'Have 3 mosaics.', how: 'app' },
  { id: 'bigcollector', icon: '🏛️', title: 'Big collector', text: 'Have 6 mosaics.', how: 'app' },
  { id: 'interests', icon: '💜', title: 'Know what I like', text: 'Pick the things you like in Me.', how: 'app' },
  { id: 'explorer', icon: '🧭', title: 'Explorer', text: 'Save tiles from 5 different topics.', how: 'app' },
  { id: 'timing', icon: '⏰', title: 'Good timing', text: 'Say bye before your timer runs out.', how: 'app' },
  { id: 'real', icon: '✂️', title: 'Made it for real', text: 'Make something from a tile.', how: 'grownup' },
  { id: 'kitchen', icon: '🧁', title: 'Kitchen helper', text: 'Cook or bake something from a tile.', how: 'grownup' },
  { id: 'outside', icon: '🌳', title: 'Outside adventure', text: 'Try an outdoor idea from a tile.', how: 'grownup' },
  { id: 'gift', icon: '💝', title: 'Made it for someone', text: 'Make a gift for someone.', how: 'grownup' },
];
export const GOAL_IDS = new Set(GOALS.map((g) => g.id));

export function rewardsFor(goalId) {
  const out = [];
  for (const [id, f] of Object.entries(FURNITURE)) if (f.goal === goalId) out.push({ kind: 'furniture', id, name: f.name, icon: f.icon });
  const looks = [['hat', HATS, '🎀'], ['glasses', GLASSES, '👓'], ['back', BACKS, '🎒']];
  for (const [kind, list, icon] of looks) for (const x of list) if (x.goal === goalId) out.push({ kind, id: x.id, name: x.name, icon });
  for (const w of WALLS) if (w.goal === goalId) out.push({ kind: 'wall', id: w.id, name: `${w.name} walls`, icon: '🎨' });
  for (const f of FLOORS) if (f.goal === goalId) out.push({ kind: 'floor', id: f.id, name: `${f.name} floor`, icon: '🪵' });
  return out;
}

// Is this option open to someone who has earned these goals?
export const unlocked = (item, earned) => !item?.goal || earned.includes(item.goal);
