// Checks for tiles beyond one picture: carousels, how-to steps, and curator videos.
// `npm run test:rich` — exits non-zero on failure.
import assert from 'node:assert/strict';
import http from 'node:http';
import { startApp, steps } from './test/harness.mjs';
import { parseHowTo } from './howto.js';
import { sniffVideo } from './tile-media.js';

// Tiny PNGs that differ, so each is stored as its own file.
const png = (n) => {
  const b = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5e0b6c30000000049454e44ae426082', 'hex');
  return Buffer.concat([b, Buffer.from(`pad${n}`)]);
};

// A minimal MP4: ftyp, then moov > mvhd with the given length in seconds, then some data.
function mp4(seconds, pad = 2000) {
  const box = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'ascii'); return Buffer.concat([h, body]); };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12); // timescale
  mvhd.writeUInt32BE(seconds * 1000, 16); // duration
  return Buffer.concat([box('ftyp', Buffer.from('isom\0\0\x02\0isomiso2', 'binary')), box('moov', box('mvhd', mvhd)), box('mdat', Buffer.alloc(pad, 7))]);
}

const HOWTO_PAGE = `<!doctype html><html><head><title>Ignore me</title>
<meta property="og:site_name" content="Happy Crafts">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},
{"@type":"HowTo","name":"Paper plate jellyfish","image":{"@type":"ImageObject","url":"/img/0.png"},"step":[
 {"@type":"HowToSection","name":"Body","itemListElement":[
  {"@type":"HowToStep","text":"Paint the paper plate &amp; let it dry.","image":"/img/1.png"},
  {"@type":"HowToStep","text":"Cut the plate in half."}]},
 {"@type":"HowToStep","text":"Glue on <b>ribbon</b> legs.","image":["/img/2.png"]}]}]}</script>
</head><body><p>Lots of chatter.</p></body></html>`;
const LIST_PAGE = `<html><head><meta property="og:title" content="Salt dough ornaments"></head><body>
<ol><li>Hi</li></ol>
<ol class="steps"><li>Mix flour and salt.</li><li>Add water slowly.</li><li>Roll it out <img src="/img/3.png"></li><li>Bake low and slow.</li></ol></body></html>`;

const site = http.createServer((req, res) => {
  if (req.url === '/howto') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(HOWTO_PAGE); }
  if (req.url === '/list') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(LIST_PAGE); }
  if (req.url === '/empty') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html><p>nothing</p></html>'); }
  const m = req.url.match(/^\/img\/(\d+)\.png$/);
  if (m) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(png(100 + Number(m[1]))); }
  res.writeHead(404); return res.end();
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const web = `http://127.0.0.1:${site.address().port}`;

const screened = [];
const screener = { enabled: true, screen: async (img) => { screened.push(img); return { checked: true, ok: true, reasons: [] }; } };
const app = await startApp({ imageFetchOptions: { allowPrivate: true }, screener });
const { step, report } = steps();
const admin = app.client();
const cur = app.client();
const parent = app.client();
const kid = app.client();
const pics = [];
let boardId = '';
let videoUrl = '';
let frames = [];

const content = async (c = admin) => (await c('/api/content')).json;
const tileByTitle = async (title, c = admin) => (await content(c)).pins.find((p) => p.title === title);

await step('set up: admin, a curator, a family with a kid', async () => {
  assert.equal((await admin.login('admin@test.local', 'admin-pass-123')).status, 200);
  const made = (await admin('/api/admin/curators', { method: 'POST', body: { name: 'Morgan', email: 'morgan@test.local' } })).json;
  assert.equal((await cur.login('morgan@test.local', made.password)).status, 200);
  const code = (await admin('/api/admin/invites', { method: 'POST', body: {} })).json.invite.code;
  await parent('/api/join', { method: 'POST', body: { code, email: 'sam@test.local', password: 'sam-pass-123', displayName: 'Sam' } });
  await parent('/api/family/kids', { method: 'POST', body: { username: 'sunny.day', password: 'kid-pass-123' } });
  assert.equal((await kid.login('sunny.day', 'kid-pass-123')).status, 200);
  for (let i = 0; i < 4; i++) pics.push((await cur('/api/curator/pictures', { method: 'POST', raw: png(i) })).json.url);
  assert.ok(pics.every((u) => /^\/uploads\//.test(u)));
  boardId = (await cur('/api/curator/boards', { method: 'POST', body: { title: 'Rainy day', category: 'Crafts' } })).json.board.id;
});

await step('a curator adds a carousel tile; web pictures are copied here', async () => {
  const r = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Rainbow loom', category: 'Crafts', image: pics[0], pictures: [pics[1], pics[2], `${web}/img/9.png`] } });
  assert.equal(r.json.added, 1, JSON.stringify(r.json));
  const t = await tileByTitle('Rainbow loom', kid);
  assert.equal(t.pictures.length, 3);
  assert.ok(t.pictures.every((u) => /^\/uploads\/[a-f0-9]{32}\.png$/.test(u)), 'all stored here');
});

await step('a tile can have up to 10 pictures', async () => {
  const r = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Too many', category: 'Crafts', image: pics[0], pictures: Array(10).fill(pics[1]) } });
  assert.equal(r.json.added, 0);
  assert.match(r.json.results[0].reasons[0], /up to 10 pictures/);
});

await step('how-to: steps are read from a page’s structured data, pictures copied', async () => {
  const r = await cur('/api/curator/howto', { method: 'POST', body: { url: `${web}/howto` } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.title, 'Paper plate jellyfish');
  assert.equal(r.json.credit, 'Happy Crafts');
  assert.equal(r.json.found, 'howto');
  assert.deepEqual(r.json.steps.map((s) => s.text), ['Paint the paper plate & let it dry.', 'Cut the plate in half.', 'Glue on ribbon legs.']);
  assert.match(r.json.steps[0].image, /^\/uploads\//);
  assert.equal(r.json.steps[1].image, '');
  assert.match(r.json.image, /^\/uploads\//);
});

await step('how-to: falls back to the longest numbered list; says so when there are no steps', async () => {
  const r = await cur('/api/curator/howto', { method: 'POST', body: { url: `${web}/list` } });
  assert.equal(r.json.found, 'list');
  assert.equal(r.json.title, 'Salt dough ornaments');
  assert.equal(r.json.steps.length, 4);
  assert.match(r.json.steps[2].image, /^\/uploads\//);
  assert.equal((await cur('/api/curator/howto', { method: 'POST', body: { url: `${web}/empty` } })).status, 422);
  assert.equal((await kid('/api/curator/howto', { method: 'POST', body: { url: `${web}/list` } })).status, 403);
});

await step('how-to tile: steps and credit are saved and sent to kids; banned words in a step are refused', async () => {
  const bad = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Party punch', category: 'Food', image: pics[3], steps: [{ text: 'Pour in the vodka.' }] } });
  assert.equal(bad.json.added, 0);
  assert.match(bad.json.results[0].reasons[0], /never allows/);
  const ok = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Jellyfish', category: 'Crafts', image: pics[3], credit: 'Happy Crafts', steps: [{ text: 'Paint it.', image: `${web}/img/1.png` }, { text: 'Cut it.' }, { text: '' }] } });
  assert.equal(ok.json.added, 1);
  const t = await tileByTitle('Jellyfish', kid);
  assert.equal(t.credit, 'Happy Crafts');
  assert.equal(t.steps.length, 2);
  assert.match(t.steps[0].image, /^\/uploads\//);
  assert.equal(t.steps[1].image, undefined);
  const check = await cur('/api/curator/check', { method: 'POST', body: { title: 'x', steps: [{ text: 'add some beer' }] } });
  assert.equal(check.json.reasons.length, 1);
});

await step('editing a tile can change its pictures and steps', async () => {
  const t = await tileByTitle('Jellyfish');
  const r = await cur(`/api/curator/tiles/${t.id}`, { method: 'PATCH', body: { pictures: [pics[1]], steps: [] } });
  assert.equal(r.status, 200, r.text);
  const after = await tileByTitle('Jellyfish', kid);
  assert.deepEqual(after.pictures, [pics[1]]);
  assert.equal(after.steps, undefined);
  assert.equal(after.credit, 'Happy Crafts');
  const bad = await cur(`/api/curator/tiles/${t.id}`, { method: 'PATCH', body: { steps: [{ text: 'Then smoke a cigarette' }] } });
  assert.equal(bad.status, 422);
});

await step('videos: MP4 uploads are stored; too long, too big or not a video are refused', async () => {
  assert.equal(sniffVideo(mp4(5)), 'mp4');
  const r = await cur('/api/curator/videos', { method: 'POST', raw: mp4(12), type: 'video/mp4' });
  assert.equal(r.status, 200, r.text);
  videoUrl = r.json.url;
  assert.match(videoUrl, /^\/uploads\/[a-f0-9]{32}\.mp4$/);
  assert.equal(Math.round(r.json.seconds), 12);
  assert.equal((await cur('/api/curator/videos', { method: 'POST', raw: mp4(200), type: 'video/mp4' })).status, 422);
  assert.equal((await cur('/api/curator/videos', { method: 'POST', raw: png(1), type: 'video/mp4' })).status, 415);
  assert.equal((await kid('/api/curator/videos', { method: 'POST', raw: mp4(3), type: 'video/mp4' })).status, 403);
});

await step('videos are served in pieces for phones, only to signed-in people', async () => {
  const full = await cur(videoUrl);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  const part = await cur(videoUrl, { headers: { Range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.match(part.headers.get('content-range'), /^bytes 0-99\/\d+$/);
  assert.equal(part.headers.get('content-length'), '100');
  assert.equal((await cur(videoUrl, { headers: { Range: 'bytes=999999-' } })).status, 416);
  assert.equal((await app.client()(videoUrl)).status, 401);
});

await step('a video tile waits for the admin; the curator sees it waiting', async () => {
  frames = [pics[1], pics[2]];
  screened.length = 0;
  const r = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Slime in slow motion', category: 'Science', image: pics[0], video: videoUrl, frames, boardId } });
  assert.equal(r.json.added, 1);
  assert.equal(r.json.results[0].held, true);
  assert.equal(await tileByTitle('Slime in slow motion', kid), undefined, 'not live yet');
  const mine = (await cur('/api/curator/tiles?who=mine')).json;
  assert.equal(mine.waiting.length, 1);
  assert.equal(mine.waiting[0].status, 'pending');
  await new Promise((res) => setTimeout(res, 50));
  assert.ok(frames.every((f) => screened.includes(f)), 'video stills were screened');
  const forged = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Fake video', category: 'Science', image: pics[0], video: '/uploads/0123456789abcdef0123456789abcdef.mp4' } });
  assert.equal(forged.json.added, 0);
});

await step('the admin watches and approves it: live for kids, on the curator’s board, stills kept private', async () => {
  const q = (await admin('/api/admin/submissions?status=pending')).json.submissions.find((s) => s.pin.title === 'Slime in slow motion');
  assert.ok(q, 'in the review queue');
  assert.equal(q.pin.video, videoUrl);
  assert.deepEqual(q.pin.frames, frames);
  assert.equal((await admin(`/api/admin/submissions/${q.id}/approve`, { method: 'POST', body: {} })).status, 200);
  const t = await tileByTitle('Slime in slow motion', kid);
  assert.equal(t.video, videoUrl);
  assert.equal(t.frames, undefined);
  assert.equal(t.submittedBy, undefined);
  const board = (await content(kid)).boards.find((b) => b.id === boardId);
  assert.ok(board.pins.includes(t.id));
  const mine = (await cur('/api/curator/tiles?who=mine')).json;
  assert.ok(mine.tiles.some((x) => x.id === t.id && x.mine && x.video === videoUrl));
  assert.equal(mine.waiting.length, 0);
});

await step('kids can share a carousel; every picture must be uploaded; steps and videos are dropped', async () => {
  const up = async (n) => (await kid('/api/uploads', { method: 'POST', raw: png(200 + n) })).json.url;
  const a = await up(1);
  const b = await up(2);
  const web1 = await kid('/api/submissions', { method: 'POST', body: { title: 'My cat', category: 'Animals', image: a, pictures: [`${web}/img/1.png`] } });
  assert.equal(web1.status, 400);
  const many = await kid('/api/submissions', { method: 'POST', body: { title: 'My cat', category: 'Animals', image: a, pictures: Array(10).fill(b) } });
  assert.equal(many.status, 400);
  screened.length = 0;
  const ok = await kid('/api/submissions', { method: 'POST', body: { title: 'My cat', category: 'Animals', image: a, pictures: [b], steps: [{ text: 'x' }], video: videoUrl } });
  assert.equal(ok.status, 200, ok.text);
  await new Promise((res) => setTimeout(res, 50));
  assert.ok(screened.includes(a) && screened.includes(b), 'both pictures screened');
  const q = (await admin('/api/admin/submissions?status=pending')).json.submissions.find((s) => s.pin.title === 'My cat');
  assert.deepEqual(q.pin.pictures, [b]);
  assert.equal(q.pin.steps, undefined);
  assert.equal(q.pin.video, undefined);
  assert.equal(q.screen.state, 'done');
});

await step('blocked words in a tile’s steps keep it from kids', async () => {
  const t = await tileByTitle('Rainbow loom');
  const c = (await admin('/api/admin/content')).json;
  c.settings.blockedWords = [...(c.settings.blockedWords || []), 'glitterbomb'];
  c.pins.find((p) => p.id === t.id).steps = [{ text: 'Add a glitterbomb' }];
  assert.equal((await admin('/api/admin/content', { method: 'PUT', body: c })).status, 200);
  assert.equal(await tileByTitle('Rainbow loom', kid), undefined);
});

await step('page parser: entities, recipes and plain strings', async () => {
  const r = parseHowTo('<script type="application/ld+json">[{"@type":["Recipe"],"name":"Cookies","recipeInstructions":["Mix &amp; stir","Bake"]}]</script>', 'https://www.example.com/x');
  assert.equal(r.found, 'recipe');
  assert.deepEqual(r.steps.map((s) => s.text), ['Mix & stir', 'Bake']);
  assert.equal(r.credit, 'example.com');
});

await step('links to other sites: kids see only the site name, and need a parent PIN to open one', async () => {
  const r = await cur('/api/curator/tiles', { method: 'POST', body: { title: 'Owl craft', category: 'Crafts', image: pics[2], link: 'https://www.happycrafts.example/owl?ref=1' } });
  assert.equal(r.json.added, 1);
  const t = await tileByTitle('Owl craft', kid);
  assert.equal(t.link, '');
  assert.equal(t.linkSite, 'happycrafts.example');
  assert.equal((await kid(`/api/tiles/${t.id}/link`, { method: 'POST', body: {} })).status, 409, 'no PIN set yet');
  assert.equal((await parent('/api/family/pin', { method: 'POST', body: { password: 'sam-pass-123', pin: '2468' } })).status, 200);
  assert.equal((await kid(`/api/tiles/${t.id}/link`, { method: 'POST', body: {} })).status, 401);
  assert.equal((await kid(`/api/tiles/${t.id}/link`, { method: 'POST', body: { pin: '1111' } })).status, 401);
  const ok = await kid(`/api/tiles/${t.id}/link`, { method: 'POST', body: { pin: '2468' } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.url, 'https://www.happycrafts.example/owl?ref=1');
  // a grown-up gets the address without a PIN
  assert.equal((await parent(`/api/tiles/${t.id}/link`, { method: 'POST', body: {} })).json.site, 'happycrafts.example');
  // the parent sees it in the kid's activity
  const kids = (await parent('/api/family')).json;
  const kidId = (kids.kids || kids.family?.kids || [])[0]?.id;
  const act = (await parent(`/api/family/kids/${kidId}`)).json.activity;
  const opened = act.find((a) => a.type === 'opened link with parent PIN');
  assert.ok(opened, 'logged');
  assert.equal(opened.site, 'happycrafts.example');
  assert.ok(act.some((a) => a.type === 'wrong parent PIN'));
});

await step('links to sites on the allowed list open for kids without a PIN, and are still logged', async () => {
  const c = (await admin('/api/admin/content')).json;
  c.settings.allowedLinkDomains = ['happycrafts.example'];
  assert.equal((await admin('/api/admin/content', { method: 'PUT', body: c })).status, 200);
  const t = await tileByTitle('Owl craft', kid);
  assert.equal(t.link, 'https://www.happycrafts.example/owl?ref=1');
  assert.equal((await kid(`/api/tiles/${t.id}/link`, { method: 'POST', body: {} })).status, 200);
  const noLink = await tileByTitle('Jellyfish', kid);
  assert.equal((await kid(`/api/tiles/${noLink.id}/link`, { method: 'POST', body: { pin: '2468' } })).status, 404);
});

app.server.close();
site.close();
report('rich tile');
