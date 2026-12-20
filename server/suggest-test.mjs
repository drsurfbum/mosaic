// Checks caption and tag ideas for curators. `npm run test:suggest`.
// The picture helper is replaced by a fake Claude client, so no key or network is needed.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp, steps } from './test/harness.mjs';
import { createSuggester, tagsFromWords } from './suggest.js';
import { rankForYou } from '../src/interests.js';
import { searchTiles, score } from '../src/related.js';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5e0b6c30000000049454e44ae426082', 'hex');
const { step, report } = steps();

// A fake Claude: answers with whatever the test sets next, and remembers what it was sent.
let answer = null;
const sent = [];
const fakeClient = { beta: { messages: { create: async (req) => { sent.push(req); if (answer instanceof Error) throw answer; return answer; } } } };
const reply = (o) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ok: true, concern: '', title: '', caption: '', topic: '', tags: [], ...o }) }] });

// The app's uploads folder is only known once it starts, so the suggester is made lazily.
let real = null;
const suggester = { enabled: true, suggest: (...a) => real.suggest(...a) };
const app = await startApp({ suggester });
real = createSuggester({ client: fakeClient, uploadsDir: path.join(app.dataDir, 'uploads') });

const admin = app.client();
await admin.login('admin@test.local', 'admin-pass-123');
const up = await admin('/api/uploads', { method: 'POST', raw: Buffer.concat([png, Buffer.from('#jelly')]) });
const image = up.json.url;

await step('only curators can ask for ideas', async () => {
  const anon = app.client();
  assert.equal((await anon('/api/curator/suggest', { method: 'POST', body: { image } })).status, 401);
});

await step('the helper looks at the picture and suggests a title, caption, topic and tags', async () => {
  answer = reply({ title: 'Paper plate jellyfish', caption: 'Make a wiggly jellyfish from a paper plate and ribbons! 🪼', topic: 'arts & crafts', tags: ['Ocean', 'paper plate crafts', 'jellyfish'] });
  const info = (await admin('/api/curator/overview')).json;
  const topic = info.topics.find((t) => /craft/i.test(t)) || info.topics[0];
  answer = reply({ title: 'Paper plate jellyfish', caption: 'Make a wiggly jellyfish from a paper plate and ribbons! 🪼', topic: topic.toUpperCase(), tags: ['Ocean', 'paper plate crafts', 'jellyfish'] });
  const r = await admin('/api/curator/suggest', { method: 'POST', body: { image, title: 'IMG_2231', description: '' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.ai, true);
  assert.equal(r.json.title, 'Paper plate jellyfish');
  assert.match(r.json.caption, /jellyfish/);
  assert.equal(r.json.topic, topic, 'topic comes back spelled the way Mosaic spells it');
  assert.deepEqual(r.json.tags.map((t) => t.tag), ['ocean', 'paper plate crafts', 'jellyfish']);
  const req = sent.at(-1);
  assert.equal(req.messages[0].content[0].type, 'image');
  assert.match(req.messages[0].content[1].text, new RegExp(topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'the topic list is sent');
  assert.match(req.system, /8 to 13/);
  assert.equal(req.output_config.format.type, 'json_schema');
});

await step('nothing is saved: the tile only changes when the curator adds it', async () => {
  const before = (await admin('/api/curator/tiles?who=all')).json.tiles.length;
  answer = reply({ title: 'Slime jar', caption: 'Squish it!', tags: ['slime'] });
  await admin('/api/curator/suggest', { method: 'POST', body: { image } });
  assert.equal((await admin('/api/curator/tiles?who=all')).json.tiles.length, before);
});

await step('ideas that break the word rules are left out', async () => {
  answer = reply({ title: 'Wine glass candle', caption: 'A cozy candle in a wine glass.', tags: ['candles', 'beer', 'cozy'] });
  const r = await admin('/api/curator/suggest', { method: 'POST', body: { image } });
  assert.equal(r.json.title, '');
  assert.equal(r.json.caption, '');
  assert.deepEqual(r.json.tags.map((t) => t.tag), ['candles', 'cozy']);
  assert.ok(r.json.left.includes('title') && r.json.left.includes('caption') && r.json.left.includes('a tag'));
});

await step('a picture the helper worries about still gets ideas, with the worry shown', async () => {
  answer = reply({ ok: false, concern: 'Shows a glass of wine.', title: 'Party table', caption: 'A party table all set', tags: ['party'] });
  const r = await admin('/api/curator/suggest', { method: 'POST', body: { image } });
  assert.equal(r.json.ok, false);
  assert.equal(r.json.concern, 'Shows a glass of wine.');
  assert.equal(r.json.title, 'Party table');
  assert.equal(r.json.caption, 'A party table all set');
  assert.ok(r.json.tags.some((t) => t.tag === 'party'));
  answer = { stop_reason: 'refusal', content: [] };
  const r2 = await admin('/api/curator/suggest', { method: 'POST', body: { image } });
  assert.equal(r2.json.ok, false);
});

await step('if the helper fails, the curator is told and tag ideas still come from the words', async () => {
  answer = new Error('overloaded');
  const r = await admin('/api/curator/suggest', { method: 'POST', body: { image, title: 'Baking jellyfish cookies' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.ai, false);
  assert.match(r.json.note, /try again/i);
  assert.ok(r.json.tags.some((t) => t.tag === 'baking'), 'Baking is a topic');
});

await step('tags are saved on new and edited tiles, and checked like the rest of the words', async () => {
  const info = (await admin('/api/curator/overview')).json;
  const topic = info.topics[0];
  let r = await admin('/api/curator/tiles', { method: 'POST', body: { tiles: [{ title: 'Jelly', category: topic, image, tags: ['Ocean', 'ocean', '#Jellyfish', 'far too many words here'] }] } });
  assert.equal(r.json.added, 1, r.text);
  const tile = r.json.results[0].tile;
  assert.deepEqual(tile.tags, ['ocean', 'jellyfish']);
  r = await admin(`/api/curator/tiles/${tile.id}`, { method: 'PATCH', body: { tags: ['beach'] } });
  assert.deepEqual(r.json.tile.tags, ['beach']);
  r = await admin(`/api/curator/tiles/${tile.id}`, { method: 'PATCH', body: { tags: ['vodka'] } });
  assert.equal(r.status, 422);
  r = await admin(`/api/curator/tiles/${tile.id}`, { method: 'PATCH', body: { tags: [] } });
  assert.deepEqual(r.json.tile.tags, []);
  r = await admin('/api/curator/tiles', { method: 'POST', body: { tiles: [{ title: 'Fun', category: topic, image, tags: ['beer'] }] } });
  assert.equal(r.json.added, 0);
  assert.ok((await admin('/api/curator/overview')).json.tags.includes('ocean') === false, 'cleared tags drop out of the list');
});

await step('kids get tags with tiles, and a tag that names a topic counts for For you', async () => {
  const feed = [
    { id: 'a', category: 'Science', tags: ['slime'] },
    { id: 'b', category: 'Slime', tags: [] },
    { id: 'c', category: 'Baking', tags: [] },
  ];
  const { mine, rest } = rankForYou(feed, ['Slime']);
  assert.deepEqual(mine.map((p) => p.id), ['a', 'b']);
  assert.deepEqual(rest.map((p) => p.id), ['c']);
  const content = { boards: [] };
  const pins = [{ id: 'x', title: 'Jar', category: 'Science', tags: ['glow slime'] }, { id: 'y', title: 'Cake', category: 'Baking' }];
  assert.deepEqual(searchTiles(content, pins, 'glow').map((p) => p.id), ['x']);
  assert.ok(score(content, { id: 1, title: 'a', tags: ['ocean'] }, { id: 2, title: 'b', tags: ['ocean'] }) > score(content, { id: 1, title: 'a' }, { id: 2, title: 'b' }));
});

await step('with no helper switched on, tag ideas still come from matching words', async () => {
  const off = await startApp({ suggester: { enabled: false } });
  const a = off.client();
  await a.login('admin@test.local', 'admin-pass-123');
  const r = await a('/api/curator/suggest', { method: 'POST', body: { title: 'Puppy dog treats', description: 'Bake these for the animals you love' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.off, true);
  assert.equal(r.json.ai, false);
  assert.ok(r.json.tags.length > 0);
  assert.equal((await a('/api/curator/overview')).json.suggest, false);
  off.server.close();
  assert.deepEqual(tagsFromWords('Rainbow cupcakes for a party', ['cupcake', 'party', 'rainbows', 'slime']), ['cupcake', 'party', 'rainbows']);
});

await step('without a stored picture the helper does not run', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mosaic-sg-'));
  mkdirSync(path.join(dir, 'u'));
  const s = createSuggester({ client: fakeClient, uploadsDir: path.join(dir, 'u') });
  const n = sent.length;
  assert.equal((await s.suggest('https://example.com/x.png')).checked, false);
  assert.equal((await s.suggest(`/uploads/${'a'.repeat(32)}.png`)).checked, false);
  assert.equal(sent.length, n);
});

app.server.close();
report('suggestion');
