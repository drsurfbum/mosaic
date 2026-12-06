// Checks My Room saved with kids' accounts: goals, growing rooms, grown-up goals, the parent
// switch. `npm run test:room` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const app = await startApp();
const { step, report } = steps();
const admin = app.client();
const parent = app.client();
const otherParent = app.client();
const kid = app.client();
let kidId = '';
let pins = [];

await step('set up a family', async () => {
  await admin.login('admin@test.local', 'admin-pass-123');
  const code = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  assert.equal((await parent('/api/join', { method: 'POST', body: { code, email: 'sam@test.local', password: 'sam-pass-123', displayName: 'Sam' } })).status, 200);
  const code2 = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  await otherParent('/api/join', { method: 'POST', body: { code: code2, email: 'kim@test.local', password: 'kim-pass-123' } });
  kidId = (await parent('/api/family/kids', { method: 'POST', body: { username: 'sunny.day', password: 'kid-pass-123' } })).json.kid.id;
  assert.equal((await kid.login('sunny.day', 'kid-pass-123')).status, 200);
  pins = (await kid('/api/content')).json.pins;
  assert.ok(pins.length >= 40, `need lots of tiles, have ${pins.length}`);
});

await step('a new kid gets a cozy room, on by default, with starter furniture', async () => {
  assert.equal((await kid('/api/me')).json.user.room, true);
  const r = await kid('/api/me/room');
  assert.equal(r.status, 200, r.text);
  const room = r.json.room;
  assert.equal(room.on, true);
  assert.equal(room.size, 0);
  assert.deepEqual(room.earned, []);
  assert.ok(room.placements.some((p) => p.id === 'bed'));
  assert.equal(room.nextSize.mosaics, 4);
});

await step('grown-ups have no room of their own (they see the preview)', async () => {
  assert.equal((await parent('/api/me/room')).status, 403);
});

await step('a kid saves free looks; locked looks and furniture are dropped', async () => {
  const r = await kid('/api/me/room', { method: 'PUT', body: {
    avatar: { hair: 'cloud', topStyle: 'hoodie', hat: 'headphones', glasses: 'round', back: 'cape', skin: '#123456' },
    placements: [{ id: 'bed', i: 0, j: 0, rot: 0 }, { id: 'desk', i: 6, j: 0, rot: 1 }, { id: 'sofa', i: 2, j: 8, rot: 0 }, { id: 'chair', i: 40, j: 2, rot: 0 }],
    wall: 'sky', floor: 'pale',
  } });
  assert.equal(r.status, 200, r.text);
  const { avatar, placements, wall, floor } = r.json.room;
  assert.equal(avatar.hair, 'cloud');
  assert.equal(avatar.topStyle, 'hoodie');
  assert.equal(avatar.glasses, 'round');
  assert.equal(avatar.hat, 'none', 'headphones need Good timing');
  assert.equal(avatar.back, 'none', 'cape needs Big collector');
  assert.notEqual(avatar.skin, '#123456');
  assert.deepEqual(placements.map((p) => p.id), ['bed', 'desk'], 'sofa is locked, chair is outside the room');
  assert.equal(wall, 'cream', 'sky walls need Room with a view');
  assert.equal(floor, 'pale');
});

await step('the new character: figure and the 22 hairstyles save; old saves load as the girl', async () => {
  let r = await kid('/api/me/room');
  assert.equal(r.json.room.avatar.figure, 'girl', 'a save from before figures existed loads as the girl');
  r = await kid('/api/me/room', { method: 'PUT', body: { avatar: { figure: 'boy', hair: 'quiff' } } });
  assert.equal(r.json.room.avatar.figure, 'boy');
  assert.equal(r.json.room.avatar.hair, 'quiff');
  r = await kid('/api/me/room', { method: 'PUT', body: { avatar: { figure: 'soft', hair: 'mullet' } } });
  assert.equal(r.json.room.avatar.figure, 'girl', "'soft' is not offered");
  assert.equal(r.json.room.avatar.hair, 'bob');
});

await step('the character file and the catalog agree', async () => {
  const soft = await import('../src/room/avatar-soft.js');
  const cat = await import('../src/room/catalog.js');
  for (const key of ['SKIN', 'HAIR_COLORS', 'TOPS', 'BOTTOMS']) assert.deepEqual(soft[key], cat[key], key);
  assert.deepEqual(soft.HAIR_STYLES, cat.HAIR_STYLES, 'same hairstyles, names and sets');
  for (const f of cat.FIGURES) assert.ok(soft.FIGURES.some((x) => x.id === f.id), f.id);
  const softHats = new Set(soft.HATS.map((h) => h.id));
  const stopgap = ['cap', 'sunhat', 'bunny']; // drawn in models.js until avatar-soft.js has them
  for (const h of cat.HATS) assert.ok(softHats.has(h.id) || stopgap.includes(h.id), h.id);
});

await step('kids can claim only the two goals the room notices itself', async () => {
  assert.equal((await kid('/api/me/room/claim', { method: 'POST', body: { goal: 'me' } })).json.room.earned.includes('me'), true);
  assert.equal((await kid('/api/me/room/claim', { method: 'POST', body: { goal: 'collector' } })).status, 403);
  assert.equal((await kid('/api/me/room/claim', { method: 'POST', body: { goal: 'real' } })).status, 403);
  assert.equal((await kid('/api/me/room/claim', { method: 'POST', body: { goal: 'peek' } })).status, 400, 'no boards yet');
});

const makeMosaic = async (n, tiles) => {
  const b = (await kid('/api/my/boards', { method: 'POST', body: { title: `Mosaic ${n}` } })).json.board;
  for (const p of tiles) await kid(`/api/my/boards/${b.id}/tiles`, { method: 'POST', body: { pinId: p.id, add: true } });
  return b;
};

await step('a board with fewer than 3 tiles doesn’t count; 3 tiles earns First mosaic', async () => {
  const b = await makeMosaic(1, pins.slice(0, 2));
  let room = (await kid('/api/me/room')).json.room;
  assert.equal(room.mosaics, 0);
  assert.ok(!room.earned.includes('first'));
  await kid(`/api/my/boards/${b.id}/tiles`, { method: 'POST', body: { pinId: pins[2].id, add: true } });
  room = (await kid('/api/me/room')).json.room;
  assert.equal(room.mosaics, 1);
  assert.ok(room.earned.includes('first'));
  assert.equal((await kid('/api/me/room/claim', { method: 'POST', body: { goal: 'peek' } })).status, 200);
});

await step('more mosaics earn Collector and grow the room, which never shrinks', async () => {
  const made = [];
  for (let n = 2; n <= 4; n += 1) made.push(await makeMosaic(n, pins.slice(n * 3, n * 3 + 3)));
  let room = (await kid('/api/me/room')).json.room;
  assert.equal(room.mosaics, 4);
  assert.ok(room.earned.includes('collector'));
  assert.equal(room.size, 1);
  // furniture can now go further out
  const r = await kid('/api/me/room', { method: 'PUT', body: { placements: [{ id: 'chair', i: 16, j: 15, rot: 0 }] } });
  assert.deepEqual(r.json.room.placements.map((p) => p.id), ['chair']);
  await kid(`/api/my/boards/${made[2].id}`, { method: 'DELETE' });
  room = (await kid('/api/me/room')).json.room;
  assert.equal(room.mosaics, 3);
  assert.equal(room.size, 1, 'rooms never shrink');
  const audit = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.ok(audit.activity.some((a) => a.type === 'room grew'));
  assert.ok(audit.activity.some((a) => a.type === 'earned room goal' && a.goal === 'Collector'));
});

await step('earned looks can be worn; the kid picks which mosaics hang', async () => {
  const boards = (await kid('/api/my/boards')).json.boards;
  const r = await kid('/api/me/room', { method: 'PUT', body: { avatar: { back: 'backpack', glasses: 'star' }, wall: 'sky', hung: [boards[1].id, 'not-mine'] } });
  assert.equal(r.json.room.avatar.back, 'backpack');
  assert.equal(r.json.room.avatar.glasses, 'star');
  assert.equal(r.json.room.wall, 'sky');
  assert.deepEqual(r.json.room.hung, [boards[1].id]);
});

await step('picking interests and saving from 5 topics earn their goals', async () => {
  await kid('/api/me/interests', { method: 'POST', body: { topics: ['Animals'] } });
  const saved = new Set((await kid('/api/me')).json.user.saved);
  const byTopic = new Map();
  for (const p of pins) if (p.category && !saved.has(p.id) && !byTopic.has(p.category)) byTopic.set(p.category, p);
  assert.ok(byTopic.size >= 5);
  for (const p of [...byTopic.values()].slice(0, 5)) assert.equal((await kid(`/api/saves/${p.id}`, { method: 'POST' })).json.saved, true);
  const room = (await kid('/api/me/room')).json.room;
  assert.ok(room.earned.includes('interests'));
  assert.ok(room.earned.includes('explorer'), JSON.stringify(room.earned));
});

await step('a kid asks a grown-up; only their own parent can give or say not yet', async () => {
  assert.equal((await kid('/api/me/room/ask', { method: 'POST', body: { goal: 'timing' } })).status, 400);
  let r = await kid('/api/me/room/ask', { method: 'POST', body: { goal: 'real' } });
  assert.deepEqual(r.json.room.asks, ['real']);
  await kid('/api/me/room/ask', { method: 'POST', body: { goal: 'kitchen' } });
  const kids = (await parent('/api/family')).json.kids;
  assert.equal(kids[0].roomAsks, 2);
  assert.equal((await otherParent(`/api/family/kids/${kidId}/room`)).status, 404);
  assert.equal((await kid(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { give: 'real' } })).status, 403);
  r = await parent(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { give: 'real' } });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.room.goals.find((g) => g.id === 'real').earned);
  r = await parent(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { notYet: 'kitchen' } });
  assert.equal(r.json.room.goals.find((g) => g.id === 'kitchen').asked, null);
  assert.equal((await parent(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { give: 'collector' } })).status, 400, 'app goals can’t be given');
  r = await parent(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { give: 'gift' } });
  assert.ok(r.json.room.goals.find((g) => g.id === 'gift').earned, 'grown-ups can give without an ask');
  const room = (await kid('/api/me/room')).json.room;
  assert.ok(room.earned.includes('real') && room.earned.includes('gift'));
  assert.deepEqual(room.asks, []);
  const audit = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.ok(audit.activity.some((a) => a.type === 'room goal given by parent' && a.by === 'you'));
});

await step('saying bye early earns Good timing (once), and the room stays closed while locked', async () => {
  const r = await kid('/api/time/done', { method: 'POST' });
  assert.equal(r.status, 200, r.text);
  assert.equal((await kid('/api/me/room')).status, 423);
  const audit = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.ok(audit.activity.some((a) => a.type === 'earned room goal' && a.goal === 'Good timing'));
  await parent(`/api/family/kids/${kidId}/time`, { method: 'POST', body: { action: 'start', minutes: 30 } });
  assert.ok((await kid('/api/me/room')).json.room.earned.includes('timing'));
});

await step('celebrations are remembered', async () => {
  const r = await kid('/api/me/room', { method: 'PUT', body: { celebrated: ['first', 'size:1', 'nonsense'] } });
  assert.deepEqual(r.json.room.celebrated, ['first', 'size:1']);
});

await step('a parent turns the room off and on; the kid is told, and it is logged', async () => {
  let r = await parent(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { on: false } });
  assert.equal(r.json.room.on, false);
  assert.equal((await kid('/api/me')).json.user.room, false);
  r = await kid('/api/me/room');
  assert.equal(r.status, 403);
  assert.match(r.json.error, /turned My Room off/);
  assert.equal((await parent('/api/family')).json.kids[0].room, false);
  await parent(`/api/family/kids/${kidId}/room`, { method: 'POST', body: { on: true } });
  r = await kid('/api/me/room');
  assert.equal(r.status, 200);
  assert.ok(r.json.room.earned.includes('collector'), 'turning it off keeps everything');
  const audit = (await parent(`/api/family/kids/${kidId}`)).json;
  assert.ok(audit.activity.some((a) => a.type === 'room turned off by parent' && a.by === 'you'));
});

app.server.close();
report('room');
