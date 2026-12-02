// Checks how "more like this", similar-to-a-mosaic, search and colour matching rank tiles.
import assert from 'node:assert/strict';
import { relatedTiles, similarToSet, searchTiles, tilesInColor, rankAround, mixByTopic, score } from '../src/related.js';

const pin = (id, category, title, color, extra = {}) => ({ id, category, title, palette: ['#eeeeee', color], ...extra });
const pins = [
  pin('a', 'Crafts', 'Glitter slime jar', '#e8a0b4', { goesWith: ['z'] }),
  pin('b', 'Crafts', 'Rainbow slime', '#e8a2b0'),
  pin('c', 'Baking', 'Pink cupcakes', '#e9a1b5'),
  pin('d', 'Animals', 'Sleepy puppy', '#7a5230'),
  pin('e', 'Crafts', 'Paper stars', '#2e6fb0'),
  pin('z', 'Animals', 'Blue whale drawing', '#2e6fb0'),
];
for (let i = 0; i < 40; i++) pins.push(pin(`x${i}`, 'Other', `Thing number ${i}`, '#123456'));
const content = { boards: [{ id: 'cb1', title: 'Sparkly things', pins: ['a', 'd'] }] };

// A curator's pick comes first, then same board, then topic and colour.
const rel = relatedTiles(content, pins, pins[0]);
assert.equal(rel[0].id, 'z', 'curator pick first');
assert.equal(rel[1].id, 'b', 'same topic + close colour + shared word next');
assert.ok(rel.findIndex((p) => p.id === 'd') < rel.findIndex((p) => p.id === 'x0'), 'same curator board beats nothing in common');
assert.ok(!rel.some((p) => p.id === 'a'), 'never itself');
assert.ok(rel.length >= 8 && rel.length <= 24, 'between the floor and the cap');
// Weak matches past the first 8 are dropped.
assert.ok(rel.slice(8).every((p) => score(content, pins[0], p) >= 2.5));
// Picks work in both directions.
assert.equal(relatedTiles(content, pins, pins[5])[0].id, 'a');

// Similar to a set leaves out what's already in it.
const sim = similarToSet(content, pins, ['a', 'b']);
assert.ok(!sim.some((p) => p.id === 'a' || p.id === 'b'));
assert.equal(sim[0].id, 'z');
assert.deepEqual(similarToSet(content, pins, ['nope']), []);

// Search: title beats topic and board name; nothing for an empty query.
const s = searchTiles(content, pins, 'slime');
assert.deepEqual(s.map((p) => p.id), ['a', 'b']);
assert.equal(searchTiles(content, pins, 'sparkly')[0].id, 'a');
assert.deepEqual(searchTiles(content, pins, '   '), []);

// Colour: closest first.
assert.equal(tilesInColor(pins, '#2e6fb0', 2).length, 2);
assert.ok(['e', 'z'].includes(tilesInColor(pins, '#2e6fb0')[0].id));

// Canvas order: the focus first, every tile once.
const around = rankAround(content, pins, { id: 'c' });
assert.equal(around[0].id, 'c');
assert.equal(new Set(around).size, pins.length);
const mixed = mixByTopic(pins);
assert.equal(mixed.length, pins.length);
assert.notEqual(mixed[0].category, mixed[1].category);

console.log('related: ok');
