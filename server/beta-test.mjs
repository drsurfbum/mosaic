// Checks for the beta additions. `npm run test:beta` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startApp, steps } from './test/harness.mjs';

const app = await startApp();
const { step, report } = steps();
const admin = app.client();
const stranger = app.client();

await step('admin logs in', async () => {
  assert.equal((await admin.login('admin@test.local', 'admin-pass-123')).status, 200);
});

await step('security headers on every answer', async () => {
  const r = await stranger('/api/health');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
});

await step('feedback needs a signed-in person and a message', async () => {
  assert.equal((await stranger('/api/feedback', { method: 'POST', body: { message: 'hi' } })).status, 401);
  assert.equal((await admin('/api/feedback', { method: 'POST', body: { message: '   ' } })).status, 400);
});

await step('feedback reaches the admin and can be marked done', async () => {
  const r = await admin('/api/feedback', { method: 'POST', body: { message: 'The slime board is great', page: '/homefeed/' } });
  assert.equal(r.status, 200);
  const list = (await admin('/api/admin/feedback')).json.feedback;
  assert.equal(list[0].message, 'The slime board is great');
  assert.equal(list[0].page, '/homefeed/');
  const t = await admin(`/api/admin/feedback/${list[0].id}`, { method: 'POST' });
  assert.equal(t.json.done, true);
});

await step('only the admin reads feedback', async () => {
  assert.equal((await stranger('/api/admin/feedback')).status, 401);
});

await step('daily backup: one file per day, two weeks kept', async () => {
  const dir = path.join(app.dataDir, 'backups');
  // the startup backup has run by now
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(readdirSync(dir).some((f) => f.startsWith('db-')));
  for (let d = 1; d <= 20; d++) writeFileSync(path.join(dir, `db-2020-01-${String(d).padStart(2, '0')}.json`), '{}');
  const made = app.beta.backup(new Date('2030-05-05T10:00:00Z'));
  assert.ok(made && existsSync(made));
  assert.equal(app.beta.backup(new Date('2030-05-05T20:00:00Z')), null);
  assert.equal(readdirSync(dir).filter((f) => f.startsWith('db-')).length, 14);
});

await step('unknown pages get the friendly not-found page or a 404', async () => {
  const r = await admin('/no-such-page/');
  assert.equal(r.status, 404);
});

app.server.close();
report('beta');
