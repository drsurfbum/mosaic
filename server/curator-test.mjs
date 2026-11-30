// Checks for the curator back end. `npm run test:curator` — exits non-zero on failure.
// Starts the server with a throwaway database and a tiny local picture server.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from './index.js';
import { checkContentBans } from './content-bans.js';
import { fetchImageToUploads } from './fetch-image.js';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5e0b6c30000000049454e44ae426082', 'hex');
const pics = http.createServer((req, res) => {
  if (req.url === '/moved') { res.writeHead(302, { Location: '/cat.png' }); return res.end(); }
  if (req.url === '/page.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html></html>'); }
  res.writeHead(200, { 'Content-Type': 'image/png' });
  return res.end(png);
});
await new Promise((r) => pics.listen(0, '127.0.0.1', r));
const picBase = `http://127.0.0.1:${pics.address().port}`;

const dataDir = mkdtempSync(path.join(tmpdir(), 'mosaic-curator-'));
// allowPrivate only so the test can use its local picture server.
const { server } = createApp({ dataDir, adminEmail: 'admin@test.local', adminPassword: 'admin-pass-123', log: () => {}, imageFetchOptions: { allowPrivate: true } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

function client() {
  let cookie = '';
  return async (p, { method = 'GET', body, raw } = {}) => {
    const headers = { 'X-Requested-With': 'mosaic' };
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (raw) { payload = raw; headers['Content-Type'] = 'image/png'; } else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const res = await fetch(base + p, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json };
  };
}
const login = (c, email, password) => c('/api/login', { method: 'POST', body: { email, login: email, password } });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(`ok   ${name}`); } catch (err) { results.push(`FAIL ${name}: ${err.message}`); process.exitCode = 1; }
}

const admin = client();
const curator = client();
const other = client();
const stranger = client();
let curatorId = '';
let tempPw = '';
let tileId = '';
let boardId = '';

await step('content bans: catches banned topics, not look-alike words', async () => {
  for (const t of ['Wine night', '#thinspo', 'pro-ana tips', 'sexy outfit', 'gun collection', 'vape tricks', 'self harm', 'weight loss tea']) {
    assert.equal(checkContentBans({ title: t }).blocked, true, t);
  }
  for (const t of ['Twine bracelets', 'Pull the garden weeds', 'Begun a new sketchbook', 'Skillful painting', 'Strawberry mocktail', 'Gingerbread house']) {
    assert.equal(checkContentBans({ title: t }).blocked, false, t);
  }
});
await step('picture copier refuses private addresses by default', async () => {
  await assert.rejects(fetchImageToUploads(`${picBase}/cat.png`, dataDir), /private network/);
  await assert.rejects(fetchImageToUploads('file:///etc/passwd', dataDir), /https/);
});
await step('only the admin can make curators', async () => {
  assert.equal((await stranger('/api/admin/curators', { method: 'POST', body: { name: 'X', email: 'x@test.local' } })).status, 401);
  assert.equal((await login(admin, 'admin@test.local', 'admin-pass-123')).status, 200);
  assert.equal((await admin('/api/admin/curators', { method: 'POST', body: { name: '', email: 'x@test.local' } })).status, 400);
  const r = await admin('/api/admin/curators', { method: 'POST', body: { name: 'Jenny', email: 'Jenny@Test.local' } });
  assert.equal(r.status, 200);
  assert.match(r.json.password, /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
  curatorId = r.json.curator.id;
  tempPw = r.json.password;
  assert.equal((await admin('/api/admin/curators', { method: 'POST', body: { name: 'Again', email: 'jenny@test.local' } })).status, 409);
  const o = await admin('/api/admin/curators', { method: 'POST', body: { name: 'Maria', email: 'maria@test.local' } });
  await login(other, 'maria@test.local', o.json.password);
});
await step('curator logs in and must change the starting password', async () => {
  assert.equal((await login(curator, 'jenny@test.local', tempPw)).status, 200);
  const o = (await curator('/api/curator/overview')).json;
  assert.equal(o.me.name, 'Jenny');
  assert.equal(o.me.mustChangePassword, true);
  assert.ok(o.bans.length >= 5);
  assert.equal((await curator('/api/password', { method: 'POST', body: { current: tempPw, next: 'jenny-new-pass' } })).status, 200);
  assert.equal((await curator('/api/curator/overview')).json.me.mustChangePassword, false);
});
await step('non-curators can’t use curator tools', async () => {
  assert.equal((await stranger('/api/curator/overview')).status, 401);
  const kid = client();
  await kid('/api/signup', { method: 'POST', body: { email: 'kid@test.local', password: 'kid-pass-123' } });
  const r = await kid('/api/curator/overview');
  assert.ok(r.status === 403 || r.status === 401);
});
await step('uploading a picture stores it on the server', async () => {
  const r = await curator('/api/curator/pictures', { method: 'POST', raw: png });
  assert.match(r.json.url, /^\/uploads\/[a-f0-9]{32}\.png$/);
  assert.equal((await curator('/api/curator/pictures', { method: 'POST', raw: Buffer.from('not a picture') })).status, 415);
});
await step('picture from a web address is copied, following redirects', async () => {
  const r = await curator('/api/curator/pictures/copy', { method: 'POST', body: { url: `${picBase}/moved` } });
  assert.equal(r.status, 200);
  assert.match(r.json.url, /^\/uploads\//);
  assert.equal((await curator('/api/curator/pictures/copy', { method: 'POST', body: { url: `${picBase}/page.html` } })).status, 415);
});
await step('topics and boards; banned names refused', async () => {
  assert.equal((await curator('/api/curator/topics', { method: 'POST', body: { name: 'Slime' } })).status, 200);
  assert.equal((await curator('/api/curator/topics', { method: 'POST', body: { name: 'Cocktails' } })).status, 422);
  const b = await curator('/api/curator/boards', { method: 'POST', body: { title: 'Rainy day crafts', category: 'Crafts' } });
  assert.equal(b.status, 200);
  boardId = b.json.board.id;
  assert.equal((await curator('/api/curator/boards', { method: 'POST', body: { title: 'Sexy looks' } })).status, 422);
});
await step('adding tiles: clean ones go live, banned ones are refused with a reason', async () => {
  const r = await curator('/api/curator/tiles', {
    method: 'POST',
    body: {
      tiles: [
        { title: 'Fluffy slime recipe', category: 'Slime', image: `${picBase}/cat.png`, description: 'Glue and shaving cream', boardId, ratio: 1.2 },
        { title: 'Summer wine spritzer', category: 'Food', image: `${picBase}/cat.png` },
        { title: 'No picture', category: 'Art' },
        { title: 'Paper lanterns', category: 'Crafts', image: `${picBase}/cat.png`, boardId },
      ],
    },
  });
  assert.equal(r.status, 200);
  assert.equal(r.json.added, 2);
  assert.equal(r.json.refused, 2);
  assert.match(r.json.results[1].reasons[0], /alcohol/);
  tileId = r.json.results[0].tile.id;
  assert.match(r.json.results[0].tile.image, /^\/uploads\//, 'picture stored locally, not hotlinked');
  const pub = (await admin('/api/content')).json;
  const live = pub.pins.find((p) => p.id === tileId);
  assert.ok(live, 'tile is live');
  assert.equal(live.submittedBy, undefined);
  assert.equal(JSON.stringify(pub).includes('jenny@test.local'), false, 'curator email never public');
  const board = pub.boards.find((b) => b.id === boardId);
  assert.equal(board.pins.length, 2);
  assert.equal(board.pinCount, 2);
});
await step('admin blocked words also apply to curators', async () => {
  const c = (await admin('/api/admin/content')).json;
  c.settings.blockedWords = ['zombie'];
  assert.equal((await admin('/api/admin/content', { method: 'PUT', body: c })).status, 200);
  const r = await curator('/api/curator/tiles', { method: 'POST', body: { title: 'Zombie cupcakes', category: 'Food', image: `${picBase}/cat.png` } });
  assert.equal(r.json.added, 0);
  assert.match(r.json.results[0].reasons[0], /blocked word/);
  const after = (await admin('/api/admin/content')).json;
  assert.ok(after.boards.find((b) => b.id === boardId).pins.includes(tileId), 'admin save keeps board tiles');
});
await step('curators edit and hide their own tiles only', async () => {
  assert.equal((await other(`/api/curator/tiles/${tileId}`, { method: 'PATCH', body: { title: 'Mine now' } })).status, 403);
  assert.equal((await curator(`/api/curator/tiles/${tileId}`, { method: 'PATCH', body: { title: 'Wine slime' } })).status, 422);
  const r = await curator(`/api/curator/tiles/${tileId}`, { method: 'PATCH', body: { title: 'Fluffiest slime', visible: false } });
  assert.equal(r.status, 200);
  assert.equal(r.json.tile.visible, false);
  const pub = (await admin('/api/content')).json;
  assert.equal(pub.pins.some((p) => p.id === tileId), false, 'hidden tile not shown');
  const mine = (await curator('/api/curator/tiles?who=mine')).json;
  assert.equal(mine.total, 2);
  assert.equal(mine.tiles[0].addedBy, 'Jenny');
});
await step('deleting a tile removes it from its board', async () => {
  assert.equal((await curator(`/api/curator/tiles/${tileId}`, { method: 'DELETE' })).status, 200);
  const c = (await admin('/api/admin/content')).json;
  assert.equal(c.pins.some((p) => p.id === tileId), false);
  assert.equal(c.boards.find((b) => b.id === boardId).pins.includes(tileId), false);
});
await step('admin sees curators and their activity; reset and remove', async () => {
  const l = (await admin('/api/admin/curators')).json;
  const jenny = l.curators.find((x) => x.id === curatorId);
  assert.equal(jenny.tiles, 1);
  assert.ok(l.log.some((e) => e.action === 'refused' && e.name === 'Jenny'));
  const reset = await admin(`/api/admin/curators/${curatorId}/reset`, { method: 'POST' });
  assert.ok(reset.json.password);
  assert.equal((await curator('/api/curator/overview')).status, 401, 'reset signs them out');
  assert.equal((await admin(`/api/admin/curators/${curatorId}`, { method: 'DELETE' })).status, 200);
  assert.equal((await login(curator, 'jenny@test.local', reset.json.password)).status, 401);
});

server.close();
pics.close();
const left = readdirSync(path.join(dataDir, 'uploads')).length;
rmSync(dataDir, { recursive: true, force: true });
console.log(results.join('\n'));
console.log(process.exitCode ? '\nSome checks failed.' : `\nAll ${results.length} curator checks passed (${left} pictures stored).`);
