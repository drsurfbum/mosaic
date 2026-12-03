// Checks for curators organizing tiles: "goes with" picks and arranging boards.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const app = await startApp();
const { step, report } = steps();
const admin = app.client();
const curator = app.client();
const kid = app.client();
let pins = [];
let boardId = '';

await step('set up a curator and a kid', async () => {
  await admin.login('admin@test.local', 'admin-pass-123');
  const r = await admin('/api/admin/curators', { method: 'POST', body: { name: 'Morgan', email: 'morgan@test.local' } });
  assert.equal((await curator.login('morgan@test.local', r.json.password)).status, 200);
  const code = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  const parent = app.client();
  await parent('/api/join', { method: 'POST', body: { code, email: 'sam@test.local', password: 'sam-pass-123', displayName: 'Sam' } });
  await parent('/api/family/kids', { method: 'POST', body: { username: 'sunny.day', password: 'kid-pass-123' } });
  assert.equal((await kid.login('sunny.day', 'kid-pass-123')).status, 200);
});

await step('the catalog lists every tile with colours and every board with its tiles', async () => {
  const c = await curator('/api/curator/catalog');
  assert.equal(c.status, 200);
  pins = c.json.pins;
  assert.ok(pins.length > 5);
  assert.ok(pins.every((p) => Array.isArray(p.palette) && Array.isArray(p.goesWith)));
  assert.ok(c.json.boards.length && Array.isArray(c.json.boards[0].pins));
  boardId = c.json.boards[0].id;
  assert.equal((await kid('/api/curator/catalog')).status, 403);
});

await step('a curator picks tiles that go with a starter tile', async () => {
  const [a, b, c] = pins;
  const r = await curator(`/api/curator/tiles/${a.id}/goes-with`, { method: 'PUT', body: { ids: [b.id, c.id, a.id, 'nope', b.id] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.goesWith, [b.id, c.id], 'drops itself, unknown tiles and repeats');
  const kidPin = (await kid('/api/content')).json.pins.find((p) => p.id === a.id);
  assert.deepEqual(kidPin.goesWith, [b.id, c.id], 'kids see the picks');
  // Editing the tile keeps the picks.
  await admin(`/api/curator/tiles/${a.id}`, { method: 'PATCH', body: { title: 'Renamed tile' } });
  assert.deepEqual((await curator('/api/curator/catalog')).json.pins.find((p) => p.id === a.id).goesWith, [b.id, c.id]);
});

await step('picks are capped at 12, and an empty list clears them', async () => {
  const [a] = pins;
  const many = pins.slice(1, 15).map((p) => p.id);
  assert.equal((await curator(`/api/curator/tiles/${a.id}/goes-with`, { method: 'PUT', body: { ids: many } })).status, 400);
  assert.equal((await curator(`/api/curator/tiles/${a.id}/goes-with`, { method: 'PUT', body: {} })).status, 400);
  assert.deepEqual((await curator(`/api/curator/tiles/${a.id}/goes-with`, { method: 'PUT', body: { ids: [] } })).json.goesWith, []);
  assert.equal((await kid('/api/content')).json.pins.find((p) => p.id === a.id).goesWith, undefined);
  assert.equal((await kid(`/api/curator/tiles/${a.id}/goes-with`, { method: 'PUT', body: { ids: [] } })).status, 403);
});

await step('a curator puts tiles on a board and takes them off', async () => {
  const c0 = (await curator('/api/curator/catalog')).json.boards.find((b) => b.id === boardId);
  const t = pins.find((p) => !c0.pins.includes(p.id));
  let r = await curator(`/api/curator/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: t.id } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.board.pins[0], t.id, 'newest first');
  r = await curator(`/api/curator/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: t.id, add: false } });
  assert.ok(!r.json.board.pins.includes(t.id));
  assert.equal((await curator('/api/curator/boards/nope/tiles', { method: 'POST', body: { pinId: t.id } })).status, 404);
  assert.equal((await curator(`/api/curator/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: 'nope' } })).status, 404);
  assert.equal((await kid(`/api/curator/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: t.id } })).status, 403);
});

app.server.close();
report('curator organizing');
