// Import inbox: the way to bring lots of content into Mosaic at once.
// Every source (a Pinterest board's public feed, any picture feed, the "Add to Mosaic"
// browser button, picture files or picture addresses) lands here first. Nothing reaches
// kids until a curator approves it.
//   1. each picture is copied onto this server (so it can't change after it was checked)
//   2. the word filter reads its title and description; pictures already on Mosaic are skipped
//   3. the picture check (screen.js) looks at the picture itself, in the background
//   4. curators approve or skip items in bulk. Held items need a person's say-so: words the
//      filter caught must be changed (approving re-runs the filter on the new words), and a
//      picture the check held back is approved one at a time with "Approve anyway", which
//      records who decided and why (curators and the admin are the trusted people here)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fetchImageToUploads, fetchVideoToUploads, fetchText, followLink } from './fetch-image.js';
import { parseFeed, pinterestFeedUrl, pinterestBoard, isPinterestUrl, isPinterestShortLink, pickAddress, canonicalFromHtml, isCosmosUrl, titleFrom } from './feeds.js';
import { imageSize } from './image-size.js';
import { createPinterestReader, pinterestUsername, MAX_BOARD_PINS } from './pinterest-user.js';

const MAX_PER_IMPORT = 100;
const MAX_APPROVE = 1000;
const INBOX_KEEP = 5000;
const COPY_AT_ONCE = 4;

const webAddress = (u) => (/^https?:\/\/[^\s]+$/i.test(String(u || '').trim()) ? String(u).trim().slice(0, 2000) : '');

export function createInbox({ S, db, uploadsDir, curator, screener, httpError, str, readJson, send, newId, imageFetchOptions = {}, log = () => {} }) {
  S.inbox ||= [];
  S.imports ||= [];
  const pinterest = createPinterestReader({ base: imageFetchOptions.pinterestBase, log });

  const held = (it) => it.wordReasons.length > 0 || (it.screen.state === 'done' && !it.screen.ok);
  const pictureHeld = (it) => it.screen.state === 'done' && !it.screen.ok;
  const view = (it) => ({ ...it, held: held(it), pictureHeld: pictureHeld(it) });
  const OVERRIDE_WHY = 300;

  function ratioOf(image) {
    const m = /^\/uploads\/([a-f0-9]{32}\.(png|jpg|gif|webp))$/.exec(image);
    if (!m) return undefined;
    try {
      const size = imageSize(readFileSync(path.join(uploadsDir, m[1])));
      return size && size.width ? Math.round((size.height / size.width) * 100) / 100 : undefined;
    } catch { return undefined; }
  }

  // "Rainy day crafts" -> "Crafts" when that topic exists. The board's name wins over the picture's title.
  function suggestTopic(...texts) {
    for (const raw of texts) {
      const text = ` ${String(raw || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
      for (const t of curator.topics()) {
        const w = t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (!w) continue;
        const singular = w.endsWith('s') ? w.slice(0, -1) : w;
        if (text.includes(` ${w} `) || text.includes(` ${singular} `) || text.includes(` ${w}s `)) return t;
      }
    }
    return '';
  }

  // ------------------------------------------------ picture check queue
  let checking = 0;
  function pump() {
    if (!screener?.enabled) return;
    while (checking < 2) {
      const it = S.inbox.find((x) => x.status === 'waiting' && x.screen.state === 'pending' && !x.screen.busy);
      if (!it) return;
      it.screen.busy = true;
      checking += 1;
      screener.screen(it.image, { title: it.title })
        .then((r) => {
          it.screen = r.checked ? { state: 'done', ok: r.ok, reasons: r.reasons } : { state: 'error', ok: false, reasons: r.reasons };
        })
        .catch(() => { it.screen = { state: 'error', ok: false, reasons: [] }; })
        .finally(() => { checking -= 1; db.save(); pump(); });
    }
  }
  const whenIdle = async () => { while (checking > 0) await new Promise((r) => setTimeout(r, 10)); };

  // ------------------------------------------------ adding items
  async function addItems(me, raw, meta) {
    const imp = { id: newId('imp'), kind: meta.kind, label: meta.label, url: meta.url || '', by: me.id, name: curator.displayName(me), at: Date.now(), added: 0, duplicates: 0, failed: 0, held: 0 };
    const known = new Set([...S.content.pins.map((p) => p.image), ...S.inbox.filter((x) => x.status !== 'skipped').map((x) => x.image)]);
    const failures = [];
    const list = raw.slice(0, meta.max || MAX_PER_IMPORT);
    const copied = new Array(list.length);
    let next = 0;
    async function worker() {
      while (next < list.length) {
        const i = next++;
        const r = list[i];
        const src = str(r.image, 2000);
        try {
          if (/^\/uploads\/[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(src)) copied[i] = src;
          else {
            try { copied[i] = await fetchImageToUploads(src, uploadsDir, imageFetchOptions); } catch (e) {
              if (!r.fallback) throw e;
              copied[i] = await fetchImageToUploads(str(r.fallback, 2000), uploadsDir, imageFetchOptions);
            }
          }
        } catch (e) {
          failures.push({ title: str(r.title, 200) || src.slice(0, 80), reason: e.message });
        }
      }
    }
    await Promise.all(Array.from({ length: COPY_AT_ONCE }, worker));

    const added = [];
    list.forEach((r, i) => {
      const image = copied[i];
      if (!image) { imp.failed += 1; return; }
      if (known.has(image)) { imp.duplicates += 1; return; }
      known.add(image);
      const description = str(r.description, 2000);
      const title = titleFrom(str(r.title, 200), description);
      const topic = str(meta.topic, 60) || suggestTopic(meta.label, title);
      const it = {
        id: newId('in'), importId: imp.id, status: 'waiting', title, description, image, ratio: ratioOf(image),
        source: webAddress(r.source) || webAddress(meta.url), sourceName: meta.label, topic, by: me.id, at: Date.now(),
        wordReasons: curator.problems({ title, description, category: topic }),
        screen: screener?.enabled ? { state: 'pending' } : { state: 'off' },
      };
      // A Pinterest video pin keeps where its clip is, so approving it can bring the video too.
      const video = /^https?:\/\/[^\s]+\.mp4(\?[^\s]*)?$/i.test(String(r.video || '')) ? String(r.video).slice(0, 2000) : '';
      const pinId = /^[A-Za-z0-9_-]{1,40}$/.test(String(r.videoPin || '')) ? String(r.videoPin)
        : (r.isVideo && pinterestBoard(it.source)?.id) || '';
      if (video) it.video = video;
      else if (pinId) it.videoPin = pinId;
      if (held(it)) imp.held += 1;
      added.push(it);
    });
    imp.added = added.length;
    S.inbox.unshift(...added);
    if (S.inbox.length > INBOX_KEEP) S.inbox.length = INBOX_KEEP;
    S.imports.unshift(imp);
    if (S.imports.length > 200) S.imports.length = 200;
    curator.log(me, 'imported', { title: `${imp.label}: ${imp.added} pictures` });
    db.save();
    pump();
    return { import: imp, failures: failures.slice(0, 20) };
  }

  // ------------------------------------------------ deciding
  async function approve(me, b) {
    const ids = Array.isArray(b.ids) ? b.ids.map(String) : [];
    if (!ids.length) throw httpError(400, 'Choose some pictures first.');
    // Austin (Dec 20): curators approve 200 to 300 at a time. The page sends them in parts.
    if (ids.length > MAX_APPROVE) throw httpError(400, `Approve up to ${MAX_APPROVE} at a time.`);
    let boardId = b.boardId ? String(b.boardId) : '';
    if (boardId && !curator.findBoard(boardId)) throw httpError(400, 'That board no longer exists.');
    const newBoard = str(b.newBoard, 200);
    if (newBoard) {
      const why = curator.problems({ title: newBoard });
      if (why.length) throw httpError(422, why.join(' '));
      boardId = curator.makeBoard(me, newBoard, str(b.topic, 60)).id;
    }
    const results = [];
    let i = 0;
    for (const id of ids) {
      const it = S.inbox.find((x) => x.id === id);
      if (!it || it.status !== 'waiting') { results.push({ id, ok: false, reasons: ['Already decided.'] }); continue; }
      // Anything held back (by the picture check or the word filter) goes live only with a
      // reason from the curator approving it. Curators are trusted to make that call.
      const why = held(it) ? str(b.overrides && typeof b.overrides === 'object' ? b.overrides[id] : '', OVERRIDE_WHY) : '';
      if (pictureHeld(it) && !why) {
        results.push({ id, ok: false, reasons: ['The picture check held this one back. If it’s fine for kids, press “Approve anyway” on it.'] });
        continue;
      }
      if (it.screen.state === 'pending') { results.push({ id, ok: false, reasons: ['The picture check is still running. Try again in a moment.'] }); continue; }
      const edits = (b.edits && b.edits[id]) || {};
      const title = str(edits.title ?? it.title, 200);
      const category = str(b.topic, 60) || str(edits.topic ?? it.topic, 60);
      // A video pin brings its clip along. Like every video, it waits for the admin to watch it
      // with the sound on before kids can see it. If the clip can't be copied, the still goes in.
      let video;
      let note = '';
      if (it.video || it.videoPin) {
        try {
          let src = it.video;
          if (!src) src = (await pinterest.onePin(it.videoPin))?.video || '';
          if (!src) throw new Error('Pinterest didn’t share the clip.');
          video = (await fetchVideoToUploads(src, uploadsDir, imageFetchOptions)).url;
        } catch (e) {
          log(`inbox video ${it.id}: ${e.message}`);
          note = `The video couldn’t be copied (${e.message.replace(/\.$/, '')}), so this went in as a picture.`;
        }
      }
      const r = await curator.addTile(me, { title, description: str(edits.description ?? it.description, 2000), category, image: it.image, ratio: it.ratio, boardId, tags: Array.isArray(edits.tags) ? edits.tags : it.tags, ...(video ? { video, frames: [it.image] } : {}) }, i++, { overrule: !!why });
      if (r.ok) {
        if (r.held) it.heldForAdmin = true;
        const reasons = it.screen.reasons || [];
        Object.assign(it, { status: 'approved', title, topic: category, decidedBy: me.id, decidedAt: Date.now(), tileId: r.tile.id });
        if (why) {
          it.override = { by: me.id, name: curator.displayName(me), why, reasons: [...it.wordReasons, ...reasons], at: Date.now() };
          curator.log(me, 'approved held', { tileId: r.tile.id, title, reasons, why });
        }
      }
      results.push({ id, ok: r.ok, reasons: r.reasons, ...(r.held ? { held: true } : {}), ...(note ? { note } : {}) });
    }
    if (results.some((r) => r.ok)) S.rev += 1;
    db.save();
    return { approved: results.filter((r) => r.ok).length, videos: results.filter((r) => r.held).length, notes: results.filter((r) => r.note).map((r) => r.note), results, boardId, rev: S.rev };
  }

  async function handle(req, res, url) {
    const p = url.pathname;
    const m = req.method;
    const me = curator.needCurator(req);

    if (m === 'GET' && p === '/api/curator/inbox') {
      const status = url.searchParams.get('status') || 'waiting';
      // "held" is the waiting pictures that were held back, so they can be looked at together.
      const items = S.inbox.filter((x) => (status === 'held' ? x.status === 'waiting' && held(x) : x.status === status)).slice(0, 500).map(view);
      const counts = { waiting: 0, held: 0, approved: 0, skipped: 0 };
      for (const x of S.inbox) { counts[x.status] += 1; if (x.status === 'waiting' && held(x)) counts.held += 1; }
      return send(res, 200, { items, counts, imports: S.imports.slice(0, 20), screening: !!screener?.enabled });
    }

    if (m === 'POST' && p === '/api/curator/inbox/feed') {
      const b = await readJson(req);
      const pasted = str(b.url, 2000);
      if (!pasted) throw httpError(400, 'Paste the link to a Pinterest board or a picture feed.');
      let input = pickAddress(pasted);
      if (isCosmosUrl(input)) throw httpError(400, 'Cosmos doesn’t let other apps read its collections from a link. On a computer, open the Cosmos collection, scroll so its pictures load, then press the Add to Mosaic button in your bookmarks bar to pick them.');
      // pin.it links (the Pinterest app's Share > Copy link) redirect to the board's real address.
      if (isPinterestShortLink(input)) {
        let r;
        try { r = await followLink(input, { ...imageFetchOptions, stopAt: (u) => !!pinterestBoard(u.href) }); } catch (e) {
          throw httpError(400, 'That Pinterest share link didn’t open. Try copying it again, or open the board in a browser and copy the address from the top.');
        }
        let found = r.url;
        if (!pinterestBoard(found) && r.body) found = canonicalFromHtml(r.body) || found;
        if (!isPinterestUrl(found)) throw httpError(400, 'That share link doesn’t lead to Pinterest.');
        input = found;
      }
      const pin = isPinterestUrl(input);
      let feedUrls = [input];
      if (pin) {
        const board = pinterestBoard(input);
        // One pin (Share > Copy link on a single pin): bring in just that pin.
        if (board?.pin) {
          let one = null;
          try { one = board.id ? await pinterest.onePin(board.id) : null; } catch (e) { log(`pinterest pin ${board.id}: ${e.message}`); }
          if (!one) throw httpError(400, board.id ? 'Pinterest didn’t share that pin. Check that it’s public, or try again in a minute.' : 'That pin link couldn’t be read. Open the pin, press Share, then Copy link, and paste that here.');
          const out = await addItems(me, [one], { kind: 'pinterest', label: str(b.label, 200) || one.title || 'Pinterest pin', url: one.source, topic: b.topic });
          return send(res, 200, { ...out, found: 1 });
        }
        if (!board) throw httpError(400, 'That’s a Pinterest address, but not a board or a pin. Open the board or pin, press Share, then Copy link, and paste that here.');
        // The whole board (or section), every pin, the way the username import reads it. The RSS
        // feed below only ever holds the newest 25, so it's just the fallback.
        try {
          const whole = await pinterest.boardByAddress(board.user, board.board);
          if (whole) {
            let pins;
            let label = whole.name;
            if (board.section) {
              const sec = await pinterest.sectionPins(whole, board.section);
              if (sec) { pins = sec.pins; label = `${whole.name}: ${sec.name}`; }
            }
            if (!pins) pins = await pinterest.boardPins(whole);
            if (pins.length) {
              const out = await addItems(me, pins, { kind: 'pinterest', label: str(b.label, 200) || label, url: input, topic: b.topic, max: MAX_BOARD_PINS });
              return send(res, 200, { ...out, found: pins.length });
            }
          }
        } catch (e) { log(`pinterest board ${board.user}/${board.board}: ${e.message}`); }
        // A section has its own feed; if Pinterest doesn't share one, fall back to the whole board.
        feedUrls = [...new Set([pinterestFeedUrl(input, { section: true }), pinterestFeedUrl(input)])];
      }
      let feed;
      let lastErr;
      for (const feedUrl of feedUrls) {
        try { feed = parseFeed(await fetchText(feedUrl, imageFetchOptions)); if (feed.items.length) break; } catch (e) { lastErr = e; }
      }
      if (!feed) {
        const e = lastErr || httpError(400, 'That feed couldn’t be read.');
        if (pin && e.status === 400 && /answered 404/.test(e.message)) throw httpError(400, 'Pinterest didn’t find that board. Secret boards can’t be imported, so check that it’s public, and that the link is to the board itself.');
        if (pin && e.status === 400 && /picture feed/.test(e.message)) throw httpError(400, 'Pinterest didn’t share that board’s pictures. Check that it’s a public board, or try again in a minute.');
        throw e;
      }
      if (!feed.items.length) throw httpError(400, 'That feed has no pictures in it.');
      const label = str(b.label, 200) || feed.title || 'Feed';
      const out = await addItems(me, feed.items, { kind: pin ? 'pinterest' : 'feed', label, url: input, topic: b.topic });
      // Pinterest's feed stops at 25: say so, so nobody thinks that's the whole board.
      return send(res, 200, pin ? { ...out, partial: feed.items.length >= 25 } : out);
    }

    // A Pinterest username: list that person's public boards, then import whole boards.
    if (m === 'GET' && p === '/api/curator/inbox/pinterest-user') {
      const name = pinterestUsername(url.searchParams.get('name'));
      if (!name) throw httpError(400, 'Type a Pinterest username (the name after pinterest.com/).');
      const boards = await pinterest.listBoards(name);
      return send(res, 200, { user: name, boards });
    }

    if (m === 'POST' && p === '/api/curator/inbox/pinterest-board') {
      const b = await readJson(req);
      const id = str(b.id, 40);
      const boardPath = str(b.path, 400);
      if (!/^\d{1,30}$/.test(id) || !/^\/[^\s]{1,398}$/.test(boardPath)) throw httpError(400, 'That board couldn’t be read. Look up the username again.');
      const pins = await pinterest.boardPins({ id, path: boardPath });
      if (!pins.length) throw httpError(400, `Pinterest didn’t share any pins from “${str(b.name, 200) || 'that board'}”.`);
      const label = str(b.name, 200) || 'Pinterest board';
      const out = await addItems(me, pins, { kind: 'pinterest', label, url: `https://www.pinterest.com${boardPath}`, topic: b.topic, max: MAX_BOARD_PINS });
      return send(res, 200, { ...out, found: pins.length });
    }

    if (m === 'POST' && p === '/api/curator/inbox/pictures') {
      const b = await readJson(req);
      const items = Array.isArray(b.items) ? b.items : [];
      if (!items.length) throw httpError(400, 'Nothing to add.');
      if (items.length > MAX_PER_IMPORT) throw httpError(400, `Add up to ${MAX_PER_IMPORT} pictures at a time.`);
      const kind = ['button', 'files', 'addresses'].includes(b.kind) ? b.kind : 'addresses';
      const label = str(b.label, 200) || { button: 'Add to Mosaic button', files: 'Picture files', addresses: 'Picture addresses' }[kind];
      const out = await addItems(me, items.map((x) => ({ image: x.image, title: x.title, description: x.description, source: x.source, video: typeof x.video === 'string' ? x.video : '', isVideo: !!x.video })), { kind, label, url: str(b.url, 2000), topic: b.topic });
      return send(res, 200, out);
    }

    if (m === 'POST' && p === '/api/curator/inbox/approve') return send(res, 200, await approve(me, await readJson(req)));

    if (m === 'POST' && p === '/api/curator/inbox/skip') {
      const b = await readJson(req);
      const ids = new Set(Array.isArray(b.ids) ? b.ids.map(String) : []);
      let n = 0;
      for (const it of S.inbox) if (ids.has(it.id) && it.status === 'waiting') { it.status = 'skipped'; it.decidedBy = me.id; it.decidedAt = Date.now(); n += 1; }
      db.save();
      return send(res, 200, { skipped: n });
    }

    let mm;
    if (m === 'PATCH' && (mm = p.match(/^\/api\/curator\/inbox\/([a-z0-9]+)$/))) {
      const it = S.inbox.find((x) => x.id === mm[1]);
      if (!it || it.status !== 'waiting') throw httpError(404, 'That picture is no longer waiting.');
      const b = await readJson(req);
      if (b.title !== undefined) it.title = str(b.title, 200);
      if (b.description !== undefined) it.description = str(b.description, 2000);
      if (b.topic !== undefined) it.topic = str(b.topic, 60);
      it.wordReasons = curator.problems({ title: it.title, description: it.description, category: it.topic });
      db.save();
      return send(res, 200, { item: view(it) });
    }

    throw httpError(404, 'Not found.');
  }

  // Items still waiting for a picture check after a restart get checked again.
  for (const it of S.inbox) if (it.screen?.busy) delete it.screen.busy;
  setImmediate(pump);

  return { handle, whenIdle };
}
