// Checks two parents sharing a kid. `npm run test:coparent` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const { step, report } = steps();
const outbox = [];
const fakeMailer = { enabled: true, send: async (m) => { outbox.push(m); return true; } };
const tokenOf = (m) => m.text.match(/#co=([a-f0-9]{64})/)?.[1];

const app = await startApp({ mailer: fakeMailer, publicUrl: 'https://mosaic.example/' });
const admin = app.client();
await admin.login('admin@test.local', 'admin-pass-123');
const newInvite = async () => (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
const mom = app.client();
await mom('/api/join', { method: 'POST', body: { code: await newInvite(), email: 'mom@example.com', password: 'mom-password-1', displayName: 'Mom' } });
const kid = (await mom('/api/family/kids', { method: 'POST', body: { username: 'olive', displayName: 'Olive', password: 'kid-password-1' } })).json.kid;
const other = app.client();
await other('/api/join', { method: 'POST', body: { code: await newInvite(), email: 'other@example.com', password: 'other-pass-1' } });
const dad = app.client();
const base = `/api/family/kids/${kid.id}`;
let dadToken;

await step('a parent invites another parent by email', async () => {
  const r = await mom(`${base}/parents`, { method: 'POST', body: { email: 'Dad@Example.com' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.emailed, true);
  assert.equal(r.json.invites.length, 1);
  assert.equal(r.json.invites[0].email, 'dad@example.com');
  assert.match(r.json.link, /^\/join\/#co=[a-f0-9]{64}$/);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].to, 'dad@example.com');
  assert.match(outbox[0].text, /Olive/);
  dadToken = tokenOf(outbox[0]);
  assert.ok(dadToken);
});

await step('someone who isn\'t the kid\'s parent can\'t invite or see', async () => {
  assert.equal((await other(`${base}/parents`, { method: 'POST', body: { email: 'x@example.com' } })).status, 404);
  assert.equal((await other(`${base}/parents`)).status, 404);
  assert.equal((await other(base)).status, 404);
});

await step('the link makes a parent login for the invited email and adds the kid', async () => {
  const info = (await dad(`/api/co-invite?token=${dadToken}`)).json;
  assert.equal(info.valid, true);
  assert.equal(info.kid, 'Olive');
  assert.equal(info.from, 'Mom');
  assert.equal(info.hasAccount, false);
  const r = await dad('/api/co-invite/accept', { method: 'POST', body: { token: dadToken, displayName: 'Dad', password: 'dad-password-1' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.user.role, 'parent');
  assert.equal(r.json.user.email, 'dad@example.com');
  const fam = (await dad('/api/family')).json.kids;
  assert.equal(fam.length, 1);
  assert.equal(fam[0].id, kid.id);
  assert.deepEqual(fam[0].parents.map((p) => p.displayName).sort(), ['Dad', 'Mom']);
});

await step('the link works once', async () => {
  assert.equal((await app.client()(`/api/co-invite?token=${dadToken}`)).json.valid, false);
  assert.equal((await app.client()('/api/co-invite/accept', { method: 'POST', body: { token: dadToken, password: 'another-pass-1' } })).status, 401);
});

await step('both parents have full controls, and the log says who did what', async () => {
  assert.equal((await dad(`${base}/pause`, { method: 'POST', body: { paused: true } })).status, 200);
  assert.equal((await mom(`${base}/pause`, { method: 'POST', body: { paused: false } })).status, 200);
  assert.equal((await dad(`${base}/time`, { method: 'POST', body: { action: 'max', minutes: 45 } })).status, 200);
  const log = (await mom(base)).json.activity;
  const find = (t) => log.find((a) => a.type === t);
  assert.equal(find('paused by parent').by, 'Dad');
  assert.equal(find('unpaused by parent').by, 'you');
  assert.equal(find('time limit changed by parent').by, 'Dad');
  assert.equal(find('parent added').by, 'you');
  assert.equal(find('parent added').parent, 'Dad');
  assert.equal((await dad(base)).json.activity.find((a) => a.type === 'paused by parent').by, 'you');
});

await step('either parent\'s own PIN unlocks the kid', async () => {
  await mom('/api/family/pin', { method: 'POST', body: { pin: '1111', password: 'mom-password-1' } });
  await dad('/api/family/pin', { method: 'POST', body: { pin: '2222', password: 'dad-password-1' } });
  const k = app.client();
  assert.equal((await k.login('olive', 'kid-password-1')).status, 200);
  assert.equal((await k('/api/time')).json.time.pinSet, true);
  await dad(`${base}/time`, { method: 'POST', body: { action: 'lock' } });
  assert.equal((await k('/api/time/start', { method: 'POST', body: { minutes: 15, pin: '9999' } })).status, 401);
  assert.equal((await k('/api/time/start', { method: 'POST', body: { minutes: 15, pin: '2222' } })).status, 200);
  await mom(`${base}/time`, { method: 'POST', body: { action: 'lock' } });
  assert.equal((await k('/api/time/start', { method: 'POST', body: { minutes: 15, pin: '1111' } })).status, 200);
  const log = (await mom(base)).json.activity.filter((a) => a.type === 'unlocked with parent PIN');
  assert.deepEqual(log.map((a) => a.by), ['you', 'Dad']);
});

await step('an existing parent login can accept with its password', async () => {
  outbox.length = 0;
  await mom(`${base}/parents`, { method: 'POST', body: { email: 'other@example.com' } });
  const token = tokenOf(outbox[0]);
  const c = app.client();
  assert.equal((await c(`/api/co-invite?token=${token}`)).json.hasAccount, true);
  assert.equal((await c('/api/co-invite/accept', { method: 'POST', body: { token, password: 'wrong-password' } })).status, 401);
  assert.equal((await c('/api/co-invite/accept', { method: 'POST', body: { token, password: 'other-pass-1' } })).status, 200);
  assert.equal((await other('/api/family')).json.kids.length, 1);
});

await step('only the parent who made the account removes others; a co-parent can leave', async () => {
  const otherId = (await other('/api/me')).json.user.id;
  const dadId = (await dad('/api/me')).json.user.id;
  const momId = (await mom('/api/me')).json.user.id;
  assert.equal((await dad(`${base}/parents/${otherId}`, { method: 'DELETE' })).status, 403);
  assert.equal((await dad(`${base}/parents/${momId}`, { method: 'DELETE' })).status, 400);
  assert.equal((await other(`${base}/parents/${otherId}`, { method: 'DELETE' })).json.left, true);
  assert.equal((await other(base)).status, 404);
  assert.equal((await mom(`${base}/parents/${dadId}`, { method: 'DELETE' })).status, 200);
  assert.equal((await dad(base)).status, 404);
  assert.equal((await dad('/api/family')).json.kids.length, 0);
  const log = (await mom(base)).json.activity;
  assert.equal(log.find((a) => a.type === 'parent removed').parent, 'Dad');
  assert.equal(log.find((a) => a.type === 'parent left').by, 'other');
});

await step('the admin can remove a co-parent, and pausing one parent leaves a shared kid alone', async () => {
  outbox.length = 0;
  await mom(`${base}/parents`, { method: 'POST', body: { email: 'dad@example.com' } });
  const d2 = app.client();
  await d2('/api/co-invite/accept', { method: 'POST', body: { token: tokenOf(outbox[0]), password: 'dad-password-1' } });
  const dadId = (await d2('/api/me')).json.user.id;
  await admin(`/api/admin/users/${dadId}/pause`, { method: 'POST', body: { paused: true } });
  assert.equal((await mom(base)).json.kid.paused, false, 'mom still looks after her');
  await admin(`/api/admin/users/${dadId}/pause`, { method: 'POST', body: { paused: false } });
  assert.equal((await admin(`/api/admin/kids/${kid.id}/parents/${dadId}`, { method: 'DELETE' })).status, 200);
  await d2.login('dad@example.com', 'dad-password-1');
  assert.equal((await d2('/api/family')).json.kids.length, 0);
});

await step('invites can be cancelled, and the link stops working', async () => {
  outbox.length = 0;
  const r = await mom(`${base}/parents`, { method: 'POST', body: { email: 'gran@example.com' } });
  const token = tokenOf(outbox[0]);
  const id = r.json.invites.find((i) => i.email === 'gran@example.com').id;
  assert.equal((await mom(`${base}/parents/invites/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await app.client()(`/api/co-invite?token=${token}`)).json.valid, false);
});

await step('one invite from the top of My family covers several kids', async () => {
  const kid2 = (await mom('/api/family/kids', { method: 'POST', body: { username: 'maxi', displayName: 'Max', password: 'kid-password-2' } })).json.kid;
  outbox.length = 0;
  assert.equal((await mom('/api/family/parents', { method: 'POST', body: { email: 'gran@example.com', kidIds: [] } })).status, 400);
  assert.equal((await mom('/api/family/parents', { method: 'POST', body: { email: 'mom@example.com', kidIds: [kid.id] } })).status, 400, 'not your own email');
  const otherKid = (await other('/api/family/kids', { method: 'POST', body: { username: 'notmine', password: 'kid-password-3' } })).json.kid;
  assert.equal((await mom('/api/family/parents', { method: 'POST', body: { email: 'gran@example.com', kidIds: [kid.id, otherKid.id] } })).status, 404, 'only your own kids');
  const r = await mom('/api/family/parents', { method: 'POST', body: { email: 'gran@example.com', kidIds: [kid.id, kid2.id] } });
  assert.equal(r.status, 200, r.text);
  assert.match(outbox[0].text, /Olive and Max/);
  assert.equal((await mom(`/api/family/kids/${kid2.id}/parents`)).json.invites.length, 1);
  const token = tokenOf(outbox[0]);
  const g = app.client();
  assert.equal((await g(`/api/co-invite?token=${token}`)).json.kid, 'Olive and Max');
  assert.equal((await g('/api/co-invite/accept', { method: 'POST', body: { token, displayName: 'Gran', password: 'gran-password-1' } })).status, 200);
  assert.deepEqual((await g('/api/family')).json.kids.map((k) => k.displayName).sort(), ['Max', 'Olive']);
  assert.equal((await mom(`/api/family/kids/${kid2.id}/parents`)).json.invites.length, 0);
});

await step('a curator can be invited as a parent and keeps their curator tools', async () => {
  const made = (await admin('/api/admin/curators', { method: 'POST', body: { name: 'Morgan', email: 'morgan@example.com' } })).json;
  const cur = app.client();
  await cur.login('morgan@example.com', made.password);
  assert.equal((await cur('/api/family')).status, 403, 'not a parent before the invite');
  outbox.length = 0;
  const r = await mom(`${base}/parents`, { method: 'POST', body: { email: 'Morgan@Example.com' } });
  assert.equal(r.status, 200, r.text);
  const token = tokenOf(outbox[0]);
  const info = (await cur(`/api/co-invite?token=${token}`)).json;
  assert.equal(info.hasAccount, true);
  assert.equal(info.signedInAs.role, 'curator');
  const a = await cur('/api/co-invite/accept', { method: 'POST', body: { token } });
  assert.equal(a.status, 200, a.text);
  assert.equal(a.json.user.role, 'curator');
  assert.equal(a.json.user.alsoParent, true);
  assert.deepEqual((await cur('/api/family')).json.kids.map((k) => k.id), [kid.id]);
  assert.equal((await cur(base)).status, 200);
  assert.equal((await cur(`${base}/time`, { method: 'POST', body: { action: 'max', minutes: 30 } })).status, 200);
  assert.equal((await cur('/api/family/pin')).status, 200);
  assert.equal((await cur('/api/curator/overview')).json.me.alsoParent, true, 'curator tools still work');
  assert.ok((await admin('/api/admin/families')).json.parents.some((p) => p.email === 'morgan@example.com'));
  // A curator who isn't anyone's parent still can't open My family.
  const plain = (await admin('/api/admin/curators', { method: 'POST', body: { name: 'Sam', email: 'sam@example.com' } })).json;
  const sam = app.client();
  await sam.login('sam@example.com', plain.password);
  assert.equal((await sam('/api/family')).status, 403);
  assert.equal((await sam('/api/family/pin')).status, 403);
});

app.server.close();
report('co-parent');
