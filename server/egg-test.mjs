// Checks the hidden game page (/egg/): only signed-in people get it, and never a kid whose
// screen time is locked. `npm run test:egg` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startApp, steps } from './test/harness.mjs';

// A stand-in build, so the check doesn't need `npm run build` first.
const distDir = mkdtempSync(path.join(tmpdir(), 'mosaic-egg-dist-'));
mkdirSync(path.join(distDir, 'egg'));
writeFileSync(path.join(distDir, 'egg', 'index.html'), '<!doctype html><title>egg</title>');
writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>home</title>');
writeFileSync(path.join(distDir, 'egg', 'block-dungeon.mp3'), Buffer.alloc(5000, 7)); // stand-in theme song

const app = await startApp({ distDir });
const { step, report } = steps();
const admin = app.client();
const parent = app.client();
const kid = app.client();
const visitor = app.client();
let kidId = '';
const PAGES = ['/egg/', '/egg', '/egg/index.html'];

await step('set up a family', async () => {
  await admin.login('admin@test.local', 'admin-pass-123');
  const code = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  assert.equal((await parent('/api/join', { method: 'POST', body: { code, email: 'sam@test.local', password: 'sam-pass-123', displayName: 'Sam' } })).status, 200);
  kidId = (await parent('/api/family/kids', { method: 'POST', body: { username: 'river.fun', password: 'kid-pass-123' } })).json.kid.id;
  assert.equal((await kid.login('river.fun', 'kid-pass-123')).status, 200);
});

await step('signed-out visitors are sent to the log-in page', async () => {
  for (const p of PAGES) {
    const r = await visitor(p);
    assert.equal(r.status, 302, p);
    assert.equal(r.headers.get('location'), '/', p);
  }
  assert.equal((await visitor('/')).status, 200, 'the log-in page itself still opens');
});

await step('a signed-in kid and a grown-up get the game', async () => {
  for (const p of PAGES) {
    assert.equal((await kid(p)).status, 200, `kid ${p}`);
    assert.equal((await parent(p)).status, 200, `parent ${p}`);
  }
  assert.match((await kid('/egg/')).text, /<title>egg/);
});

await step('the theme song plays in pieces, as Safari asks, and only for signed-in people', async () => {
  const r = await kid('/egg/block-dungeon.mp3', { headers: { Range: 'bytes=0-1' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg');
  assert.equal(r.headers.get('content-range'), 'bytes 0-1/5000');
  const whole = await kid('/egg/block-dungeon.mp3');
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal((await visitor('/egg/block-dungeon.mp3')).status, 302);
});

await step('a locked kid is sent back to Mosaic, where the lock screen shows', async () => {
  const r = await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'lock' } });
  assert.equal(r.json.time.locked, true);
  for (const p of PAGES) {
    const g = await kid(p);
    assert.equal(g.status, 302, p);
    assert.equal(g.headers.get('location'), '/homefeed/', p);
  }
  assert.equal((await parent('/egg/')).status, 200, 'the grown-up is not locked');
});

await step('unlocking opens it again', async () => {
  await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'start', minutes: 15 } });
  assert.equal((await kid('/egg/')).status, 200);
});

await step('the secret word matches loosely and only itself', async () => {
  const { isEggWord, EGG_WORD } = await import('../src/egg-word.js');
  assert.ok(isEggWord(EGG_WORD));
  assert.ok(isEggWord(` ${EGG_WORD.toUpperCase()} `));
  assert.ok(!isEggWord(''));
  assert.ok(!isEggWord(null));
  assert.ok(!isEggWord('slime'));
});

app.server.close();
report('egg');
