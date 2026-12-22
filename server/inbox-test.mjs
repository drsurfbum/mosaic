// Checks for the Import inbox. `npm run test:inbox` — exits non-zero on failure.
import assert from 'node:assert/strict';
import http from 'node:http';
import { startApp, steps } from './test/harness.mjs';
import { parseFeed, pinterestFeedUrl, pinterestBoard, pickAddress, isPinterestShortLink, canonicalFromHtml, titleFrom, isCosmosUrl } from './feeds.js';
import { followLink } from './fetch-image.js';
import { imageSize } from './image-size.js';
import { pinterestUsername } from './pinterest-user.js';

// A tiny local site with pictures and feeds. Each /pic/N.png is a different picture.
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5e0b6c30000000049454e44ae426082', 'hex');
const tall = Buffer.from(png); tall.writeUInt32BE(2, 16); tall.writeUInt32BE(3, 20);
let base = '';
const pinCalls = [];
const feed = (title, items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title>${items.map((x) => `<item><title>${x.t}</title><link>https://www.pinterest.com/pin/${x.n}/</link><description>&lt;a href="/pin/${x.n}/"&gt;&lt;img src="${base}/pic/${x.n}.png"&gt;&lt;/a&gt;${x.d || ''}</description></item>`).join('')}</channel></rss>`;
// A minimal MP4 (ftyp, then moov > mvhd with its length), like a Pinterest video pin's clip.
function mp4(seconds, pad = 2000) {
  const box = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'ascii'); return Buffer.concat([h, body]); };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(seconds * 1000, 16);
  return Buffer.concat([box('ftyp', Buffer.from('isom\0\0\x02\0isomiso2', 'binary')), box('moov', box('mvhd', mvhd)), box('mdat', Buffer.alloc(pad, 7))]);
}
const site = http.createServer((req, res) => {
  if (req.url === '/vid/short.mp4') { res.writeHead(200, { 'Content-Type': 'video/mp4' }); return res.end(mp4(12)); }
  if (req.url === '/vid/long.mp4') { res.writeHead(200, { 'Content-Type': 'video/mp4' }); return res.end(mp4(400)); }
  const m = /^\/pic\/(\d+)\.png$/.exec(req.url);
  if (m) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(Buffer.concat([m[1] === '9' ? tall : png, Buffer.from(`#${m[1]}`)])); }
  if (req.url === '/crafts.rss') {
    res.writeHead(200, { 'Content-Type': 'application/rss+xml' });
    return res.end(feed('Rainy day crafts', [
      { n: 1, t: 'Paper plate jellyfish', d: 'Easy and fun' },
      { n: 2, t: 'Wine cork reindeer', d: 'Save your wine corks' },
      { n: 3, t: 'Sock puppet', d: 'Old socks' },
      { n: 4, t: 'Button art', d: 'Buttons' },
      { n: 9, t: 'Tall picture', d: '' },
    ]));
  }
  if (req.url === '/captions.rss') {
    res.writeHead(200, { 'Content-Type': 'application/rss+xml' });
    return res.end(feed('Caption board', [
      { n: 30, t: '', d: 'Salt dough ornaments you can paint. Bake them low and slow #crafts' },
      { n: 31, t: 'Leaf rubbings', d: 'Leaf rubbings' },
    ]));
  }
  if (req.url === '/short') { res.writeHead(301, { Location: `${base}/short2` }); return res.end(); }
  if (req.url === '/short2') { res.writeHead(302, { Location: 'https://www.pinterest.com/morgan/rainy-day-crafts/?invite_code=abc&sender=123' }); return res.end(); }
  if (req.url === '/short-page') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html><head><link rel="canonical" href="https://www.pinterest.com/morgan/rainy-day-crafts/"></head></html>'); }
  // Stand-in for the JSON Pinterest's website loads. Board 77 has 60 pins over 3 pages plus a section of 5
  // (2 of them also on the board), a video story that isn't a pin, and a secret board that must not show.
  const rm = /^\/resource\/(\w+)\/get\/\?(.*)$/.exec(req.url);
  if (rm) {
    const q = new URLSearchParams(rm[2]);
    const o = JSON.parse(q.get('data')).options;
    pinCalls.push(rm[1]);
    const json = (data, bookmark = '-end-') => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ resource_response: { status: 'success', data, bookmark } })); };
    const pin = (n) => ({ type: 'pin', id: String(5000 + n), title: n === 0 ? '' : `Pin ${n}`, description: n === 0 ? 'Bead bracelets for summer. So easy' : '', images: { orig: { url: `${base}/pic/${500 + n}.png` }, '236x': { url: `${base}/pic/${500 + n}.png` } } });
    if (rm[1] === 'BoardsResource') {
      if (o.username === 'nobody') { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ resource_response: { status: 'failure', error: { http_status: 404 } } })); }
      if (!o.bookmarks) return json([{ id: '77', name: 'Summer crafts', url: '/morgan/summer-crafts/', pin_count: 63, section_count: 1, privacy: 'public', image_cover_url: 'https://i.pinimg.com/x.jpg' }, { id: '78', name: 'Secret', url: '/morgan/secret/', pin_count: 3, privacy: 'secret' }], 'b2');
      return json([{ id: '79', name: 'Rainy days', url: '/morgan/rainy-days/', pin_count: 4, privacy: 'public' }]);
    }
    if (rm[1] === 'BoardFeedResource') {
      const page = o.bookmarks ? Number(o.bookmarks[0]) : 0;
      const list = Array.from({ length: 25 }, (_, i) => page * 25 + i).filter((n) => n < 60).map(pin);
      if (page === 0) list.push({ type: 'story', id: 'x1' });
      return json(list, page < 2 ? String(page + 1) : '-end-');
    }
    if (rm[1] === 'BoardSectionsResource') return json([{ id: '900', title: 'Beads', slug: 'beads' }]);
    if (rm[1] === 'BoardResource') {
      if (o.username === 'morgan' && o.slug === 'summer-crafts') return json({ id: '77', name: 'Summer crafts', url: '/morgan/summer-crafts/', pin_count: 63, privacy: 'public' });
      res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ resource_response: { status: 'failure', error: { http_status: 404 } } }));
    }
    if (rm[1] === 'PinResource') {
      const vid = (n, url) => ({ id: String(n), title: `Video pin ${n}`, images: { orig: { url: `${base}/pic/${n}.png` } }, videos: { video_list: { V_HLSV4: { url: `${base}/vid/x.m3u8`, width: 720 }, V_720P: { url, width: 720 } } } });
      if (o.id === '7001') return json({ id: '7001', title: 'Clay snails', description: 'Tiny snails', images: { orig: { url: `${base}/pic/701.png` } } });
      if (o.id === '7002') return json(vid(702, `${base}/vid/short.mp4`));
      if (o.id === '7003') return json(vid(703, `${base}/vid/long.mp4`));
      if (o.id === '7004') return json({ id: '7004', title: 'Idea pin clip', images: { orig: { url: `${base}/pic/704.png` } }, story_pin_data: { pages: [{ blocks: [{ video: { video_list: { V_EXP7: { url: `${base}/vid/short.mp4?x=1`, width: 720 } } } }] }] } });
      res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ resource_response: { status: 'failure', error: { http_status: 404 } } }));
    }
    if (rm[1] === 'BoardSectionPinsResource') return json([58, 59, 60, 61, 62].map(pin));
  }
  if (req.url === '/page.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html></html>'); }
  res.writeHead(404); res.end();
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
base = `http://127.0.0.1:${site.address().port}`;

// Stand-in for the picture check: holds back picture 4.
const screened = [];
const screener = {
  enabled: true,
  async screen(image, { title }) {
    screened.push(title);
    return title === 'Button art' ? { checked: true, ok: false, reasons: ['Shows a phone number.'] } : { checked: true, ok: true, reasons: [] };
  },
};

const app = await startApp({ imageFetchOptions: { allowPrivate: true, pinterestBase: base }, screener });
const { step, report } = steps();
const admin = app.client();
const curator = app.client();
const kid = app.client();
let items = [];
const byTitle = (t) => items.find((x) => x.title === t);

await step('feeds: Pinterest board addresses become the board feed', async () => {
  assert.equal(pinterestFeedUrl('https://www.pinterest.com/morgan/rainy-day-crafts/'), 'https://www.pinterest.com/morgan/rainy-day-crafts.rss');
  assert.equal(pinterestFeedUrl('https://www.pinterest.com/pin/12345/'), null);
  assert.equal(pinterestFeedUrl('https://example.com/a/b/'), null);
  const f = parseFeed('<rss><channel><title>T</title><item><title>A &amp;amp; B</title><description><![CDATA[<img src="https://i.pinimg.com/236x/a/b.jpg"> hi]]></description></item></channel></rss>');
  assert.equal(f.items[0].image, 'https://i.pinimg.com/736x/a/b.jpg');
  assert.equal(f.items[0].fallback, 'https://i.pinimg.com/236x/a/b.jpg');
  assert.throws(() => parseFeed('<html></html>'));
});

await step('feeds: links pasted from the Pinterest phone app', async () => {
  // Share > Copy link, sometimes with the share sheet's words around it, or without https://
  assert.equal(pickAddress('Look at this board on Pinterest! https://pin.it/6lESzBMc3'), 'https://pin.it/6lESzBMc3');
  assert.equal(pickAddress('pin.it/6lESzBMc3'), 'https://pin.it/6lESzBMc3');
  assert.equal(pickAddress('www.pinterest.com/morgan/crafts/'), 'https://www.pinterest.com/morgan/crafts/');
  assert.ok(isPinterestShortLink('https://pin.it/6lESzBMc3'));
  assert.ok(!isPinterestShortLink('https://www.pinterest.com/morgan/crafts/'));
  // share links carry extra bits after the board
  assert.equal(pinterestFeedUrl('https://www.pinterest.com/morgan/rainy-day-crafts/?invite_code=abc&sender=123'), 'https://www.pinterest.com/morgan/rainy-day-crafts.rss');
  assert.equal(pinterestFeedUrl('https://pinterest.com/morgan/rainy-day-crafts'), 'https://www.pinterest.com/morgan/rainy-day-crafts.rss');
  assert.equal(pinterestFeedUrl('https://uk.pinterest.com/morgan/rainy-day-crafts/'), 'https://www.pinterest.com/morgan/rainy-day-crafts.rss');
  // already-encoded names aren't encoded twice
  assert.equal(pinterestFeedUrl('https://www.pinterest.com/morgan/caf%C3%A9-ideas/'), 'https://www.pinterest.com/morgan/caf%C3%A9-ideas.rss');
  // sections, and the tabs on a board page
  assert.deepEqual(pinterestBoard('https://www.pinterest.com/morgan/modern-organic-design/kitchen/'), { user: 'morgan', board: 'modern-organic-design', section: 'kitchen' });
  assert.equal(pinterestFeedUrl('https://www.pinterest.com/morgan/modern-organic-design/kitchen/', { section: true }), 'https://www.pinterest.com/morgan/modern-organic-design/kitchen.rss');
  assert.equal(pinterestFeedUrl('https://www.pinterest.com/morgan/modern-organic-design/kitchen/'), 'https://www.pinterest.com/morgan/modern-organic-design.rss');
  assert.equal(pinterestBoard('https://www.pinterest.com/morgan/modern-organic-design/more_ideas/').section, '');
  // not boards
  assert.deepEqual(pinterestBoard('https://www.pinterest.com/pin/12345/'), { pin: true, id: '12345' });
  assert.equal(pinterestBoard('https://www.pinterest.com/morgan/'), null);
  assert.equal(pinterestBoard('https://www.pinterest.com/morgan/_saved/'), null);
  assert.equal(pinterestBoard('https://api.pinterest.com/url_shortener/6lESzBMc3/redirect/'), null);
  assert.equal(canonicalFromHtml('<link rel="canonical" href="https://www.pinterest.com/a/b/">'), 'https://www.pinterest.com/a/b/');
});

await step('feeds: pins without a title get one from their caption', async () => {
  assert.equal(titleFrom('', 'Salt dough ornaments you can paint. Bake them low'), 'Salt dough ornaments you can paint.');
  assert.equal(titleFrom('Kept', 'Something else'), 'Kept');
  assert.equal(titleFrom('', '#diy #kids'), '');
  assert.match(titleFrom('', 'a '.repeat(100)), /…$/);
  const f = parseFeed('<rss><channel><item><title></title><description>&lt;img src="https://i.pinimg.com/236x/c.jpg"&gt;Rainbow toast for breakfast</description></item><item><title>Same words</title><description>&lt;img src="https://i.pinimg.com/236x/d.jpg"&gt;Same words</description></item></channel></rss>');
  assert.equal(f.items[0].title, 'Rainbow toast for breakfast');
  assert.equal(f.items[0].description, 'Rainbow toast for breakfast');
  assert.equal(f.items[1].title, 'Same words');
  assert.equal(f.items[1].description, '');
});

await step('Cosmos links are recognised (and never fetched)', async () => {
  assert.ok(isCosmosUrl('https://www.cosmos.so/morgan/rainy-days'));
  assert.ok(isCosmosUrl(pickAddress('cosmos.so/morgan/rainy-days')));
  assert.ok(!isCosmosUrl('https://example.com/cosmos.so'));
});

await step('short links are followed to the board without loading Pinterest', async () => {
  const stopAt = (u) => !!pinterestBoard(u.href);
  const r = await followLink(`${base}/short`, { allowPrivate: true, stopAt });
  assert.equal(r.url, 'https://www.pinterest.com/morgan/rainy-day-crafts/?invite_code=abc&sender=123');
  assert.equal(r.body, '');
  const p = await followLink(`${base}/short-page`, { allowPrivate: true, stopAt });
  assert.equal(canonicalFromHtml(p.body), 'https://www.pinterest.com/morgan/rainy-day-crafts/');
  await assert.rejects(() => followLink(`${base}/short`, { stopAt }), /private network/);
});

await step('image size from bytes', async () => {
  assert.deepEqual(imageSize(tall), { width: 2, height: 3 });
});

await step('set up a curator; kids and strangers can’t use the inbox', async () => {
  await admin.login('admin@test.local', 'admin-pass-123');
  const r = await admin('/api/admin/curators', { method: 'POST', body: { name: 'Morgan', email: 'morgan@test.local' } });
  assert.equal(r.status, 200);
  assert.equal((await curator.login('morgan@test.local', r.json.password)).status, 200);
  await curator('/api/password', { method: 'POST', body: { current: r.json.password, next: 'morgan-pass-123' } });
  assert.equal((await kid('/api/curator/inbox')).status, 401);
});

await step('import a feed: pictures copied, word filter run, topic suggested', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: `${base}/crafts.rss` } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.import.added, 5);
  assert.equal(r.json.import.label, 'Rainy day crafts');
  await app.inbox.whenIdle();
  items = (await curator('/api/curator/inbox')).json.items;
  assert.equal(items.length, 5);
  assert.ok(items.every((x) => /^\/uploads\//.test(x.image)));
  assert.deepEqual(items.map((x) => x.topic), Array(5).fill('Crafts'));
  assert.ok(byTitle('Wine cork reindeer').wordReasons.length > 0);
  assert.equal(byTitle('Wine cork reindeer').held, true);
  assert.equal(byTitle('Tall picture').ratio, 1.5);
});

await step('picture check runs on every imported picture and holds one back', async () => {
  assert.equal(screened.length, 5);
  assert.equal(byTitle('Button art').held, true);
  assert.deepEqual(byTitle('Button art').screen.reasons, ['Shows a phone number.']);
  assert.equal(byTitle('Sock puppet').held, false);
});

await step('nothing imported is visible to kids yet', async () => {
  const c = (await admin('/api/content')).json;
  assert.ok(!c.pins.some((p) => p.title === 'Sock puppet'));
});

await step('importing the same feed again skips duplicates', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: `${base}/crafts.rss` } });
  assert.equal(r.json.import.added, 0);
  assert.equal(r.json.import.duplicates, 5);
});

await step('a held picture isn’t approved by the plain Approve button', async () => {
  const r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [byTitle('Button art').id] } });
  assert.equal(r.json.approved, 0);
  assert.match(r.json.results[0].reasons[0], /Approve anyway/);
  const held = (await curator('/api/curator/inbox?status=held')).json.items.map((x) => x.title).sort();
  assert.deepEqual(held, ['Button art', 'Wine cork reindeer']);
  assert.equal(byTitle('Button art').pictureHeld, true);
  assert.equal(byTitle('Wine cork reindeer').pictureHeld, false);
});

await step('held words must be changed, and the new words are checked', async () => {
  const id = byTitle('Wine cork reindeer').id;
  let r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [id] } });
  assert.equal(r.json.approved, 0);
  assert.match(r.json.results[0].reasons[0], /never allows/);
  r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [id], edits: { [id]: { title: 'Cork reindeer', description: 'Save your corks' } } } });
  assert.equal(r.json.approved, 1, JSON.stringify(r.json));
});

await step('bulk approve into a new board with title edits', async () => {
  const ids = ['Paper plate jellyfish', 'Sock puppet', 'Tall picture'].map((t) => byTitle(t).id);
  const r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids, newBoard: 'Rainy day crafts', edits: { [ids[1]]: { title: 'Sock puppet friends' } } } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.approved, 3);
  const c = (await admin('/api/content')).json;
  assert.ok(c.pins.some((p) => p.title === 'Sock puppet friends'));
  const board = c.boards.find((b) => b.id === r.json.boardId);
  assert.equal(board.pins.length, 3);
  const tile = c.pins.find((p) => p.title === 'Tall picture');
  assert.equal(tile.ratio, 1.5);
});

await step('approving an edit that trips the word filter is refused', async () => {
  const id = byTitle('Paper plate jellyfish').id;
  const r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [id] } });
  assert.match(r.json.results[0].reasons[0], /Already decided/);
});

await step('a curator can approve a held picture anyway, and it’s logged with the reason', async () => {
  const id = byTitle('Button art').id;
  let r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [id], overrides: { [id]: '   ' } } });
  assert.equal(r.json.approved, 0);
  r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [id], overrides: { [id]: 'The check misread it' }, topic: 'Crafts' } });
  assert.equal(r.json.approved, 1);
  const done = (await curator('/api/curator/inbox?status=approved')).json.items.find((x) => x.id === id);
  assert.equal(done.override.why, 'The check misread it');
  assert.ok(done.override.name);
  const log = (await admin('/api/admin/curators')).json.log;
  const e = log.find((x) => x.action === 'approved held');
  assert.equal(e.why, 'The check misread it');
  assert.deepEqual(e.reasons, ['Shows a phone number.']);
  const c = (await admin('/api/content')).json;
  assert.ok(c.pins.some((p) => p.title === 'Button art'));
});

await step('skip removes from the waiting list', async () => {
  const id = byTitle('Wine cork reindeer').id;
  let r = await curator('/api/curator/inbox/skip', { method: 'POST', body: { ids: [id] } });
  assert.equal(r.json.skipped, 0);
  await app.inbox.whenIdle();
  r = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'addresses', items: [{ image: `${base}/pic/40.png`, title: 'Odd one' }] } });
  const odd = (await curator('/api/curator/inbox')).json.items.find((x) => x.title === 'Odd one');
  r = await curator('/api/curator/inbox/skip', { method: 'POST', body: { ids: [odd.id] } });
  assert.equal(r.json.skipped, 1);
  const inbox = (await curator('/api/curator/inbox')).json;
  assert.equal(inbox.items.length, 0);
  assert.equal(inbox.counts.approved, 5);
  assert.equal(inbox.counts.skipped, 1);
});

await step('captions come in with the picture, and untitled pins borrow theirs', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: `${base}/captions.rss` } });
  assert.equal(r.json.import.added, 2);
  const got = (await curator('/api/curator/inbox')).json.items.filter((x) => x.importId === r.json.import.id);
  const salt = got.find((x) => x.title === 'Salt dough ornaments you can paint.');
  assert.ok(salt, JSON.stringify(got.map((x) => x.title)));
  assert.match(salt.description, /Bake them low and slow/);
  assert.ok(got.find((x) => x.title === 'Leaf rubbings'));
  await curator('/api/curator/inbox/skip', { method: 'POST', body: { ids: got.map((x) => x.id) } });
});

await step('a Cosmos link explains how to bring those pictures in instead', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'Look at this https://www.cosmos.so/morgan/rainy-days' } });
  assert.equal(r.status, 400);
  assert.match(r.json.error || r.text, /Add to Mosaic button/);
});

await step('pictures from the browser button land in the inbox with their page', async () => {
  const r = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'button', label: 'Craft blog', url: 'https://example.com/crafts', items: [{ image: `${base}/pic/20.png`, title: 'Pom pom monsters', source: 'https://example.com/crafts' }, { image: `${base}/page.html`, title: 'Not a picture' }] } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.import.added, 1);
  assert.equal(r.json.import.failed, 1);
  const it = (await curator('/api/curator/inbox')).json.items[0];
  assert.equal(it.source, 'https://example.com/crafts');
  assert.equal(it.sourceName, 'Craft blog');
});

await step('only web addresses are kept as sources', async () => {
  const r = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { url: 'javascript:alert(1)', items: [{ image: `${base}/pic/21.png`, title: 'Odd', source: 'javascript:alert(1)' }] } });
  assert.equal(r.json.import.added, 1);
  const it = (await curator('/api/curator/inbox')).json.items.find((x) => x.title === 'Odd');
  assert.equal(it.source, '');
  await curator('/api/curator/inbox/skip', { method: 'POST', body: { ids: [it.id] } });
});

await step('edits re-run the word filter', async () => {
  const it = (await curator('/api/curator/inbox')).json.items[0];
  const r = await curator(`/api/curator/inbox/${it.id}`, { method: 'PATCH', body: { title: 'Pom pom beer monsters' } });
  assert.equal(r.json.item.held, true);
});

await step('Pinterest addresses that aren’t boards or pins get a helpful message', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://www.pinterest.com/morgan/' } });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /not a board or a pin/);
  const gone = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://www.pinterest.com/pin/123/' } });
  assert.equal(gone.status, 400);
  assert.match(gone.json.error, /didn’t share that pin/);
});

await step('one pin from its share link comes into the inbox on its own', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'Look at this pin https://www.pinterest.com/pin/7001/?invite_code=x' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.import.added, 1);
  assert.equal(r.json.import.label, 'Clay snails');
  const it = (await curator('/api/curator/inbox')).json.items.find((x) => x.importId === r.json.import.id);
  assert.equal(it.title, 'Clay snails');
  assert.equal(it.source, 'https://www.pinterest.com/pin/7001/');
  assert.ok(!it.video && !it.videoPin);
});

await step('a video pin brings its MP4: approving sends it to the admin to watch first', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://www.pinterest.com/pin/7002/' } });
  assert.equal(r.status, 200, r.text);
  await app.inbox.whenIdle();
  const it = (await curator('/api/curator/inbox')).json.items.find((x) => x.importId === r.json.import.id);
  assert.match(it.video, /short\.mp4$/, 'the MP4, not the HLS stream');
  const ok = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [it.id], topic: 'Crafts' } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.approved, 1);
  assert.equal(ok.json.videos, 1);
  const c = (await admin('/api/content')).json;
  assert.ok(!c.pins.some((p) => p.title === 'Video pin 702'), 'not live before the admin watches it');
  const sub = (await admin('/api/admin/submissions?status=pending')).json.submissions.find((s) => s.pin.title === 'Video pin 702');
  assert.ok(sub && sub.curator, 'waits in the review queue as a curator video');
  assert.match(sub.pin.video, /^\/uploads\/[a-f0-9]{32}\.mp4$/);
  const file = await curator(sub.pin.video, { headers: { Range: 'bytes=0-15' } });
  assert.equal(file.status, 206);
  assert.equal(file.headers.get('content-type'), 'video/mp4');
});

await step('a video too long to keep goes in as a picture, and says why', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://www.pinterest.com/pin/7003/' } });
  await app.inbox.whenIdle();
  const it = (await curator('/api/curator/inbox')).json.items.find((x) => x.importId === r.json.import.id);
  const ok = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [it.id], topic: 'Crafts' } });
  assert.equal(ok.json.approved, 1);
  assert.equal(ok.json.videos, 0);
  assert.match(ok.json.notes[0], /seconds long/);
  assert.ok((await admin('/api/content')).json.pins.some((p) => p.title === 'Video pin 703' && !p.video));
});

await step('idea pins and pins from the browser button find their video too', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://www.pinterest.com/pin/7004/' } });
  await app.inbox.whenIdle();
  const it = (await curator('/api/curator/inbox')).json.items.find((x) => x.importId === r.json.import.id);
  assert.match(it.video, /short\.mp4\?x=1$/);
  // The button only knows the pin is a video; the clip is looked up when it's approved.
  const b = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'button', label: 'Board', items: [{ image: `${base}/pic/710.png`, title: 'Button video', source: 'https://www.pinterest.com/pin/7002/', video: true }, { image: `${base}/pic/711.png`, title: 'Button still', source: 'https://www.pinterest.com/pin/7001/' }] } });
  assert.equal(b.status, 200, b.text);
  await app.inbox.whenIdle();
  const got = (await curator('/api/curator/inbox')).json.items.filter((x) => x.importId === b.json.import.id);
  assert.equal(got.find((x) => x.title === 'Button video').videoPin, '7002');
  assert.ok(!got.find((x) => x.title === 'Button still').videoPin);
  const ok = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [got.find((x) => x.title === 'Button video').id], topic: 'Crafts' } });
  assert.equal(ok.json.videos, 1, ok.text);
  // When the button read the board itself, it already has the clip's address.
  const c = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'button', label: 'Board', items: [{ image: `${base}/pic/712.png`, title: 'Button clip', source: 'https://www.pinterest.com/pin/7999/', video: `${base}/vid/short.mp4?b=1` }] } });
  const clip = (await curator('/api/curator/inbox')).json.items.find((x) => x.importId === c.json.import.id);
  assert.match(clip.video, /short\.mp4\?b=1$/);
});

await step('shared tiles waiting for review get a picture check for the admin', async () => {
  const up = await admin('/api/uploads', { method: 'POST', raw: Buffer.concat([png, Buffer.from('#kid')]) });
  assert.equal(up.status, 200, up.text);
  const r = await admin('/api/submissions', { method: 'POST', body: { title: 'Button art', category: 'Crafts', image: up.json.url } });
  assert.equal(r.status, 200, r.text);
  await new Promise((res) => setTimeout(res, 50));
  const q = (await admin('/api/admin/submissions?status=pending')).json.submissions;
  const sub = q.find((x) => x.pin.title === 'Button art');
  assert.equal(sub.screen.state, 'done');
  assert.equal(sub.screen.ok, false);
});

await step('Pinterest username: lists public boards, then imports every pin of a board into the inbox', async () => {
  assert.equal(pinterestUsername('@morgan'), 'morgan');
  assert.equal(pinterestUsername('https://www.pinterest.com/morgan/_saved/'), 'morgan');
  assert.equal(pinterestUsername('no spaces please'), '');
  assert.equal((await kid('/api/curator/inbox/pinterest-user?name=morgan')).status >= 400, true);
  const none = await curator('/api/curator/inbox/pinterest-user?name=nobody');
  assert.equal(none.status, 404, none.text);
  const r = await curator('/api/curator/inbox/pinterest-user?name=%40morgan');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.boards.map((b) => [b.name, b.pins]), [['Summer crafts', 63], ['Rainy days', 4]]);
  const board = r.json.boards[0];
  const bad = await curator('/api/curator/inbox/pinterest-board', { method: 'POST', body: { id: 'abc', path: '/x/' } });
  assert.equal(bad.status, 400);
  const imp = await curator('/api/curator/inbox/pinterest-board', { method: 'POST', body: { id: board.id, path: board.path, name: board.name } });
  assert.equal(imp.status, 200, imp.text);
  assert.equal(imp.json.found, 63);
  assert.equal(imp.json.import.added, 63);
  assert.equal(imp.json.import.kind, 'pinterest');
  const waiting = (await curator('/api/curator/inbox')).json.items.filter((x) => x.importId === imp.json.import.id);
  assert.equal(waiting.length, 63);
  assert.ok(waiting.every((x) => x.status === 'waiting'), 'all wait for review');
  assert.ok(waiting.some((x) => x.title === 'Bead bracelets for summer.'), 'a caption becomes the title');
  // Importing the same board again adds nothing new.
  const again = await curator('/api/curator/inbox/pinterest-board', { method: 'POST', body: { id: board.id, path: board.path, name: board.name } });
  assert.equal(again.json.import.added, 0);
  assert.equal(again.json.import.duplicates, 63);
});

await step('a pasted board link brings in the whole board, not just the newest 25', async () => {
  const r = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://pinterest.com/morgan/summer-crafts/?invite_code=abc' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.found, 63);
  assert.equal(r.json.import.added + r.json.import.duplicates, 63);
  assert.equal(r.json.import.label, 'Summer crafts');
  assert.ok(!r.json.partial);
  // A section link brings just that section.
  const s = await curator('/api/curator/inbox/feed', { method: 'POST', body: { url: 'https://www.pinterest.com/morgan/summer-crafts/beads/' } });
  assert.equal(s.status, 200, s.text);
  assert.equal(s.json.found, 5);
  assert.equal(s.json.import.label, 'Summer crafts: Beads');
});

await step('a curator can approve words the filter held anyway, with the reason kept', async () => {
  const imp = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'addresses', items: [{ image: `${base}/pic/820.png`, title: 'Beer can robot' }] } });
  await app.inbox.whenIdle();
  const it = (await curator('/api/curator/inbox')).json.items.find((x) => x.importId === imp.json.import.id);
  assert.equal(it.held, true);
  const r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids: [it.id], topic: 'Crafts', overrides: { [it.id]: 'Recycling craft, no drinking' } } });
  assert.equal(r.json.approved, 1, r.text);
  const done = (await curator('/api/curator/inbox?status=approved')).json.items.find((x) => x.id === it.id);
  assert.equal(done.override.why, 'Recycling craft, no drinking');
  assert.ok((await admin('/api/content')).json.pins.some((p) => p.title === 'Beer can robot'));
});

await step('approving more than 100 at once is allowed', async () => {
  const ids = Array.from({ length: 150 }, (_, i) => `nope${i}`);
  const r = await curator('/api/curator/inbox/approve', { method: 'POST', body: { ids } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.results.length, 150);
});

await step('everyday phrases aren’t held by the word filter', async () => {
  const imp = await curator('/api/curator/inbox/pictures', { method: 'POST', body: { kind: 'addresses', items: [
    { image: `${base}/pic/830.png`, title: 'Hot cocoa bombs' }, { image: `${base}/pic/831.png`, title: 'Glue gun flowers' },
    { image: `${base}/pic/832.png`, title: 'Root beer floats' }, { image: `${base}/pic/833.png`, title: 'Naked cake with berries' },
    { image: `${base}/pic/834.png`, title: 'Beer pong' }] } });
  await app.inbox.whenIdle();
  const got = (await curator('/api/curator/inbox')).json.items.filter((x) => x.importId === imp.json.import.id);
  assert.deepEqual(got.filter((x) => x.wordReasons.length).map((x) => x.title), ['Beer pong']);
});

app.server.close();
site.close();
report('inbox');
