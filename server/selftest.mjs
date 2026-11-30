// Runs the server on a free port with a throwaway database, exercises every feature,
// then stops. `npm run test:server` — exits non-zero if anything fails.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from './index.js';

const dataDir = mkdtempSync(path.join(tmpdir(), 'mosaic-test-'));
const app = createApp({ dataDir, adminEmail: 'admin@test.local', adminPassword: 'admin-pass-123', log: () => {}, allowPrivateImages: true, autoLocalize: false });
const { server } = app;
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

function client() {
  let cookie = '';
  return async (p, { method = 'GET', body, raw, type, guard = true } = {}) => {
    const headers = {};
    if (guard) headers['X-Requested-With'] = 'mosaic';
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (raw) { payload = raw; headers['Content-Type'] = type || 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + p, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text, headers: res.headers };
  };
}

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(`ok   ${name}`); } catch (err) { results.push(`FAIL ${name}: ${err.message}`); process.exitCode = 1; }
}

const visitor = client(); // not signed in
const admin = client();
const parent = client();
const kid = client();
const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const png2 = Buffer.from('89504e470d0a1a0a0000000d4948445200000002000000020806000000', 'hex');
let pinCount = 0;
let uploadUrl = '';
let subId = '';
let kidId = '';
let inviteCode = '';
const login = (who, l, password) => who('/api/login', { method: 'POST', body: { login: l, password } });

await step('health answers; nothing else without signing in', async () => {
  assert.equal((await visitor('/api/health')).status, 200);
  assert.equal((await kid('/api/content')).status, 401);
  assert.equal((await visitor('/content.json')).status, 401);
  assert.equal((await visitor('/api/me')).json.user, null);
});
await step('built pages are served', async () => {
  const r = await visitor('/');
  assert.ok(r.status === 200 || r.status === 404, 'home answers');
  assert.equal((await visitor('/../server/index.js')).status === 200, false);
});
await step('changes without the site header are refused', async () => {
  assert.equal((await visitor('/api/login', { method: 'POST', body: {}, guard: false })).status, 403);
});
await step('there is no open sign-up', async () => {
  assert.equal((await visitor('/api/signup', { method: 'POST', body: { email: 'pat@test.local', password: 'pat-pass-123' } })).status, 404);
});
await step('admin logs in and sees content without secrets', async () => {
  assert.equal((await login(admin, 'admin@test.local', 'wrong-pass')).status, 401);
  const r = await admin('/api/login', { method: 'POST', body: { email: 'admin@test.local', password: 'admin-pass-123' } });
  assert.equal(r.status, 200, 'old {email} login shape still works');
  assert.equal(r.json.user.role, 'admin');
  const c = (await admin('/api/content')).json;
  assert.ok(Array.isArray(c.pins) && c.pins.length > 0);
  assert.ok(c.pins.every((p) => p.visible !== false));
  assert.equal(c.settings.adminPassword, undefined);
  assert.equal(c.settings.blockedWords, undefined, 'only page settings are sent');
  pinCount = c.pins.length;
});
await step('admin makes a parent invite; parents and visitors cannot', async () => {
  assert.equal((await visitor('/api/admin/invites', { method: 'POST', body: {} })).status, 401);
  const r = await admin('/api/admin/invites', { method: 'POST', body: { note: 'For the Smiths' } });
  assert.equal(r.status, 200);
  inviteCode = r.json.invite.code;
  assert.match(inviteCode, /^[a-f0-9]{12}$/);
  assert.equal((await visitor(`/api/join?code=${inviteCode}`)).json.valid, true);
  assert.equal((await visitor('/api/join?code=000000000000')).json.valid, false);
});
await step('a parent joins with the invite; the code then stops working', async () => {
  assert.equal((await parent('/api/join', { method: 'POST', body: { code: 'nope', email: 'sam@test.local', password: 'sam-pass-123' } })).status, 401);
  assert.equal((await parent('/api/join', { method: 'POST', body: { code: inviteCode, email: 'bad', password: 'sam-pass-123' } })).status, 400);
  const r = await parent('/api/join', { method: 'POST', body: { code: inviteCode, email: 'Sam@Test.local', password: 'sam-pass-123', displayName: 'Sam' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.role, 'parent');
  assert.equal(r.json.user.email, 'sam@test.local');
  assert.equal((await visitor('/api/join', { method: 'POST', body: { code: inviteCode, email: 'x@test.local', password: 'xxx-pass-123' } })).status, 401);
  const fam = (await admin('/api/admin/families')).json;
  assert.equal(fam.invites[0].status, 'used');
  assert.equal(fam.invites[0].usedBy, 'Sam');
});
await step('the parent creates a kid account', async () => {
  assert.equal((await parent('/api/family/kids', { method: 'POST', body: { username: 'X', password: 'kid-pass-123' } })).status, 400);
  const r = await parent('/api/family/kids', { method: 'POST', body: { username: 'Sunny.Day', displayName: 'Sunny', password: 'kid-pass-123' } });
  assert.equal(r.status, 200);
  kidId = r.json.kid.id;
  assert.equal(r.json.kid.username, 'sunny.day');
  assert.equal((await parent('/api/family/kids', { method: 'POST', body: { username: 'sunny.day', password: 'kid-pass-123' } })).status, 409);
  assert.equal((await kid('/api/family/kids', { method: 'POST', body: { username: 'sneaky', password: 'kid-pass-123' } })).status, 401);
});
await step('the kid logs in with a username; kids can’t do parent or admin things', async () => {
  const r = await login(kid, 'Sunny.Day', 'kid-pass-123');
  assert.equal(r.status, 200);
  assert.equal(r.json.user.role, 'kid');
  assert.equal(r.json.user.email, undefined);
  assert.equal((await kid('/api/family')).status, 403);
  assert.equal((await kid('/api/admin/content')).status, 403);
  assert.equal((await kid('/api/admin/families')).status, 403);
  assert.equal((await kid('/api/password', { method: 'POST', body: { current: 'kid-pass-123', next: 'my-own-pass-1' } })).status, 403);
  assert.equal((await kid('/api/content')).json.pins.length, pinCount);
});
await step('save and unsave a tile', async () => {
  const id = (await kid('/api/content')).json.pins[0].id;
  assert.equal((await kid('/api/saves/not-a-tile', { method: 'POST' })).status, 404);
  assert.equal((await kid(`/api/saves/${id}`, { method: 'POST' })).json.saved, true);
  assert.deepEqual((await kid('/api/me')).json.user.saved, [id]);
  assert.equal((await kid(`/api/saves/${id}`, { method: 'POST' })).json.saved, false);
  assert.equal((await kid(`/api/saves/${id}`, { method: 'POST' })).json.saved, true);
});
await step('picture uploads are checked and only served to signed-in people', async () => {
  assert.equal((await kid('/api/uploads', { method: 'POST', raw: Buffer.from('<script>alert(1)</script>'), type: 'image/png' })).status, 415);
  const r = await kid('/api/uploads', { method: 'POST', raw: png, type: 'image/png' });
  assert.equal(r.status, 200);
  uploadUrl = r.json.url;
  assert.match(uploadUrl, /^\/uploads\/[a-f0-9]{32}\.png$/);
  const got = await kid(uploadUrl);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal((await visitor(uploadUrl)).status, 401);
  assert.equal((await visitor('/api/uploads', { method: 'POST', raw: png, type: 'image/png' })).status, 401);
});
await step('a kid’s tile needs an uploaded picture and an allowed link', async () => {
  assert.equal((await kid('/api/submissions', { method: 'POST', body: { title: 'No picture' } })).status, 400);
  assert.equal((await kid('/api/submissions', { method: 'POST', body: { title: 'Web picture', image: 'https://example.com/a.jpg' } })).status, 400);
  assert.equal((await kid('/api/submissions', { method: 'POST', body: { title: 'Has link', image: uploadUrl, link: 'https://example.com/' } })).status, 400);
});
await step('a kid’s tile waits for review, visible only to them, their parent and the admin', async () => {
  const r = await kid('/api/submissions', { method: 'POST', body: { title: 'My balcony garden', image: uploadUrl, category: 'Garden', description: 'Herbs in pots' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.submission.status, 'pending');
  subId = r.json.submission.id;
  assert.equal((await kid('/api/content')).json.pins.length, pinCount);
  assert.equal((await kid('/api/submissions/mine')).json.submissions[0].id, subId);
  assert.equal((await parent('/api/submissions/mine')).json.submissions.length, 0);
  const audit = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.equal(audit.tiles[0].id, subId);
  assert.equal(audit.saved.length, 1);
  assert.ok(audit.activity.some((a) => a.type === 'shared tile'));
  assert.ok(audit.activity.some((a) => a.type === 'login'));
});
await step('the filter turns down banned topics at once, with the reason', async () => {
  const cases = [
    ['Wine and cheese night', 'alcohol'],
    ['Thinspo goals', 'eating disorders'],
    ['Cool vape tricks', 'drugs'],
    ['Sexy outfit ideas', 'sexual'],
    ['Best guns for teens', 'violence'],
  ];
  for (const [title, label] of cases) {
    const r = await kid('/api/submissions', { method: 'POST', body: { title, image: uploadUrl } });
    assert.equal(r.status, 200, title);
    assert.equal(r.json.submission.status, 'rejected', title);
    assert.equal(r.json.submission.autoRejected, true, title);
    assert.ok(r.json.submission.note.includes(label), `${title}: ${r.json.submission.note}`);
  }
  const ok = await kid('/api/submissions', { method: 'POST', body: { title: 'Twine bracelets', image: uploadUrl, category: 'Crafts' } });
  assert.equal(ok.json.submission.status, 'pending', 'whole words only: twine is fine');
  const audit = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.ok(audit.tiles.some((t) => t.autoRejected && t.reasons.includes('alcohol')), 'parent sees turned-down tiles');
  assert.ok(audit.activity.some((a) => a.type === 'tile turned down by filter'));
});
await step('admin reviews: approve shows it to everyone without the kid’s details', async () => {
  const q = await admin('/api/admin/submissions?status=pending');
  assert.ok(q.json.submissions.some((s) => s.id === subId));
  assert.ok(q.json.submissions.find((s) => s.id === subId).sharedBy.includes('Sunny'));
  const r = await admin(`/api/admin/submissions/${subId}/approve`, { method: 'POST', body: { category: 'Garden ideas' } });
  assert.equal(r.status, 200);
  const pins = (await parent('/api/content')).json.pins;
  const pin = pins.find((p) => p.title === 'My balcony garden');
  assert.ok(pin);
  assert.equal(pin.category, 'Garden ideas');
  assert.equal(pin.submittedBy, undefined, 'who shared it is never sent');
  assert.ok(!JSON.stringify(pins).includes('sunny'), 'no username anywhere');
  assert.equal((await admin(`/api/admin/submissions/${subId}/approve`, { method: 'POST', body: {} })).status, 409);
  assert.ok((await parent(`/api/family/kids/${kidId}`)).json.activity.some((a) => a.type === 'tile approved'));
});
await step('admin can decline, and can still approve a filter mistake', async () => {
  const s = await kid('/api/submissions', { method: 'POST', body: { title: 'Off-topic', image: uploadUrl } });
  const r = await admin(`/api/admin/submissions/${s.json.submission.id}/reject`, { method: 'POST', body: { note: 'Not a fit for this site' } });
  assert.equal(r.json.submission.status, 'rejected');
  const mine = (await kid('/api/submissions/mine')).json.submissions.find((x) => x.id === s.json.submission.id);
  assert.equal(mine.note, 'Not a fit for this site');
  assert.ok(!(await kid('/api/content')).json.pins.some((p) => p.title === 'Off-topic'));
  assert.equal((await admin(`/api/admin/submissions/${s.json.submission.id}/approve`, { method: 'POST', body: {} })).status, 409, 'a person’s decline is final');
  const auto = (await admin('/api/admin/submissions?status=rejected')).json.submissions.find((x) => x.pin.title === 'Cool vape tricks');
  assert.equal(auto.auto.blocked, true);
  assert.equal((await admin(`/api/admin/submissions/${auto.id}/approve`, { method: 'POST', body: {} })).status, 200);
});
await step('admin saves content; stale saves are refused', async () => {
  const c = (await admin('/api/admin/content')).json;
  c.site.name = 'My Site';
  c.pins[0].visible = false;
  const r = await admin('/api/admin/content', { method: 'PUT', body: c });
  assert.equal(r.status, 200);
  const pub = (await kid('/api/content')).json;
  assert.equal(pub.site.name, 'My Site');
  assert.ok(!pub.pins.some((p) => p.id === c.pins[0].id));
  assert.equal((await admin('/api/admin/content', { method: 'PUT', body: c })).status, 409);
});
await step('admin bulk import', async () => {
  const r = await admin('/api/admin/import', { method: 'POST', body: { pins: [{ title: 'One', category: 'Bulk' }, { title: 'Two', image: 'https://example.com/2.jpg' }, { title: '' }] } });
  assert.equal(r.json.added, 2);
  assert.equal(r.json.skipped, 1);
  const pins = (await admin('/api/admin/content')).json.pins;
  assert.equal(pins[0].title, 'One');
});
await step('pictures from other websites are never sent to kids', async () => {
  const two = (await kid('/api/content')).json.pins.find((p) => p.title === 'Two');
  assert.equal(two.image, '');
});
await step('pictures from other websites are copied onto the server', async () => {
  const http = await import('node:http');
  const pic = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(png2); });
  await new Promise((r) => pic.listen(0, '127.0.0.1', r));
  const address = `http://127.0.0.1:${pic.address().port}/cat.png`;
  await admin('/api/admin/import', { method: 'POST', body: { pins: [{ title: 'Copied cat', image: address, category: 'Animals' }] } });
  const result = await app.localizer.run();
  pic.close();
  assert.ok(result.copied >= 1);
  const cat = (await kid('/api/content')).json.pins.find((p) => p.title === 'Copied cat');
  assert.match(cat.image, /^\/uploads\/[a-f0-9]{32}\.png$/);
  assert.equal((await kid(cat.image)).status, 200);
});
await step('links are hidden unless the site is on the allowed list', async () => {
  await admin('/api/admin/import', { method: 'POST', body: { pins: [{ title: 'Linked tile', link: 'https://pbskids.org/games' }] } });
  assert.equal((await kid('/api/content')).json.pins.find((p) => p.title === 'Linked tile').link, '');
});
await step('the parent can reset, pause and unpause their kid', async () => {
  const other = client();
  assert.equal((await other(`/api/family/kids/${kidId}`)).status, 401);
  assert.equal((await parent(`/api/family/kids/${kidId}/password`, { method: 'POST', body: { password: 'new-kid-pass-1' } })).status, 200);
  assert.equal((await kid('/api/me')).json.user, null, 'old session ended');
  assert.equal((await login(kid, 'sunny.day', 'kid-pass-123')).status, 401);
  assert.equal((await login(kid, 'sunny.day', 'new-kid-pass-1')).status, 200);
  assert.equal((await parent(`/api/family/kids/${kidId}/pause`, { method: 'POST', body: { paused: true } })).json.kid.paused, true);
  assert.equal((await kid('/api/me')).json.user, null);
  assert.equal((await login(kid, 'sunny.day', 'new-kid-pass-1')).status, 403);
  await parent(`/api/family/kids/${kidId}/pause`, { method: 'POST', body: { paused: false } });
  assert.equal((await login(kid, 'sunny.day', 'new-kid-pass-1')).status, 200);
});
await step('another family can’t see this kid', async () => {
  const inv = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  const other = client();
  await other('/api/join', { method: 'POST', body: { code: inv, email: 'lee@test.local', password: 'lee-pass-123' } });
  assert.equal((await other(`/api/family/kids/${kidId}`)).status, 404);
  assert.equal((await other('/api/family')).json.kids.length, 0);
});
await step('parents change their own password; old one stops working', async () => {
  assert.equal((await parent('/api/password', { method: 'POST', body: { current: 'nope-nope', next: 'new-pass-456' } })).status, 401);
  assert.equal((await parent('/api/password', { method: 'POST', body: { current: 'sam-pass-123', next: 'new-pass-456' } })).status, 200);
  const other = client();
  assert.equal((await login(other, 'sam@test.local', 'sam-pass-123')).status, 401);
  assert.equal((await login(other, 'sam@test.local', 'new-pass-456')).status, 200);
});
await step('log out ends the session', async () => {
  await parent('/api/logout', { method: 'POST' });
  assert.equal((await parent('/api/me')).json.user, null);
});
await step('data survives a restart', async () => {
  const again = createApp({ dataDir, log: () => {}, autoLocalize: false });
  assert.equal(again.db.state.content.site.name, 'My Site');
  assert.ok(again.db.state.users.some((u) => u.username === 'sunny.day'));
});

// ---------------- admin assistant connection (MCP)
let key = '';
let keyId = '';
let rpcId = 0;
async function mcp(method, params, { auth = key, origin, notify = false } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (origin) headers.Origin = origin;
  const msg = { jsonrpc: '2.0', method, ...(params ? { params } : {}), ...(notify ? {} : { id: ++rpcId }) };
  const res = await fetch(`${base}/mcp`, { method: 'POST', headers, body: JSON.stringify(msg) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
async function tool(name, args = {}) {
  const r = await mcp('tools/call', { name, arguments: args });
  assert.equal(r.status, 200);
  return r.body.result;
}

await step('admin creates an assistant key (kids cannot)', async () => {
  assert.equal((await kid('/api/admin/tokens', { method: 'POST', body: { name: 'x' } })).status, 403);
  const r = await admin('/api/admin/tokens', { method: 'POST', body: { name: 'Test assistant' } });
  assert.equal(r.status, 200);
  key = r.json.token;
  keyId = r.json.id;
  assert.match(key, /^msc_[a-f0-9]{64}$/);
  const list = (await admin('/api/admin/tokens')).json.tokens;
  assert.equal(list[0].name, 'Test assistant');
  assert.equal(list[0].hash, undefined, 'key hash never sent');
});
await step('MCP refuses missing keys and other websites', async () => {
  assert.equal((await mcp('tools/list', null, { auth: '' })).status, 401);
  assert.equal((await mcp('tools/list', null, { auth: `msc_${'0'.repeat(64)}` })).status, 401);
  assert.equal((await mcp('tools/list', null, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/mcp`, { headers: { Authorization: `Bearer ${key}` } })).status, 405);
});
await step('MCP handshake and tool list', async () => {
  const init = await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.ok(init.body.result.capabilities.tools);
  assert.equal((await mcp('notifications/initialized', null, { notify: true })).status, 202);
  const tools = (await mcp('tools/list')).body.result.tools.map((t) => t.name);
  for (const t of ['get_overview', 'list_pins', 'add_pins', 'update_pin', 'set_pins_visibility', 'delete_pins', 'upload_image', 'list_boards', 'add_board', 'update_board', 'delete_board', 'get_pages', 'update_page', 'get_settings', 'update_settings', 'list_submissions', 'approve_submission', 'reject_submission', 'export_content', 'import_content', 'safety_scan', 'apply_kid_safe_preset', 'get_activity_log']) {
    assert.ok(tools.includes(t), `has ${t}`);
  }
  assert.equal((await mcp('nope/method')).body.error.code, -32601);
});
let mcpPinId = '';
await step('MCP manages pins', async () => {
  const before = (await tool('get_overview')).structuredContent.pins.total;
  const add = (await tool('add_pins', { pins: [{ title: 'From the assistant', category: 'Robots', image: 'https://example.com/r.jpg' }, { title: '' }] })).structuredContent;
  assert.equal(add.added.length, 1);
  assert.equal(add.skipped, 1);
  mcpPinId = add.added[0].id;
  assert.equal((await tool('get_overview')).structuredContent.pins.total, before + 1);
  assert.ok((await kid('/api/content')).json.pins.some((p) => p.id === mcpPinId), 'live for visitors');
  const found = (await tool('list_pins', { category: 'robots' })).structuredContent;
  assert.equal(found.total, 1);
  assert.equal((await tool('update_pin', { id: mcpPinId, title: 'Renamed by assistant' })).structuredContent.title, 'Renamed by assistant');
  const bad = await tool('update_pin', { id: mcpPinId, image: 'javascript:alert(1)' });
  assert.equal(bad.isError, true);
  assert.equal((await tool('set_pins_visibility', { category: 'Robots', visible: false })).structuredContent.changed, 1);
  assert.ok(!(await kid('/api/content')).json.pins.some((p) => p.id === mcpPinId), 'hidden from visitors');
  assert.equal((await tool('get_pin', { id: 'missing' })).isError, true);
});
await step('MCP uploads pictures', async () => {
  const r = (await tool('upload_image', { data_base64: png.toString('base64') })).structuredContent;
  assert.match(r.url, /^\/uploads\/[a-f0-9]{32}\.png$/);
  assert.equal((await tool('upload_image', { data_base64: Buffer.from('not an image').toString('base64') })).isError, true);
});
await step('MCP manages boards, pages and settings', async () => {
  const b = (await tool('add_board', { title: 'Assistant board', category: 'Robots', cover: [mcpPinId], places: ['home'] })).structuredContent;
  assert.equal((await tool('update_board', { id: b.id, title: 'Assistant board 2' })).structuredContent.title, 'Assistant board 2');
  assert.equal((await tool('delete_board', { id: b.id })).structuredContent.deleted, b.id);
  const page = (await tool('update_page', { page: 'home', text: { heroTitle: 'Hello from MCP' }, sections: { signup: false } })).structuredContent;
  assert.equal(page.text.heroTitle, 'Hello from MCP');
  assert.equal(page.sections.signup, false);
  assert.equal((await tool('update_page', { page: 'home', text: { notAField: 'x' } })).isError, true);
  const s = (await tool('update_settings', { site_name: 'Assistant Site', blocked_words: ['spam'] })).structuredContent;
  assert.equal(s.site_name, 'Assistant Site');
  assert.equal((await kid('/api/content')).json.site.name, 'Assistant Site');
});
await step('MCP reviews shared ideas', async () => {
  const s1 = (await kid('/api/submissions', { method: 'POST', body: { title: 'Queue one', image: uploadUrl } })).json.submission;
  const s2 = (await kid('/api/submissions', { method: 'POST', body: { title: 'Queue two', image: uploadUrl } })).json.submission;
  const q = (await tool('list_submissions', {})).structuredContent;
  assert.ok(q.submissions.some((s) => s.id === s1.id));
  assert.ok(q.submissions.find((s) => s.id === s1.id).sharedBy.startsWith('Sunny'), 'shared by name, not email');
  const ap = (await tool('approve_submission', { id: s1.id, category: 'Queue' })).structuredContent;
  assert.equal(ap.pin.category, 'Queue');
  assert.equal((await tool('approve_submission', { id: s1.id })).isError, true, 'second review refused');
  assert.equal((await tool('reject_submission', { id: s2.id, note: 'Duplicate' })).structuredContent.declined, s2.id);
});
await step('MCP backups: export, guarded import, delete', async () => {
  const backup = (await tool('export_content')).structuredContent;
  assert.ok(Array.isArray(backup.pins));
  assert.equal((await tool('import_content', { content: backup, confirm: false })).isError, true);
  assert.equal((await tool('import_content', { content: backup, confirm: true })).structuredContent.replaced, true);
  assert.equal((await tool('delete_pins', { ids: [mcpPinId] })).structuredContent.deleted, 1);
});
await step('kid-safety rules are enforced for visitors', async () => {
  const add = (await tool('add_pins', { pins: [
    { title: 'Wine night', category: 'Food' },
    { title: 'Party hats', category: 'Crafts', link: 'https://www.pbskids.org/crafts' },
    { title: 'Paper boats', category: 'Crafts', link: 'https://elsewhere.example/boats' },
  ] })).structuredContent.added;
  const [wine, hats, boats] = add.map((p) => p.id);
  assert.equal((await tool('update_settings', { allowed_link_domains: ['not a site'] })).isError, true);
  const set = (await tool('update_settings', { blocked_words: ['wine', 'hat'], allowed_link_domains: ['https://pbskids.org/'] })).structuredContent;
  assert.deepEqual(set.allowed_link_domains, ['pbskids.org']);
  const seen = (await kid('/api/content')).json.pins;
  assert.ok(!seen.some((p) => p.id === wine), 'blocked word hides the pin');
  assert.ok(seen.some((p) => p.id === hats), 'whole words only: "hat" does not hide "hats"');
  assert.equal(seen.find((p) => p.id === hats).link, 'https://www.pbskids.org/crafts', 'allowed subdomain link kept');
  assert.equal(seen.find((p) => p.id === boats).link, '', 'other link removed');
  const scan = (await tool('safety_scan', { scope: 'all', topics: [] })).structuredContent;
  assert.ok(scan.flagged.some((f) => f.id === wine && /wine/.test(f.reasons[0])));
  assert.ok(scan.flagged.some((f) => f.id === boats && /elsewhere\.example/.test(f.reasons[0])));
  assert.ok(!scan.flagged.some((f) => f.id === hats));
});
await step('kid-safe preset previews, then applies', async () => {
  const sub = (await kid('/api/submissions', { method: 'POST', body: { title: 'Tattoo stickers', image: uploadUrl, category: 'Crafts' } })).json.submission;
  assert.equal(sub.status, 'pending', 'not a fixed ban; the preset’s words flag it');
  const before = (await tool('get_settings')).structuredContent;
  const preview = (await tool('apply_kid_safe_preset', {})).structuredContent;
  assert.equal(preview.applied, false);
  assert.ok(preview.blockedWordsAdded.includes('beer'));
  assert.ok(!preview.blockedWordsAdded.includes('wine'), 'existing words not repeated');
  assert.deepEqual((await tool('get_settings')).structuredContent, before, 'preview changes nothing');
  const done = (await tool('apply_kid_safe_preset', { apply: true })).structuredContent;
  assert.equal(done.applied, true);
  const after = (await tool('get_settings')).structuredContent;
  assert.equal(after.explore_topics[0], 'All');
  assert.ok(after.blocked_words.includes('beer') && after.blocked_words.includes('wine'));
  const shown = (await tool('list_pins', { visibility: 'shown', limit: 200 })).structuredContent.pins;
  assert.ok(shown.every((p) => after.homefeed_topics.includes(p.category)), 'only kid topics stay shown');
  const q = (await tool('list_submissions', {})).structuredContent.submissions.find((x) => x.id === sub.id);
  assert.ok(q.safety_flags.some((r) => /tattoo/.test(r)), 'pending tile is flagged');
  const log = (await tool('get_activity_log', { limit: 50 })).structuredContent;
  assert.ok(log.assistantActions.some((l) => l.tool === 'apply_kid_safe_preset' && l.detail === 'applied'));
  assert.ok(log.recentReviews.length >= 2);
});
await step('assistant actions are logged; revoking a key stops it', async () => {
  const t = (await admin('/api/admin/tokens')).json;
  assert.ok(t.log.some((l) => l.tool === 'add_pins' && l.key === 'Test assistant'));
  assert.ok(t.tokens[0].lastUsed);
  await admin(`/api/admin/tokens/${keyId}`, { method: 'DELETE' });
  assert.equal((await mcp('tools/list')).status, 401);
});
await step('local-program bridge forwards messages', async () => {
  const fresh = (await admin('/api/admin/tokens', { method: 'POST', body: { name: 'Bridge' } })).json.token;
  const { spawn } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const child = spawn(process.execPath, [fileURLToPath(new URL('./mcp-stdio.mjs', import.meta.url))], { env: { ...process.env, MOSAIC_URL: base, MOSAIC_KEY: fresh } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_overview', arguments: {} } })}\n`);
  child.stdin.end();
  await new Promise((r) => child.on('exit', r));
  const lines = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].result.serverInfo.name, 'mosaic-admin');
  assert.equal(lines[1].result.structuredContent.site.name, 'Assistant Site');
});

server.close();
rmSync(dataDir, { recursive: true, force: true });
console.log(results.join('\n'));
console.log(process.exitCode ? '\nSome checks failed.' : `\nAll ${results.length} server checks passed.`);
