// Checks for kids' own boards. `npm run test:boards` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const app = await startApp();
const { step, report } = steps();
const admin = app.client();
const parent = app.client();
const kid = app.client();
const otherKid = app.client();
let kidId = '';
let pins = [];
let boardId = '';

await step('set up a family with two kids', async () => {
  await admin.login('admin@test.local', 'admin-pass-123');
  const code = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  assert.equal((await parent('/api/join', { method: 'POST', body: { code, email: 'sam@test.local', password: 'sam-pass-123', displayName: 'Sam' } })).status, 200);
  kidId = (await parent('/api/family/kids', { method: 'POST', body: { username: 'sunny.day', password: 'kid-pass-123' } })).json.kid.id;
  await parent('/api/family/kids', { method: 'POST', body: { username: 'river', password: 'kid-pass-123' } });
  assert.equal((await kid.login('sunny.day', 'kid-pass-123')).status, 200);
  assert.equal((await otherKid.login('river', 'kid-pass-123')).status, 200);
  pins = (await kid('/api/content')).json.pins;
  assert.ok(pins.length > 3);
});

await step('a kid makes a board with a tile; the tile is saved too', async () => {
  const r = await kid('/api/my/boards', { method: 'POST', body: { title: 'My slime ideas', pinId: pins[0].id } });
  assert.equal(r.status, 200, r.text);
  boardId = r.json.board.id;
  assert.deepEqual(r.json.board.pins, [pins[0].id]);
  assert.ok(r.json.saved.includes(pins[0].id));
});

await step('board names go through the word filter and must be unique', async () => {
  assert.equal((await kid('/api/my/boards', { method: 'POST', body: { title: 'beer pong' } })).status, 422);
  assert.equal((await kid('/api/my/boards', { method: 'POST', body: { title: 'my SLIME ideas' } })).status, 409);
  assert.equal((await kid('/api/my/boards', { method: 'POST', body: { title: '  ' } })).status, 400);
});

await step('add and remove tiles; only real tiles', async () => {
  let r = await kid(`/api/my/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: pins[1].id } });
  assert.deepEqual(r.json.board.pins, [pins[1].id, pins[0].id]);
  r = await kid(`/api/my/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: pins[1].id, add: false } });
  assert.deepEqual(r.json.board.pins, [pins[0].id]);
  assert.equal((await kid(`/api/my/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: 'nope' } })).status, 404);
});

await step('unsaving a tile takes it off your boards too, and says which', async () => {
  let r = await kid(`/api/my/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: pins[2].id, add: true } });
  assert.ok(r.json.board.pins.includes(pins[2].id));
  assert.ok(r.json.saved.includes(pins[2].id));
  r = await kid(`/api/saves/${pins[2].id}`, { method: 'POST' });
  assert.equal(r.json.saved, false);
  assert.deepEqual(r.json.removedFrom, [{ id: boardId, title: 'My slime ideas' }]);
  assert.ok(!r.json.user.saved.includes(pins[2].id));
  const b = (await kid('/api/my/boards')).json.boards.find((x) => x.id === boardId);
  assert.deepEqual(b.pins, [pins[0].id]);
  // Saving again is a plain save: it doesn't put the tile back on the board.
  r = await kid(`/api/saves/${pins[2].id}`, { method: 'POST' });
  assert.equal(r.json.saved, true);
  assert.deepEqual(r.json.removedFrom, []);
});

await step('boards are private to their owner', async () => {
  assert.equal((await otherKid('/api/my/boards')).json.boards.length, 0);
  assert.equal((await otherKid(`/api/my/boards/${boardId}/tiles`, { method: 'POST', body: { pinId: pins[2].id } })).status, 404);
});

await step('the parent sees the kid’s boards and what’s on them', async () => {
  const a = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.equal(a.boards[0].title, 'My slime ideas');
  assert.deepEqual(a.boards[0].tiles, [pins[0].title]);
  assert.ok(a.activity.some((x) => x.type === 'made board'));
});

await step('hidden tiles drop out of boards', async () => {
  const content = (await admin('/api/admin/content')).json;
  content.pins.find((p) => p.id === pins[0].id).visible = false;
  assert.equal((await admin('/api/admin/content', { method: 'PUT', body: content })).status, 200);
  const b = (await kid('/api/my/boards')).json.boards[0];
  assert.equal(b.count, 0);
});

await step('rename and delete', async () => {
  assert.equal((await kid(`/api/my/boards/${boardId}`, { method: 'PATCH', body: { title: 'Slime!' } })).json.board.title, 'Slime!');
  assert.equal((await kid(`/api/my/boards/${boardId}`, { method: 'DELETE' })).json.boards.length, 0);
});

app.server.close();
report('boards');
