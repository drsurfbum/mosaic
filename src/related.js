// Which approved tiles go with which. Everything here works on tiles the server already
// approved, so "related" can never bring in anything new; it only orders what's there.
// Plain functions with no browser parts, so the server tests can run them too.

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
export const colorDistance = (a, b) => {
  const x = hexRgb(a); const y = hexRgb(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const words = (s) => new Set(String(s || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3));

// Curator boards each tile is on, worked out once per content version.
let boardIndexFor = null;
let boardIndex = new Map();
function boardsOf(content, id) {
  if (boardIndexFor !== content) {
    boardIndex = new Map();
    for (const b of content.boards || []) for (const pid of b.pins || []) {
      if (!boardIndex.has(pid)) boardIndex.set(pid, []);
      boardIndex.get(pid).push(b);
    }
    boardIndexFor = content;
  }
  return boardIndex.get(id) || [];
}
export const curatorBoardsOf = boardsOf;

export const isPick = (a, b) => (a.goesWith || []).includes(b.id) || (b.goesWith || []).includes(a.id);

// How well tile b goes with tile a. Curator picks first, then same curator board, same
// topic, similar colours, shared title words and shared tags.
export function score(content, a, b) {
  let s = 0;
  if (isPick(a, b)) s += 10;
  const ab = boardsOf(content, a.id);
  if (ab.length && boardsOf(content, b.id).some((x) => ab.includes(x))) s += 4;
  if (a.category && a.category === b.category) s += 3;
  if (a.palette?.[1] && b.palette?.[1]) s += Math.max(0, 2 - colorDistance(a.palette[1], b.palette[1]) / 60);
  const aw = words(a.title);
  for (const w of words(b.title)) if (aw.has(w)) s += 1;
  // shared tags (capped so tags don't outweigh a curator's own picks and boards)
  const at = new Set(a.tags || []);
  s += Math.min(3, (b.tags || []).filter((t) => at.has(t)).length * 1.5);
  return s;
}

// "More like this" under a tile: up to `max`, stopping once matches get weak (but always
// showing at least `min` when there are that many tiles).
export function relatedTiles(content, pins, tile, { max = 24, min = 8, strong = 2.5 } = {}) {
  return pins
    .filter((p) => p.id !== tile.id)
    .map((p) => [p, score(content, tile, p)])
    .sort((x, y) => y[1] - x[1])
    .filter(([, s], i) => i < min || s >= strong)
    .slice(0, max)
    .map(([p]) => p);
}

// Tiles that suit a whole mosaic (a kid's board or a curator board), leaving out what's on it.
export function similarToSet(content, pins, ids, { max = 24 } = {}) {
  const inSet = new Set(ids);
  const members = pins.filter((p) => inSet.has(p.id));
  if (!members.length) return [];
  return pins
    .filter((p) => !inSet.has(p.id))
    .map((p) => [p, Math.max(...members.map((m) => score(content, m, p)))])
    .filter(([, s]) => s > 0.5)
    .sort((x, y) => y[1] - x[1])
    .slice(0, max)
    .map(([p]) => p);
}

// Every tile, best match first, for laying out the canvas around a tile or a colour.
export function rankAround(content, pins, focus) {
  if (focus?.color) {
    const d = (p) => Math.min(...(p.palette || ['#888888']).map((c) => colorDistance(c, focus.color)));
    return [...pins].sort((x, y) => d(x) - d(y));
  }
  const tile = focus?.id && pins.find((p) => p.id === focus.id);
  if (!tile) return mixByTopic(pins);
  return [tile, ...pins.filter((p) => p !== tile).map((p) => [p, score(content, tile, p)]).sort((x, y) => y[1] - x[1]).map(([p]) => p)];
}

// One from each topic in turn, so nothing bunches up.
export function mixByTopic(pins) {
  const groups = new Map();
  for (const p of pins) {
    const k = p.category || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const lists = [...groups.values()];
  const out = [];
  for (let i = 0; out.length < pins.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

// Search approved tiles by words: title, topic, description and curator board names.
export function searchTiles(content, pins, q) {
  const ws = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!ws.length) return [];
  return pins
    .map((p) => {
      const title = p.title.toLowerCase();
      const rest = `${p.category} ${(p.tags || []).join(' ')} ${p.description || ''} ${boardsOf(content, p.id).map((b) => b.title).join(' ')}`.toLowerCase();
      let s = 0;
      for (const w of ws) s += title.includes(w) ? 2 : rest.includes(w) ? 1 : 0;
      return [p, s];
    })
    .filter(([, s]) => s > 0)
    .sort((x, y) => y[1] - x[1])
    .map(([p]) => p);
}

export function tilesInColor(pins, color, max = 30) {
  return rankAround(null, pins, { color }).slice(0, max);
}
