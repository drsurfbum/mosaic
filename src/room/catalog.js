// Everything a kid can pick or earn in their room: looks, furniture and goals.
// Goals reward healthy things only (finishing on time, making real stuff, friends a grown-up
// approved). Nothing here rewards staying on longer, coming back every day, or streaks.

export const SKIN = ['#ffe3cc', '#f7cfa8', '#e5ad82', '#c98a5c', '#91603f', '#5f3c27'];
export const HAIR_COLORS = ['#2e211b', '#5b3b24', '#a86a2c', '#ecc777', '#d9582f', '#f4a7c8', '#8fb8ff', '#b9a2ff'];
export const HAIR_STYLES = [
  { id: 'bob', name: 'Bob' },
  { id: 'long', name: 'Long' },
  { id: 'pigtails', name: 'Puffs' },
  { id: 'bun', name: 'Bun' },
  { id: 'short', name: 'Short' },
  { id: 'cloud', name: 'Cloud' },
];
export const TOPS = ['#ff8fa3', '#ffc46b', '#8fd6a8', '#7cc4ff', '#b49cff', '#ffffff', '#3f3a52'];
export const BOTTOMS = ['#5566d9', '#3f3a52', '#f4a7c8', '#8fd6a8', '#ffc46b', '#ffffff'];
export const HATS = [
  { id: 'none', name: 'None' },
  { id: 'bow', name: 'Bow' },
  { id: 'beanie', name: 'Beanie' },
  { id: 'headphones', name: 'Headphones', goal: 'timing' },
  { id: 'catears', name: 'Cat ears', goal: 'friend' },
  { id: 'flowers', name: 'Flower crown', goal: 'real' },
];

export const DEFAULT_AVATAR = { skin: SKIN[1], hair: 'bob', hairColor: HAIR_COLORS[1], top: TOPS[4], bottom: BOTTOMS[0], hat: 'none' };

// fp = footprint in half-unit floor squares (wide x deep). walk = the character can walk over it.
export const FURNITURE = {
  bed: { name: 'Bed', icon: '🛏️', fp: [3, 4] },
  rug: { name: 'Rug', icon: '🟩', fp: [5, 4], walk: true },
  plant: { name: 'Plant', icon: '🪴', fp: [1, 1], goal: 'me' },
  lamp: { name: 'Lamp', icon: '💡', fp: [1, 1], goal: 'peek' },
  bookshelf: { name: 'Bookshelf', icon: '📚', fp: [3, 1], goal: 'collector' },
  beanbag: { name: 'Beanbag', icon: '🫘', fp: [2, 2], goal: 'timing' },
  fishbowl: { name: 'Fish bowl', icon: '🐠', fp: [1, 1], goal: 'friend' },
  easel: { name: 'Easel', icon: '🎨', fp: [2, 1], goal: 'real' },
  toybox: { name: 'Toy box', icon: '🧸', fp: [2, 1], goal: 'share' },
};
export const STARTER_FURNITURE = ['bed', 'rug'];
export const STARTER_PLACEMENTS = [
  { id: 'bed', i: 0, j: 0, rot: 0 },
  { id: 'rug', i: 5, j: 6, rot: 0 },
];

// how: 'auto' = the room notices by itself in this prototype; 'pretend' = needs the real app
// (friends, sharing, a grown-up), so the prototype has a "pretend" button for it.
export const GOALS = [
  { id: 'me', icon: '🙂', title: 'Hello, me!', text: 'Dress up your character.', how: 'auto' },
  { id: 'peek', icon: '🖼️', title: 'Room with a view', text: 'Walk up to a board on your wall.', how: 'auto' },
  { id: 'collector', icon: '🗂️', title: 'Collector', text: 'Make 3 boards.', how: 'auto' },
  { id: 'timing', icon: '⏰', title: 'Good timing', text: 'Say bye before your timer runs out.', how: 'auto' },
  { id: 'real', icon: '✂️', title: 'Made it for real', text: 'Your grown-up says you made something from a tile.', how: 'pretend' },
  { id: 'friend', icon: '🤝', title: 'New friend', text: 'A friend you invited joins (with grown-ups’ OK).', how: 'pretend' },
  { id: 'share', icon: '💌', title: 'Sharing is caring', text: 'Send 5 tiles to friends.', how: 'pretend' },
];

export function rewardsFor(goalId) {
  const items = Object.entries(FURNITURE).filter(([, f]) => f.goal === goalId).map(([id, f]) => ({ kind: 'furniture', id, name: f.name, icon: f.icon }));
  const hats = HATS.filter((h) => h.goal === goalId).map((h) => ({ kind: 'hat', id: h.id, name: h.name, icon: '🎀' }));
  return [...items, ...hats];
}
