// Checks kids' screen time limits. `npm run test:time` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const app = await startApp();
const { step, report } = steps();
let now = Date.now();
app.screenTime.now = () => now;
const pass = (min) => { now += min * 60e3; };
// The kid's page checks in every 30 seconds; this walks the clock forward that way.
async function use(c, minutes) {
  let last;
  for (let i = 0; i < minutes * 2; i += 1) { now += 30e3; last = await c('/api/time/beat', { method: 'POST' }); }
  return last;
}

const admin = app.client();
const parent = app.client();
const kid = app.client();
const kidTab2 = app.client();
let kidId = '';
let picture = '';

await step('set up a family', async () => {
  await admin.login('admin@test.local', 'admin-pass-123');
  const code = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  assert.equal((await parent('/api/join', { method: 'POST', body: { code, email: 'sam@test.local', password: 'sam-pass-123', displayName: 'Sam' } })).status, 200);
  kidId = (await parent('/api/family/kids', { method: 'POST', body: { username: 'sunny.day', password: 'kid-pass-123' } })).json.kid.id;
  assert.equal((await kid.login('sunny.day', 'kid-pass-123')).status, 200);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4f30000000049454e44ae426082', 'hex');
  picture = (await kid('/api/uploads', { method: 'POST', raw: png })).json.url;
  assert.ok(picture);
});

await step('kids start with a 1-hour limit; adults have no timer', async () => {
  const t = (await kid('/api/time')).json.time;
  assert.equal(t.limitMin, 60);
  assert.equal(t.maxMin, 60);
  assert.equal(t.locked, false);
  assert.equal(t.pinSet, false);
  assert.deepEqual(t.choices, [15, 30, 45, 60]);
  assert.equal((await parent('/api/time')).json.time, null);
});

await step('a parent sets the max in 15-minute steps, 15 minutes to 2½ hours', async () => {
  const set = (minutes) => parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'max', minutes } });
  assert.equal((await set(20)).status, 400);
  assert.equal((await set(0)).status, 400);
  assert.equal((await set(165)).status, 400);
  assert.equal((await set(150)).status, 200);
  const r = await set(45);
  assert.equal(r.status, 200);
  assert.equal(r.json.time.maxMin, 45);
  assert.equal(r.json.time.limitMin, 45);
  assert.equal((await kid(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'max', minutes: 150 } })).status, 403, 'kids can’t change it');
});

await step('time counts across tabs, and the app locks when it runs out', async () => {
  assert.equal((await kidTab2.login('sunny.day', 'kid-pass-123')).status, 200);
  let r = await use(kid, 30);
  assert.ok(Math.abs(r.json.time.remainingMs - 15 * 60e3) < 60e3, `about 15 minutes left, got ${r.json.time.remainingMs}`);
  r = await use(kidTab2, 10);
  assert.ok(r.json.time.remainingMs <= 5 * 60e3 + 30e3, 'the second tab shares the same clock');
  r = await use(kid, 6);
  assert.equal(r.json.time.locked, true);
  assert.equal(r.json.time.lockedBy, 'time');
});

await step('while locked, the server sends no tiles or pictures, even after logging in again', async () => {
  assert.equal((await kid('/api/content')).status, 423);
  assert.equal((await kid('/content.json')).status, 423);
  assert.equal((await kid(picture)).status, 423);
  assert.equal((await kid('/api/my/boards')).status, 423);
  const fresh = app.client();
  assert.equal((await fresh.login('sunny.day', 'kid-pass-123')).status, 200);
  assert.equal((await fresh('/api/content')).status, 423);
  assert.equal((await fresh('/api/time')).json.time.locked, true);
  pass(24 * 60);
  assert.equal((await kid('/api/content')).status, 423, 'a long break doesn’t lift a lock');
});

await step('the parent sets a PIN (needs their password)', async () => {
  assert.equal((await parent('/api/family/pin', { method: 'POST', body: { pin: '2468', password: 'wrong-pass' } })).status, 401);
  assert.equal((await parent('/api/family/pin', { method: 'POST', body: { pin: '12', password: 'sam-pass-123' } })).status, 400);
  assert.equal((await parent('/api/family/pin', { method: 'POST', body: { pin: '2468', password: 'sam-pass-123' } })).status, 200);
  assert.equal((await kid('/api/time')).json.time.pinSet, true);
});

await step('a wrong PIN doesn’t unlock; five wrong ones pause PIN tries', async () => {
  for (let i = 0; i < 5; i += 1) assert.equal((await kid('/api/time/start', { method: 'POST', body: { pin: '1111', minutes: 15 } })).status, 401);
  assert.equal((await kid('/api/time/start', { method: 'POST', body: { pin: '2468', minutes: 15 } })).status, 429, 'even the right PIN waits');
  pass(6);
});

await step('the right PIN unlocks with a chosen time, never more than the max', async () => {
  assert.equal((await kid('/api/time/start', { method: 'POST', body: { pin: '2468', minutes: 60 } })).status, 400);
  const r = await kid('/api/time/start', { method: 'POST', body: { pin: '2468', minutes: 15 } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.time.locked, false);
  assert.equal(r.json.time.limitMin, 15);
  assert.equal(r.json.time.handoff, true);
  assert.equal((await kid('/api/content')).status, 200);
  assert.equal((await kid(picture)).status, 200);
});

await step('a hand-off sitting locks at its own shorter time', async () => {
  const r = await use(kid, 16);
  assert.equal(r.json.time.locked, true);
});

await step('a parent can unlock and lock from their own account', async () => {
  let r = await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'start', minutes: 45 } });
  assert.equal(r.status, 200);
  assert.equal(r.json.time.locked, false);
  assert.equal((await kid('/api/content')).status, 200);
  const fam = (await parent('/api/family/time')).json;
  assert.equal(fam.pinSet, true);
  assert.equal(fam.kids[kidId].limitMin, 45);
  r = await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'lock' } });
  assert.equal(r.json.time.lockedBy, 'parent');
  assert.equal((await kid('/api/content')).status, 423);
});

await step('a sitting that didn’t lock starts over after an hour away', async () => {
  await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'start', minutes: 45 } });
  let r = await use(kid, 40);
  assert.equal(r.json.time.locked, false);
  pass(30);
  r = await use(kid, 1);
  assert.ok(r.json.time.remainingMs <= 5 * 60e3, 'a short break doesn’t reset');
  pass(61);
  r = await kid('/api/time/beat', { method: 'POST' });
  assert.equal(r.json.time.locked, false);
  assert.equal(r.json.time.remainingMs, 45 * 60e3);
});

await step('lowering the max shortens a running sitting', async () => {
  await use(kid, 20);
  const r = await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'max', minutes: 15 } });
  assert.equal(r.json.time.locked, true);
});

await step('saying bye early takes the break right away and can’t add time', async () => {
  await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'start', minutes: 15 } });
  await use(kid, 5);
  const r = await kid('/api/time/done', { method: 'POST' });
  assert.equal(r.status, 200);
  assert.equal(r.json.time.locked, true);
  assert.equal(r.json.time.lockedBy, 'done');
  assert.ok(r.json.time.leftWhenDone > 9 * 60e3 && r.json.time.leftWhenDone <= 11 * 60e3);
  assert.equal((await kid('/api/content')).status, 423);
  assert.equal((await kid('/api/time/done', { method: 'POST' })).status, 423, 'still locked, nothing to gain');
  assert.equal((await parent('/api/time/done', { method: 'POST' })).status, 403);
  await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'start', minutes: 15 } });
  assert.equal((await kid('/api/time')).json.time.locked, false);
});

await step('the parent sees it all in the activity log', async () => {
  const types = (await parent(`/api/family/kids/${kidId}`)).json.activity.map((a) => a.type);
  for (const t of ['time limit reached', 'finished early', 'wrong parent PIN', 'unlocked with parent PIN', 'unlocked by parent', 'locked by parent', 'time limit changed by parent']) assert.ok(types.includes(t), t);
});

app.server.close();
report('screen time');
