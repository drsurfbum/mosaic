// Checks switching accounts on one device. `npm run test:switch` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const { step, report } = steps();
const app = await startApp();
const admin = app.client();
await admin.login('admin@test.local', 'admin-pass-123');
const invite = async () => (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;

// The family iPad: Mom signs in, makes two kids, sets a PIN.
const ipad = app.client();
await ipad('/api/join', { method: 'POST', body: { code: await invite(), email: 'mom@example.com', password: 'mom-password-1', displayName: 'Mom' } });
const olive = (await ipad('/api/family/kids', { method: 'POST', body: { username: 'olive', displayName: 'Olive', password: 'kid-password-1' } })).json.kid;
const river = (await ipad('/api/family/kids', { method: 'POST', body: { username: 'river', displayName: 'River', password: 'kid-password-2' } })).json.kid;
await ipad('/api/family/pin', { method: 'POST', body: { pin: '4321', password: 'mom-password-1' } });
const stranger = app.client();
await stranger('/api/join', { method: 'POST', body: { code: await invite(), email: 'other@example.com', password: 'other-pass-1' } });
const strangerKid = (await stranger('/api/family/kids', { method: 'POST', body: { username: 'sunny', password: 'kid-password-3' } })).json.kid;
const me = async (c) => (await c('/api/me')).json.user;
const sw = (c, body) => c('/api/accounts/switch', { method: 'POST', body });
let momId;

await step('a parent sees their kids as accounts to switch to', async () => {
  const r = await ipad('/api/accounts');
  assert.equal(r.status, 200, r.text);
  momId = r.json.accounts[0].id;
  assert.equal(r.json.accounts.length, 1);
  assert.equal(r.json.accounts[0].current, true);
  assert.deepEqual(r.json.kids.map((k) => k.displayName).sort(), ['Olive', 'River']);
  assert.ok(r.json.kids.every((k) => k.needs === 'none' && k.time.maxMin === 60));
  assert.equal(r.json.canAdd, true);
});

await step('a parent can\'t switch into someone else\'s kid', async () => {
  assert.equal((await sw(ipad, { userId: strangerKid.id })).status, 404);
  assert.equal((await me(ipad)).displayName, 'Mom');
});

await step('a parent switches into a kid with no password, and sets the time for this sitting', async () => {
  const r = await sw(ipad, { userId: olive.id, minutes: 30 });
  assert.equal(r.status, 200, r.text);
  const u = await me(ipad);
  assert.equal(u.role, 'kid');
  assert.equal(u.displayName, 'Olive');
  const t = (await ipad('/api/time')).json.time;
  assert.equal(t.limitMin, 30);
  assert.equal(t.handoff, true);
});

await step('the kid sees Mom on the list, but leaving needs a grown-up', async () => {
  const r = (await ipad('/api/accounts')).json;
  assert.equal(r.canAdd, false);
  const mom = r.accounts.find((a) => a.displayName === 'Mom');
  assert.equal(mom.needs, 'pin');
  assert.equal(r.kids.length, 0, 'kids never see other kids they could switch to');
  assert.equal((await sw(ipad, { userId: momId })).status, 401);
  assert.equal((await sw(ipad, { userId: momId, pin: '0000' })).status, 401);
  assert.equal((await sw(ipad, { userId: momId, password: 'kid-password-1' })).status, 401);
  assert.equal((await me(ipad)).displayName, 'Olive');
});

await step('Mom\'s old cookie stops working once it\'s parked', async () => {
  const H = { 'X-Requested-With': 'mosaic', 'Content-Type': 'application/json' };
  const login = await fetch(`${app.base}/api/login`, { method: 'POST', headers: H, body: JSON.stringify({ login: 'mom@example.com', password: 'mom-password-1' }) });
  const momCookie = login.headers.get('set-cookie').split(';')[0];
  const r = await fetch(`${app.base}/api/accounts/switch`, { method: 'POST', headers: { ...H, Cookie: momCookie }, body: JSON.stringify({ userId: olive.id }) });
  assert.equal(r.status, 200);
  const again = await (await fetch(`${app.base}/api/me`, { headers: { ...H, Cookie: momCookie } })).json();
  assert.equal(again.user, null, 'a copied grown-up cookie must not open the account after switching');
});

await step('Mom\'s PIN switches back to Mom', async () => {
  const r = await sw(ipad, { userId: momId, pin: '4321' });
  assert.equal(r.status, 200, r.text);
  assert.equal((await me(ipad)).displayName, 'Mom');
  const list = (await ipad('/api/accounts')).json;
  assert.deepEqual(list.accounts.map((a) => a.displayName), ['Mom', 'Olive']);
  assert.equal(list.accounts[1].needs, 'none');
  assert.deepEqual(list.kids.map((k) => k.displayName), ['River']);
});

await step('Mom\'s password also works when she has no PIN handy', async () => {
  await sw(ipad, { userId: olive.id });
  assert.equal((await me(ipad)).displayName, 'Olive');
  assert.equal((await sw(ipad, { userId: momId, password: 'mom-password-1' })).status, 200);
  assert.equal((await me(ipad)).displayName, 'Mom');
});

await step('a kid going to a brother or sister needs a parent\'s PIN', async () => {
  await sw(ipad, { userId: river.id });
  assert.equal((await me(ipad)).displayName, 'River');
  const r = (await ipad('/api/accounts')).json;
  const o = r.accounts.find((a) => a.displayName === 'Olive');
  assert.equal(o.needs, 'parentPin');
  assert.equal((await sw(ipad, { userId: olive.id })).status, 400);
  assert.equal((await sw(ipad, { userId: olive.id, pin: '1111' })).status, 401);
  assert.equal((await sw(ipad, { userId: olive.id, pin: '4321' })).status, 200);
  assert.equal((await me(ipad)).displayName, 'Olive');
});

await step('a locked kid can still be switched out of with the PIN', async () => {
  await sw(ipad, { userId: momId, pin: '4321' });
  await ipad(`/api/family/kids/${olive.id}/time`, { method: 'POST', body: { action: 'lock' } });
  await sw(ipad, { userId: olive.id });
  assert.equal((await ipad('/api/content')).status, 423);
  assert.equal((await ipad('/api/accounts')).status, 200);
  assert.equal((await sw(ipad, { userId: momId, pin: '4321' })).status, 200);
  assert.equal((await me(ipad)).displayName, 'Mom');
});

await step('switching in with a time unlocks a locked kid', async () => {
  assert.equal((await sw(ipad, { userId: olive.id, minutes: 45 })).status, 200);
  assert.equal((await ipad('/api/content')).status, 200);
  assert.equal((await sw(ipad, { userId: olive.id, minutes: 45 })).status, 200, 'switching to yourself is a no-op');
  await sw(ipad, { userId: momId, pin: '4321' });
});

await step('a time longer than the kid\'s limit is refused and nothing switches', async () => {
  assert.equal((await sw(ipad, { userId: river.id, minutes: 120 })).status, 400);
  assert.equal((await me(ipad)).displayName, 'Mom');
});

await step('the activity log shows who switched in and out', async () => {
  const log = (await ipad(`/api/family/kids/${olive.id}`)).json.activity;
  const ins = log.filter((a) => a.type === 'switched in by parent');
  assert.ok(ins.length >= 3);
  assert.equal(ins[0].by, 'you');
  const outs = log.filter((a) => a.type === 'switched out with a grown-up');
  assert.ok(outs.some((a) => a.to === 'Mom' && a.by === 'you'));
});

await step('"Add account" keeps the grown-up already signed in', async () => {
  const r = await ipad.login('admin@test.local', 'admin-pass-123');
  assert.equal(r.status, 200);
  // A plain login replaces the session; logging back in as Mom with keep parks the admin.
  const k = await ipad('/api/login', { method: 'POST', body: { login: 'mom@example.com', password: 'mom-password-1', keep: true } });
  assert.equal(k.status, 200, k.text);
  const list = (await ipad('/api/accounts')).json;
  assert.deepEqual(list.accounts.map((a) => a.displayName), ['Mom', 'Admin']);
  assert.equal(list.accounts[1].needs, 'none');
  assert.equal((await sw(ipad, { userId: list.accounts[1].id })).status, 200);
  assert.equal((await me(ipad)).role, 'admin');
});

await step('logging out forgets the other accounts on the device', async () => {
  await ipad('/api/logout', { method: 'POST' });
  assert.equal(await me(ipad), null);
  assert.equal((await ipad('/api/accounts')).status, 401);
  await ipad.login('mom@example.com', 'mom-password-1');
  const list = (await ipad('/api/accounts')).json;
  assert.deepEqual(list.accounts.map((a) => a.displayName), ['Mom']);
});

await step('a paused kid isn\'t offered and can\'t be switched into', async () => {
  await ipad(`/api/family/kids/${river.id}/pause`, { method: 'POST', body: { paused: true } });
  const list = (await ipad('/api/accounts')).json;
  assert.ok(!list.kids.some((k) => k.displayName === 'River'));
  assert.equal((await sw(ipad, { userId: river.id })).status, 404);
});

report('account switching');
process.exit();
