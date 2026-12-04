// Checks age bands and parent filters. `npm run test:filters` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const { step, report } = steps();
const app = await startApp();
const admin = app.client();
await admin.login('admin@test.local', 'admin-pass-123');
const newInvite = async () => (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
const mom = app.client();
await mom('/api/join', { method: 'POST', body: { code: await newInvite(), email: 'mom@example.com', password: 'mom-password-1', displayName: 'Mom' } });
const other = app.client();
await other('/api/join', { method: 'POST', body: { code: await newInvite(), email: 'other@example.com', password: 'other-pass-1' } });

const pinsOf = async (c) => (await c('/api/content')).json.pins;
const topicsOf = async (c) => new Set((await pinsOf(c)).map((p) => p.category));
const all = await pinsOf(admin);
const slime = all.find((p) => /slime/i.test(p.title));
const animal = all.find((p) => p.category === 'Animals');
let olive; let ollie;
const kidC = app.client();
const sibC = app.client();

await step('the admin sets what an age band hides; every band starts out hiding nothing', async () => {
  const r = await admin('/api/admin/age-bands');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.bands.map((b) => b.id), ['under9', '9-10', '11-12', '13up']);
  assert.ok(r.json.bands.every((b) => !b.hideTopics.length && !b.words.length));
  assert.ok(r.json.topics.some((t) => t.name === 'Baking' && t.tiles > 0));
  const s = await admin('/api/admin/age-bands/under9', { method: 'POST', body: { hideTopics: ['Baking'], words: ['Slime', 'slime'] } });
  assert.equal(s.status, 200, s.text);
  assert.deepEqual(s.json.band.words, ['slime']);
  assert.equal((await mom('/api/admin/age-bands')).status, 403);
  assert.equal((await admin('/api/admin/age-bands/nope', { method: 'POST', body: {} })).status, 404);
});

await step('a kid made in a band sees less; adults still see everything', async () => {
  const r = await mom('/api/family/kids', { method: 'POST', body: { username: 'olive', displayName: 'Olive', password: 'kid-password-1', band: 'under9' } });
  assert.equal(r.status, 200, r.text);
  olive = r.json.kid;
  assert.equal(olive.band, 'Under 9');
  ollie = (await mom('/api/family/kids', { method: 'POST', body: { username: 'ollie', password: 'kid-password-2', band: '13up' } })).json.kid;
  await kidC.login('olive', 'kid-password-1');
  await sibC.login('ollie', 'kid-password-2');
  const topics = await topicsOf(kidC);
  assert.ok(!topics.has('Baking'));
  assert.ok(!(await pinsOf(kidC)).some((p) => p.id === slime.id));
  assert.ok((await topicsOf(sibC)).has('Baking'));
  assert.ok((await topicsOf(mom)).has('Baking'));
  assert.ok(!(await kidC('/api/content')).json.boards.some((b) => b.category === 'Baking'));
  assert.equal((await mom('/api/family/kids', { method: 'POST', body: { username: 'x123', password: 'kid-password-3', band: 'teen' } })).status, 400);
});

await step('the parent sees what the filters hide and can override the band both ways', async () => {
  const base = `/api/family/kids/${olive.id}/filters`;
  let f = (await mom(base)).json;
  assert.equal(f.band, 'under9');
  assert.ok(f.hidden.topic >= 5 && f.hidden.word >= 1, JSON.stringify(f.hidden));
  const r = await mom(base, { method: 'POST', body: { showTopics: ['Baking'], hideTopics: ['Animals', 'Baking'], allowWords: ['slime'], words: ['hedgehog'] } });
  assert.equal(r.status, 200, r.text);
  f = r.json;
  assert.deepEqual(f.hideTopics, ['Animals']); // a topic can't be shown and hidden at once
  const topics = await topicsOf(kidC);
  assert.ok(topics.has('Baking'));
  assert.ok(!topics.has('Animals'));
  const pins = await pinsOf(kidC);
  assert.ok(pins.some((p) => p.id === slime.id));
  assert.ok(!pins.some((p) => /hedgehog/i.test(p.title)));
  assert.equal(f.updatedBy, 'Mom');
});

await step('the site-wide blocked words stay, whatever a parent allows', async () => {
  let c = (await admin('/api/admin/content')).json;
  const word = animal.title.split(' ').pop().toLowerCase();
  c.settings.blockedWords = [...(c.settings.blockedWords || []), word];
  const put = await admin('/api/admin/content', { method: 'PUT', body: c });
  assert.equal(put.status, 200);
  c = put.json;
  await mom(`/api/family/kids/${ollie.id}/filters`, { method: 'POST', body: { allowWords: [word] } });
  assert.ok(!(await pinsOf(sibC)).some((p) => p.id === animal.id));
  c.settings.blockedWords = c.settings.blockedWords.filter((w) => w !== word);
  assert.equal((await admin('/api/admin/content', { method: 'PUT', body: c })).status, 200);
  await mom(`/api/family/kids/${ollie.id}/filters`, { method: 'POST', body: { allowWords: [] } });
  assert.ok((await pinsOf(sibC)).some((p) => p.id === animal.id));
});

await step('a parent hides one tile from chosen kids; it leaves feed, saves and boards', async () => {
  const ok = await kidC(`/api/saves/${slime.id}`, { method: 'POST' });
  assert.equal(ok.status, 200, ok.text);
  const board = (await kidC('/api/my/boards', { method: 'POST', body: { title: 'Gooey', pinId: slime.id } })).json.board;
  assert.equal(board.count, 1);
  const r = await mom(`/api/family/hide-tile/${slime.id}`, { method: 'POST', body: { kids: [olive.id] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.kids.filter((k) => k.hidden).map((k) => k.id), [olive.id]);
  assert.ok(!(await pinsOf(kidC)).some((p) => p.id === slime.id));
  assert.ok((await pinsOf(sibC)).some((p) => p.id === slime.id));
  assert.equal((await kidC('/api/my/boards')).json.boards[0].count, 0);
  // can't save it again by its id
  await kidC(`/api/saves/${slime.id}`, { method: 'POST' }); // unsave (it was saved)
  assert.equal((await kidC(`/api/saves/${slime.id}`, { method: 'POST' })).status, 404);
  const f = (await mom(`/api/family/kids/${olive.id}/filters`)).json;
  assert.deepEqual(f.hiddenTiles.map((t) => t.id), [slime.id]);
  // show it again from the kid's filters
  await mom(`/api/family/kids/${olive.id}/filters`, { method: 'POST', body: { hideTiles: [] } });
  assert.ok((await pinsOf(kidC)).some((p) => p.id === slime.id));
});

await step('"all my kids" copies topics and words but keeps each kid\'s age band and hidden tiles', async () => {
  await mom(`/api/family/hide-tile/${animal.id}`, { method: 'POST', body: { kids: [ollie.id] } });
  const r = await mom(`/api/family/kids/${olive.id}/filters`, { method: 'POST', body: { band: '9-10', hideTopics: ['Sports'], showTopics: [], words: [], allowWords: [], allKids: true } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.applied, 2);
  const sib = (await mom(`/api/family/kids/${ollie.id}/filters`)).json;
  assert.equal(sib.band, '13up');
  assert.deepEqual(sib.hideTopics, ['Sports']);
  assert.deepEqual(sib.hiddenTiles.map((t) => t.id), [animal.id]);
  assert.ok(!(await topicsOf(sibC)).has('Sports'));
});

await step('only the kid\'s own parents can see or change the filters', async () => {
  assert.equal((await other(`/api/family/kids/${olive.id}/filters`)).status, 404);
  assert.equal((await other(`/api/family/kids/${olive.id}/filters`, { method: 'POST', body: { band: '' } })).status, 404);
  assert.equal((await kidC(`/api/family/kids/${olive.id}/filters`)).status, 403);
  assert.equal((await kidC(`/api/family/hide-tile/${slime.id}`, { method: 'POST', body: { kids: [] } })).status, 403);
  const o = await other(`/api/family/hide-tile/${slime.id}`, { method: 'POST', body: { kids: [olive.id] } });
  assert.equal(o.status, 200);
  assert.equal(o.json.changed, 0);
});

await step('the parent\'s activity view says which parent changed the filters', async () => {
  const audit = (await mom(`/api/family/kids/${olive.id}`)).json;
  const acts = audit.activity || audit.log || [];
  const hit = acts.find((a) => a.type === 'filters changed by parent');
  assert.ok(hit, JSON.stringify(acts.slice(0, 3)));
  assert.equal(hit.by, 'you');
});

report('content filter');
app.server.close();
