// Checks for the admin's tile totals. `npm run test:counts` — exits non-zero on failure.
import assert from 'node:assert/strict';
import { startApp, steps } from './test/harness.mjs';

const lines = [];
const app = await startApp({ log: (x) => lines.push(String(x)) });
const { step, report } = steps();
const admin = app.client();
const stranger = app.client();
const S = app.db.state;
const counts = async () => (await admin('/api/admin/tile-counts')).json;

await admin.login('admin@test.local', 'admin-pass-123');

await step('totals are logged when the server starts', async () => {
  await new Promise((r) => setTimeout(r, 20));
  const found = lines.filter((l) => /^Tile counts: \d+ live, 0 waiting for review, 0 held by the filter$/.test(l));
  assert.equal(found.length, 1, lines.join('\n'));
});

await step('only the admin sees the totals', async () => {
  assert.equal((await stranger('/api/admin/tile-counts')).status, 401);
});

await step('live is what kids can be shown: not switched-off tiles or ones with blocked words', async () => {
  S.content.settings.blockedWords = ['zebra'];
  S.content.pins = [{ id: 'a', title: 'Cat' }, { id: 'b', title: 'Dog', visible: false }, { id: 'c', title: 'Zebra' }];
  const c = await counts();
  assert.equal(c.live, 1);
  assert.equal(c.hidden, 2);
  assert.equal((await admin('/api/content')).json.pins.length, c.live);
});

await step('waiting and held never overlap, and decided tiles are in neither', async () => {
  const ok = { state: 'done', ok: true, reasons: [] };
  const bad = { state: 'done', ok: false, reasons: ['x'] };
  const item = (status, wordReasons, screen) => ({ id: 'i', status, wordReasons, screen });
  S.inbox.push(
    item('waiting', [], ok), item('waiting', [], { state: 'off' }),
    item('waiting', ['wine'], ok), item('waiting', [], bad), item('waiting', ['wine'], bad),
    item('approved', [], bad), item('skipped', ['wine'], ok),
  );
  S.submissions.push(
    { status: 'pending' }, { status: 'pending', screen: ok }, { status: 'pending', screen: { state: 'pending' } },
    { status: 'pending', screen: bad },
    { status: 'approved', screen: bad }, { status: 'rejected', auto: { blocked: true } },
  );
  const c = await counts();
  assert.deepEqual(c.waiting, { inbox: 2, queue: 3, total: 5 });
  assert.deepEqual(c.held, { inbox: 3, queue: 1, total: 4 });
});

app.server.close();
report('tile count');
