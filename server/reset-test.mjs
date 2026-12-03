// Checks password reset for parents. `npm run test:reset` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';
import { createMailer } from './mailer.js';

const { step, report } = steps();
const outbox = [];
const fakeMailer = { enabled: true, send: async (m) => { outbox.push(m); return true; } };
const tick = () => new Promise((r) => setTimeout(r, 20));
const linkToken = (m) => m.text.match(/#t=([a-f0-9]{64})/)?.[1];

const app = await startApp({ mailer: fakeMailer, publicUrl: 'https://mosaic.example/' });
const admin = app.client();
await admin.login('admin@test.local', 'admin-pass-123');
const { code } = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite;
const parent = app.client();
await parent('/api/join', { method: 'POST', body: { code, email: 'pat@example.com', password: 'old-password-1' } });
const kidRes = await parent('/api/family/kids', { method: 'POST', body: { username: 'kiddo1', password: 'kid-password-1' } });
const parentId = (await parent('/api/me')).json.user.id;
const ask = (email, c = app.client()) => c('/api/password-reset', { method: 'POST', body: { email } });

await step('the reset page knows email is on', async () => {
  assert.equal((await app.client()('/api/password-reset')).json.email, true);
});

await step('a known and an unknown email get the same answer; only the known one gets mail', async () => {
  const a = await ask('pat@example.com');
  const b = await ask('nobody@example.com');
  await tick();
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.deepEqual(a.json, b.json);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].to, 'pat@example.com');
  assert.match(outbox[0].text, /https:\/\/mosaic\.example\/reset\/#t=[a-f0-9]{64}/);
});

await step('a kid username can\'t ask for a reset', async () => {
  assert.equal(kidRes.status, 200);
  const before = outbox.length;
  assert.equal((await ask('kiddo1')).status, 400);
  await tick();
  assert.equal(outbox.length, before);
});

await step('a link sets a new password, signs in, signs out other sessions, and works once', async () => {
  outbox.length = 0;
  await ask('pat@example.com');
  await tick();
  const token = linkToken(outbox[0]);
  const c = app.client();
  assert.equal((await c(`/api/password-reset?token=${token}`)).json.valid, true);
  assert.equal((await c('/api/password-reset/confirm', { method: 'POST', body: { token, password: 'short' } })).status, 400);
  const r = await c('/api/password-reset/confirm', { method: 'POST', body: { token, password: 'new-password-2' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.role, 'parent');
  assert.equal((await c('/api/me')).json.user.email, 'pat@example.com', 'signed in after reset');
  assert.equal((await parent('/api/me')).json.user, null, 'the old session ended');
  assert.equal((await app.client().login('pat@example.com', 'old-password-1')).status, 401);
  assert.equal((await app.client().login('pat@example.com', 'new-password-2')).status, 200);
  assert.equal((await c('/api/password-reset/confirm', { method: 'POST', body: { token, password: 'another-pass-3' } })).status, 401, 'used link is dead');
  await tick();
  assert.ok(outbox.some((m) => /was changed/.test(m.subject)), 'sends a "password changed" notice');
});

async function newParent(email) {
  const { code: c } = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite;
  await app.client()('/api/join', { method: 'POST', body: { code: c, email, password: 'old-password-1' } });
}

await step('only the newest link works, and only a hash is stored', async () => {
  await newParent('robin@example.com');
  outbox.length = 0;
  await ask('robin@example.com'); await tick();
  await ask('robin@example.com'); await tick();
  const [first, second] = outbox.map(linkToken);
  assert.equal((await app.client()(`/api/password-reset?token=${first}`)).json.valid, false);
  assert.equal((await app.client()(`/api/password-reset?token=${second}`)).json.valid, true);
  assert.ok(!JSON.stringify(app.db.state).includes(second), 'raw token not in the database');
});

await step('at most 3 emails an hour per address, and 10 asks per visitor in 15 minutes', async () => {
  await newParent('sam@example.com');
  outbox.length = 0;
  for (let i = 0; i < 5; i += 1) await ask('sam@example.com', app.client());
  await tick();
  assert.equal(outbox.length, 3);
  let last;
  for (let i = 0; i < 6; i += 1) last = await ask(`x${i}@example.com`);
  assert.equal(last.status, 429);
  assert.equal((await app.client().login('pat@example.com', 'new-password-2')).status, 200, 'asking for links doesn\'t lock out logins');
});

await step('expired links don\'t work', async () => {
  const fresh = await startApp({ mailer: fakeMailer, publicUrl: 'https://x.example' });
  const a = fresh.client(); await a.login('admin@test.local', 'admin-pass-123');
  const inv = (await a('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  await fresh.client()('/api/join', { method: 'POST', body: { code: inv, email: 'q@example.com', password: 'old-password-1' } });
  outbox.length = 0;
  await fresh.client()('/api/password-reset', { method: 'POST', body: { email: 'q@example.com' } }); await tick();
  const token = linkToken(outbox[0]);
  for (const r of fresh.db.state.resets) r.expires = Date.now() - 1;
  assert.equal((await fresh.client()('/api/password-reset/confirm', { method: 'POST', body: { token, password: 'new-password-2' } })).status, 401);
  fresh.server.close();
});

await step('admin can make a reset link for a parent, not for a kid; others can\'t', async () => {
  const r = await admin(`/api/admin/users/${parentId}/reset-link`, { method: 'POST' });
  assert.equal(r.status, 200);
  const token = r.json.link.match(/#t=([a-f0-9]{64})/)[1];
  const kidId = kidRes.json.kid.id;
  assert.equal((await admin(`/api/admin/users/${kidId}/reset-link`, { method: 'POST' })).status, 404);
  const p2 = app.client(); await p2.login('pat@example.com', 'new-password-2');
  assert.equal((await p2(`/api/admin/users/${parentId}/reset-link`, { method: 'POST' })).status, 403);
  assert.equal((await app.client()('/api/password-reset/confirm', { method: 'POST', body: { token, password: 'admin-made-4' } })).status, 200);
});

await step('paused parents get no email', async () => {
  await admin(`/api/admin/users/${parentId}/pause`, { method: 'POST', body: { paused: true } });
  outbox.length = 0;
  await ask('pat@example.com'); await tick();
  assert.equal(outbox.length, 0);
});
await step('an extra admin sets its password by email and is admin, curator and parent in one login', async () => {
  const own = await startApp({ mailer: fakeMailer, publicUrl: 'https://mosaic.example/', extraAdmins: ['Owner@Example.com ', 'not-an-email', ''] });
  const u = own.db.state.users.find((x) => x.email === 'owner@example.com');
  assert.equal(u?.role, 'admin');
  assert.equal(own.db.state.users.filter((x) => x.role === 'admin').length, 2, 'bad entries are skipped');
  outbox.length = 0;
  await ask('owner@example.com', own.client());
  await tick();
  const token = linkToken(outbox[0]);
  assert.ok(token, 'a reset email went out');
  const r = await own.client()('/api/password-reset/confirm', { method: 'POST', body: { token, password: 'owner-pass-123' } });
  assert.equal(r.json.user.role, 'admin');
  const c = own.client();
  assert.equal((await c.login('owner@example.com', ' owner-pass-123 ')).status, 200, 'spaces around a pasted password are forgiven');
  assert.equal((await c('/api/admin/submissions?status=pending')).status, 200);
  // the same login is also a parent: it can make a kid account and set its time limit
  const kid = await c('/api/family/kids', { method: 'POST', body: { username: 'olive1', password: 'kid-password-1' } });
  assert.equal(kid.status, 200);
  assert.equal((await c('/api/family')).json.kids.length, 1);
  assert.equal((await c('/api/family/pin', { method: 'POST', body: { pin: '1234', password: 'owner-pass-123' } })).status, 200);
  assert.equal((await c(`/api/family/kids/${kid.json.kid.id}/time`, { method: 'POST', body: { action: 'max', minutes: 60 } })).status, 200);
  assert.equal((await c('/api/admin/families')).json.parents.length, 1, 'an admin with kids shows under Families');
  own.server.close();
});

app.server.close();

await step('without email set up, nothing is sent and the page says so', async () => {
  const off = await startApp({ mailer: createMailer({}) });
  assert.equal((await off.client()('/api/password-reset')).json.email, false);
  assert.equal((await off.client()('/api/password-reset', { method: 'POST', body: { email: 'admin@test.local' } })).status, 200);
  assert.equal(off.db.state.resets.length, 0);
  off.server.close();
});

await step('the mailer talks to Resend with the key and sender', async () => {
  let seen;
  const m = createMailer({ apiKey: 're_test', from: 'Mosaic <hi@x.example>', fetchImpl: async (url, opts) => { seen = { url, opts }; return { ok: true }; } });
  assert.equal(await m.send({ to: 'a@b.c', subject: 's', text: 't' }), true);
  assert.equal(seen.url, 'https://api.resend.com/emails');
  assert.equal(seen.opts.headers.Authorization, 'Bearer re_test');
  assert.deepEqual(JSON.parse(seen.opts.body).to, ['a@b.c']);
});

report('password reset');
