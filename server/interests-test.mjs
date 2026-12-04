// Checks interests (topics a person picks for For you). `npm run test:interests`.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';
import { rankForYou } from '../src/interests.js';

const { step, report } = steps();
const app = await startApp();
const admin = app.client();
await admin.login('admin@test.local', 'admin-pass-123');
const newInvite = async () => (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
const mom = app.client();
await mom('/api/join', { method: 'POST', body: { code: await newInvite(), email: 'mom@example.com', password: 'mom-password-1', displayName: 'Mom' } });
const other = app.client();
await other('/api/join', { method: 'POST', body: { code: await newInvite(), email: 'other@example.com', password: 'other-pass-1' } });
const kid = (await mom('/api/family/kids', { method: 'POST', body: { username: 'olive', displayName: 'Olive', password: 'kid-password-1' } })).json.kid;
const kidC = app.client();
await kidC.login('olive', 'kid-password-1');

await step('a new kid has no interests yet, and the picker lists the topics they can see', async () => {
  const me = (await kidC('/api/me')).json.user;
  assert.deepEqual(me.interests, []);
  assert.equal(me.interestsChosen, false);
  const r = await kidC('/api/me/interests');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.chosen, false);
  const names = r.json.topics.map((t) => t.name);
  assert.ok(names.includes('Animals') && names.includes('Baking'));
  assert.ok(r.json.topics.every((t) => t.tiles > 0 && t.cover?.id));
});

await step('a kid picks interests; unknown topics are dropped and the change is logged', async () => {
  const r = await kidC('/api/me/interests', { method: 'POST', body: { topics: ['animals', 'Baking', 'Not a topic', 'Animals'] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.interests, ['Animals', 'Baking']);
  assert.equal(r.json.user.interestsChosen, true);
  const audit = (await mom(`/api/family/kids/${kid.id}`)).json;
  assert.deepEqual(audit.interests, ['Animals', 'Baking']);
  assert.ok(audit.activity.some((a) => a.type === 'picked interests' && a.topics.includes('Animals')));
});

await step('only the kid’s own parents can see their interests', async () => {
  assert.equal((await other(`/api/family/kids/${kid.id}`)).status, 404);
});

await step('a topic the parent hides drops out of the picks and the picker, and its tiles stay hidden', async () => {
  const f = await mom(`/api/family/kids/${kid.id}/filters`, { method: 'POST', body: { hideTopics: ['Baking'] } });
  assert.equal(f.status, 200, f.text);
  const r = await kidC('/api/me/interests');
  assert.deepEqual(r.json.interests, ['Animals']);
  assert.ok(!r.json.topics.some((t) => t.name === 'Baking'));
  const again = await kidC('/api/me/interests', { method: 'POST', body: { topics: ['Baking', 'Animals'] } });
  assert.deepEqual(again.json.interests, ['Animals']);
  const pins = (await kidC('/api/content')).json.pins;
  assert.ok(!pins.some((p) => p.category === 'Baking'));
  assert.deepEqual((await mom(`/api/family/kids/${kid.id}`)).json.interests, ['Animals']);
});

await step('skipping saves an empty list so Mosaic stops asking', async () => {
  const r = await kidC('/api/me/interests', { method: 'POST', body: { topics: [] } });
  assert.deepEqual(r.json.interests, []);
  assert.equal(r.json.chosen, true);
  assert.ok((await mom(`/api/family/kids/${kid.id}`)).json.activity.some((a) => a.type === 'cleared interests'));
});

await step('grown-ups can pick their own; signed-out people get nothing', async () => {
  const r = await mom('/api/me/interests', { method: 'POST', body: { topics: ['Space'] } });
  assert.deepEqual(r.json.interests, ['Space']);
  assert.equal((await app.client()('/api/me/interests')).status, 401);
  assert.equal((await mom('/api/me/interests', { method: 'POST', body: { topics: 'Space' } })).status, 400);
});

await step('For you puts picked topics first, taking turns, then the rest', async () => {
  const feed = [
    { id: 'a1', category: 'Art' }, { id: 's1', category: 'Space' }, { id: 'a2', category: 'Art' },
    { id: 'n1', category: 'Nature' }, { id: 's2', category: 'Space' }, { id: 'a3', category: 'Art' },
  ];
  const { mine, rest } = rankForYou(feed, ['Space', 'art']);
  assert.deepEqual(mine.map((p) => p.id), ['s1', 'a1', 's2', 'a2', 'a3']);
  assert.deepEqual(rest.map((p) => p.id), ['n1']);
  assert.deepEqual(rankForYou(feed, []).rest, feed);
});

app.server.close();
report('interests');
